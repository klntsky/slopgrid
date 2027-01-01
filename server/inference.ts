import type { PreparedInference } from "./prepared-inference.js";
import { completionFailure } from "./failures.js";
import { parseOutput } from "./output-format.js";
import {
  generateImage,
  streamText,
  Output,
  jsonSchema,
  isStepCount,
  tool,
} from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import type { CallObserver, CallRecorder } from "./billing.js";
import { upstreamFetch } from "./http.js";
import { sumUsage } from "./usage.js";
import { PreparationError } from "./generation-budget.js";
import {
  type Cell,
  type Completion,
  type InferenceProgress,
} from "./domain.js";
const costUsage = z.object({
  cost: z.number().finite().nonnegative().optional(),
});
export type InferenceContext = {
  signal?: AbortSignal;
  observe?: CallObserver;
  beforeRequest?: () => Promise<void>;
};
export function reportedCost(usage: unknown): number | undefined {
  const result = costUsage.safeParse(usage);
  return result.success ? result.data.cost : undefined;
}
export async function optional<T>(
  value: PromiseLike<T>,
): Promise<T | undefined> {
  try {
    return await value;
  } catch {
    return undefined;
  }
}
export function observedFetch(
  phase: Completion["phase"],
  context: InferenceContext,
  onCall: (call: CallRecorder | undefined) => void,
  onResponse?: (response: Response) => Promise<void>,
): typeof upstreamFetch {
  return async (input, init) => {
    const call = context.observe?.(phase);
    onCall(call);
    await context.beforeRequest?.();
    context.signal?.throwIfAborted();
    const response = await upstreamFetch(input, init);
    call?.update({
      httpStatus: response.status,
      generationId: response.headers.get("x-generation-id") ?? undefined,
    });
    await onResponse?.(response);
    return response;
  };
}
const thinkingMessage = z.object({
  reasoning: z.string().nullish(),
  reasoning_details: z
    .array(
      z.object({
        type: z.string(),
        text: z.string().nullish(),
        summary: z.string().nullish(),
      }),
    )
    .nullish(),
});
const thinkingResponse = z.object({
  choices: z.array(
    z.object({
      delta: thinkingMessage.nullish(),
      message: thinkingMessage.nullish(),
    }),
  ),
});
function thinkingText(value: unknown): string {
  const parsed = thinkingResponse.safeParse(value);
  if (!parsed.success) return "";
  const choice = parsed.data.choices[0];
  const message = choice?.delta ?? choice?.message;
  // Details and the legacy reasoning field can contain the same text. Prefer
  // readable details, never opaque encrypted blocks, and never concatenate both.
  return (
    message?.reasoning_details
      ?.map((detail) =>
        detail.type === "reasoning.text"
          ? (detail.text ?? "")
          : detail.type === "reasoning.summary"
            ? (detail.summary ?? "")
            : "",
      )
      .join("") ||
    message?.reasoning ||
    ""
  );
}
export async function generateInference(
  baseURL: string,
  key: string,
  prepared: PreparedInference,
  onChunk: (progress: InferenceProgress) => void,
  context: InferenceContext = {},
): Promise<{
  files: Record<string, string | Uint8Array>;
  mediaType?: string;
  usage?: Cell["usage"];
  skillsRead?: string[];
}> {
  const { format } = prepared;
  const { signal } = context;
  const phase: Completion["phase"] = format === "image" ? "image" : "direct";
  let call: CallRecorder | undefined;
  let imageFinishReason: string | undefined;
  let imageCost: number | undefined;
  const inferenceFetch = observedFetch(
    phase,
    context,
    (current) => {
      call = current;
    },
    async (response) => {
      if (format === "image" && response.ok) {
        const body = await response
          .clone()
          .json()
          .catch(() => undefined);
        if (typeof body?.id === "string")
          call?.update({ generationId: body.id });
        // The image adapter currently omits response usage.cost from its result.
        imageCost = reportedCost(body?.usage);
        const thinking = thinkingText(body);
        if (thinking) onChunk({ text: "", thinking });
        imageFinishReason =
          body?.choices?.[0]?.finish_reason ?? body?.finish_reason;
      }
    },
  );
  try {
    let usage: Cell["usage"];
    function recordCompletion(completion: Completion, current: Cell["usage"]) {
      call?.complete(completion, current);
      usage = current;
    }
    function requireSuccess(finishReason: string | undefined) {
      const error = completionFailure(finishReason);
      if (error) throw new Error(error);
    }
    const provider = createOpenRouter({
      apiKey: key,
      baseURL: baseURL,
      fetch: inferenceFetch,
    });
    if (format === "image") {
      const result = await generateImage({
        model: provider.imageModel(prepared.model),
        prompt: prepared.skillInstructions
          ? `${prepared.skillInstructions}\n\n${prepared.prompt}`
          : prepared.prompt,
        providerOptions: {
          openrouter: {
            ...prepared.image,
            input_references: prepared.image.input_references?.map(
              ({ bytes, mediaType }) => ({
                type: "image_url",
                image_url: {
                  url: `data:${mediaType};base64,${bytes.toString("base64")}`,
                },
              }),
            ),
          },
        },
        maxRetries: 0,
        abortSignal: signal,
      });
      recordCompletion(
        {
          phase: "image",
          finishReason: imageFinishReason ?? "stop",
          rawFinishReason: imageFinishReason,
        },
        {
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          costUsd: imageCost,
        },
      );
      requireSuccess(imageFinishReason ?? "stop");
      return {
        files: {
          image: result.image.uint8Array,
        },
        mediaType: result.image.mediaType,
        usage,
      };
    }
    const {
      maxOutputTokens,
      system: outputInstructions,
      schema,
      options,
    } = prepared.text;
    const { skillTurn } = prepared;
    const instructions = skillTurn?.context.instructions;
    const system =
      outputInstructions && instructions
        ? `${outputInstructions}\n\n${instructions}`
        : outputInstructions || instructions || "";
    const { messages: cachedMessages, ...extraBody } = options.extraBody;
    const model = provider.chat(
      prepared.model,
      cachedMessages && instructions
        ? {
            ...options,
            extraBody: {
              ...extraBody,
              messages: [
                { role: "system", content: instructions },
                ...cachedMessages,
              ],
            },
          }
        : options,
    );
    const skills = skillTurn?.context.byName;
    let skillsRead: Set<string> | undefined;
    const maxSteps = 8;
    const initialInputBytes =
      Buffer.byteLength(prepared.prompt, "utf8") +
      Buffer.byteLength(system, "utf8");
    const baseInputTokens = Math.ceil(initialInputBytes / 4) + 8;
    let remaining = skillTurn?.allowance ?? 0;
    let inputTokens = baseInputTokens;
    let limit = maxOutputTokens;
    let pricing = prepared.pricing;
    let charge: Cell["usage"];
    let failure: unknown;
    const result = streamText({
      model,
      includeRawChunks: true,
      ...(prepared.text.messages
        ? {
            ...(system && { system }),
            messages: prepared.text.messages,
            allowSystemInMessages: true,
          }
        : { system, prompt: prepared.prompt }),
      ...(schema && {
        output: Output.object({ schema: jsonSchema(schema), name: "website" }),
      }),
      ...(skills &&
        skillTurn && {
          tools: {
            read_skill: tool({
              description:
                "Read the complete instructions for a skill by its exact name.",
              inputSchema: z.object({ name: z.string().max(64) }),
              execute: ({ name }) => {
                const instructions = skills.get(name);
                if (instructions === undefined)
                  return `No skill named ${JSON.stringify(name)} is available.`;
                (skillsRead ??= new Set()).add(name);
                return instructions;
              },
            }),
          },
          stopWhen: isStepCount(maxSteps),
          prepareStep: ({ stepNumber, responseMessages }) => {
            if (!stepNumber) return;
            if (remaining <= 0)
              throw new PreparationError(
                "The cell budget is exhausted after loading skills.",
              );
            const inputBytes =
              initialInputBytes +
              Buffer.byteLength(JSON.stringify(responseMessages), "utf8");
            inputTokens = Math.ceil(inputBytes / 4) + 8;
            const budget = skillTurn.budgetFor(inputBytes + 256, remaining);
            pricing = budget.pricing;
            limit = budget.maxOutputTokens;
            return {
              ...(cachedMessages && {
                model: provider.chat(prepared.model, { ...options, extraBody }),
              }),
              ...(stepNumber === maxSteps - 1 && { activeTools: [] }),
              maxOutputTokens: limit,
              providerOptions: budget.maxPrice && {
                openrouter: { provider: { max_price: budget.maxPrice } },
              },
            };
          },
          onStepEnd: (step) => {
            const { inputTokens, outputTokens, outputTokenDetails } =
              step.usage;
            const costUsd = reportedCost(
              step.providerMetadata?.openrouter?.usage,
            );
            const used = { inputTokens, outputTokens, costUsd };
            call?.update({ generationId: step.response.id });
            recordCompletion(
              {
                phase: "direct",
                finishReason: step.finishReason,
                rawFinishReason: step.rawFinishReason,
                reasoningTokens: outputTokenDetails.reasoningTokens,
                ...(step.finishReason === "tool-calls" && {
                  continuesWithTools: true,
                }),
              },
              used,
            );
            call = undefined;
            charge = charge ? sumUsage([charge, used]) : used;
            const estimated =
              pricing && inputTokens !== undefined && outputTokens !== undefined
                ? inputTokens * pricing.prompt +
                  outputTokens * pricing.completion +
                  (pricing.request ?? 0)
                : undefined;
            if (
              step.finishReason === "tool-calls" &&
              costUsd === undefined &&
              estimated === undefined
            )
              throw new PreparationError(
                "Could not determine the remaining budget after loading a skill.",
              );
            remaining -= costUsd ?? estimated ?? 0;
          },
        }),
      maxOutputTokens,
      maxRetries: 0,
      abortSignal: signal,
      onError: ({ error }) => {
        failure = error;
      },
    });
    let text = "",
      thinking = "",
      outputBytes = 0;
    for await (const chunk of result.fullStream) {
      if (chunk.type === "text-delta") {
        outputBytes += Buffer.byteLength(chunk.text, "utf8");
        text += chunk.text;
      } else if (chunk.type === "raw") {
        // The adapter omits reasoning deltas after text starts. Raw events retain
        // interleaved thinking; ignoring normalized reasoning avoids duplicates.
        const delta = thinkingText(chunk.rawValue);
        if (!delta) continue;
        thinking += delta;
        outputBytes += Buffer.byteLength(delta, "utf8");
      } else if (chunk.type === "start-step") {
        text = "";
        outputBytes = 0;
      } else continue;
      const outputTokens = Math.ceil(outputBytes / 4);
      const active = {
        inputTokens,
        outputTokens,
        costUsd: pricing
          ? inputTokens * pricing.prompt +
            outputTokens * pricing.completion +
            (pricing.request ?? 0)
          : undefined,
      };
      onChunk({
        text,
        thinking,
        estimatedUsage: charge ? sumUsage([charge, active]) : active,
        ...(skills && { currentCallCostUsd: active.costUsd }),
      });
    }
    const [streamUsage, metadata, finishReason, rawFinishReason] =
      await Promise.all([
        optional(result.usage),
        optional(result.providerMetadata),
        optional(result.finishReason),
        optional(result.rawFinishReason),
      ]);
    const streamResponse = await optional(result.response);
    if (skills) usage = charge;
    else {
      if (streamResponse?.id) call?.update({ generationId: streamResponse.id });
      recordCompletion(
        {
          phase: "direct",
          finishReason,
          rawFinishReason,
          reasoningTokens: streamUsage?.outputTokenDetails.reasoningTokens,
        },
        streamUsage && {
          inputTokens: streamUsage.inputTokens,
          outputTokens: streamUsage.outputTokens,
          costUsd: reportedCost(metadata?.openrouter?.usage),
        },
      );
    }
    if (failure) {
      if (
        failure !== null &&
        typeof failure === "object" &&
        !Object.hasOwn(failure, "responseHeaders")
      ) {
        Object.assign(failure, { responseHeaders: streamResponse?.headers });
      }
      throw failure;
    }
    if (
      finishReason === "length" &&
      limit !== undefined &&
      !text.trim() &&
      (streamUsage?.outputTokenDetails.reasoningTokens ?? 0) >= limit
    ) {
      const label = limit >= 1000 ? `${limit / 1000}K` : String(limit);
      throw new Error(
        `The model spent all of its ${label} output token limit on thinking without producing output - this is a common failure mode of some models indicating that the thinking level is too high for the task`,
      );
    }
    requireSuccess(finishReason);
    return {
      files: parseOutput(format, text),
      usage,
      ...(skillsRead && { skillsRead: [...skillsRead] }),
    };
  } catch (error) {
    call?.fail(error, signal?.aborted === true);
    throw error;
  }
}
