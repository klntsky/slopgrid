import {
  chatText,
  type GenerationParameters,
  type GridInput,
  type InferenceProgress,
  type TemplateStep,
} from "./domain.js";
import type { Provider } from "./provider.js";
import type { ReferenceInputs } from "./image-references.js";
import type { InferenceContext } from "./inference.js";
import {
  generationBudget,
  generationBudgetForInput,
  PreparationError,
} from "./generation-budget.js";
import type { SkillContext } from "./skill-context.js";
import {
  prepareTextInference,
  templateSignature,
} from "./prepared-inference.js";
import { fillChatTemplate } from "./chat-template.js";

export type AttemptResult = Awaited<ReturnType<Provider["generate"]>> & {
  templateSteps?: TemplateStep[];
};

// Jobs owns the lifetime of an attempt. Its request context applies to every
// provider call, including calls reached after an earlier response completes.
export async function generateAttempt(
  provider: Provider,
  key: string,
  format: GridInput["format"],
  cell: GenerationParameters,
  taskId: string,
  onChunk: (progress: InferenceProgress) => void,
  context: InferenceContext,
  references?: ReferenceInputs,
  skills?: SkillContext,
): Promise<AttemptResult> {
  if (format !== "chat-template")
    return provider.generate(
      key,
      format,
      cell,
      onChunk,
      context.signal,
      context.observe,
      references,
      context.beforeRequest,
      taskId,
      skills,
    );
  const model = (await provider.models()).find(
    (model) => model.id === cell.model,
  );
  if (!model)
    throw new PreparationError(`Pricing is unavailable for ${cell.model}.`);
  let previousPrefixLength = 0;
  const result = await fillChatTemplate(
    cell,
    (prompt, dollars) =>
      generationBudget(model, prompt, skills?.instructions ?? "", dollars),
    (messages, budget, progress, allowance) => {
      const prepared = prepareTextInference(
        "chat-template",
        { ...cell, prompt: chatText(messages), messages },
        budget,
        false,
        { sessionId: taskId, previousPrefixLength },
        references,
        skills && {
          context: skills,
          allowance,
          budgetFor: (inputTokens, dollars) =>
            generationBudgetForInput(model, inputTokens, dollars),
        },
      );
      previousPrefixLength = messages.length;
      return provider.request(key, prepared, progress, context);
    },
    onChunk,
    context.signal,
  );
  return { ...result, signature: templateSignature(cell, references) };
}
