import { z } from "zod";
import { requireScopes, inputResponse, type McpServer, type ServerContext, type CallToolResult,
  type InputRequiredResult, type StandardSchemaWithJSON, type ToolAnnotations } from "@modelcontextprotocol/server";
import { gridSchema } from "./domain.js";
import { OperationError, type GridOperations, type OperationContext } from "./grid-operations.js";
import type { GridView } from "./grid-presentation.js";
import { generationError, generationErrorStatus } from "./generation-api.js";

export type McpToolDependencies = {
  operations: GridOperations;
  context: () => OperationContext;
  ensureProvider: (context: ServerContext) => Promise<CallToolResult | InputRequiredResult | undefined>;
};
const id = z.string().min(1).max(200);
const page = z.number().int().min(1).optional();
const offset = z.number().int().min(0).optional();
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const mutation = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const paid = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true };

/** Advertise the domain schema, but preserve raw inputs for durable creation fingerprints.
 * Parsing a schema with generated case-ID defaults before admission would break replay.
 */
function preserveInput<S extends z.ZodType>(schema: S): StandardSchemaWithJSON<z.input<S>> {
  return { "~standard": { version: 1 as const, vendor: "slopgrid",
    validate(value: unknown) {
      const result = schema.safeParse(value);
      if (!result.success) return { issues: result.error.issues };
      // Successful parsing proves the input shape; domain normalization belongs to operations.
      const original = value as z.input<S>;
      return { value: original };
    },
    jsonSchema: {
      input: () => z.toJSONSchema(schema, { io: "input" }),
      output: () => z.toJSONSchema(schema, { io: "input" }),
    },
  } };
}
function json(value: unknown): CallToolResult {
  const text = JSON.stringify(value);
  return { content: [{ type: "text", text }], structuredContent: JSON.parse(text) };
}
function failure(error: unknown): CallToolResult {
  if (error instanceof OperationError) return { ...json({ error: error.message,
    code: error.code, status: error.status, balanceUsd: error.balanceUsd }), isError: true };
  const generation = generationError.safeParse(error instanceof Error && "code" in error
    ? { code: error.code, error: error.message } : error);
  if (generation.success) return { ...json({ error: generation.data.error, code: generation.data.code,
    status: generationErrorStatus[generation.data.code] }), isError: true };
  // Receipt failures are intentionally public, transport-independent conflicts/not-found errors.
  if (error instanceof Error && "status" in error && (error.status === 404 || error.status === 409))
    return { ...json({ error: error.message, status: error.status }), isError: true };
  return { ...json({ error: "The operation could not be completed. Try again.", status: 500 }), isError: true };
}
function gridPage(grid: GridView, cellOffset = 0, cellLimit = 10) {
  return { ...grid, cells: grid.cells.slice(cellOffset, cellOffset + cellLimit),
    cellOffset, totalCells: grid.cells.length,
    nextCellOffset: cellOffset + cellLimit < grid.cells.length ? cellOffset + cellLimit : undefined };
}

export function registerMcpTools(server: McpServer, { operations, context, ensureProvider }: McpToolDependencies) {
  function register<S extends z.ZodRawShape>(name: string, description: string, shape: S,
    scope: string, annotations: ToolAnnotations,
    action: (args: z.input<z.ZodObject<S>>, actor: OperationContext) => unknown,
    provider = false) {
    server.registerTool(name, { description, inputSchema: preserveInput(z.strictObject(shape)),
      annotations, scopeChallenge: requireScopes(scope) }, async (args, ctx) => {
      try {
        if (provider && (inputResponse(ctx.mcpReq.inputResponses, "openrouter").kind !== "missing" ||
          ctx.mcpReq.droppedInputResponseKeys?.includes("openrouter"))) {
          // A user may decline after completing browser authorization: honor the continuation first.
          const connection = await ensureProvider(ctx);
          if (connection !== undefined) return connection;
        }
        try {
          return json(await action(args, context()));
        } catch (error) {
          // Ownership checks and durable replay take precedence over provider setup.
          if (!provider || !(error instanceof OperationError) || error.code !== "AUTH_REQUIRED") throw error;
          const connection = await ensureProvider(ctx);
          if (connection !== undefined) return connection;
          return json(await action(args, context()));
        }
      } catch (error) { return failure(error); }
    });
  }
  register("slopgrid_models", "List available OpenRouter models, capabilities and pricing. Results are paginated.",
    { offset, limit: z.number().int().min(1).max(100).optional(), query: z.string().max(200).optional() },
    "slopgrid:read", readOnly, async ({ offset = 0, limit = 50, query }) => {
      const all = await operations.models();
      const matching = query ? all.filter((model) => `${model.id} ${model.name}`.toLowerCase().includes(query.toLowerCase())) : all;
      return { models: matching.slice(offset, offset + limit), total: matching.length,
        nextOffset: offset + limit < matching.length ? offset + limit : undefined };
    });
  register("slopgrid_validate_grid", "Validate a complete version-3 grid definition, model capabilities and attachment access without generating or charging.",
    { definition: gridSchema }, "slopgrid:read", readOnly,
    ({ definition }, actor) => operations.validate(actor, definition));
  register("slopgrid_inference_capacity", "Check connected OpenRouter balance and suggested parallel workers without generating.",
    { format: z.enum(["svg", "markdown", "html", "chat-template", "image"]).optional() }, "slopgrid:read",
    { ...readOnly, openWorldHint: true }, (args, actor) => operations.capacity(actor, args), true);
  register("slopgrid_create_grid", "Create and start a grid. PAID: unfinished cells spend your connected OpenRouter balance. Reuse the same creationRequestId and identical inputs after a lost response; replay never restarts saved work. Recover a saved paused grid with resume.",
    { definition: gridSchema, creationRequestId: z.string().min(16).max(200), sourceGridId: id.optional(),
      reuseArtifacts: z.boolean().optional(), continueWithLowBalance: z.boolean().optional() },
    "slopgrid:generate", paid, async (args, actor) => {
      const result = await operations.create(actor, args);
      return { ...result, grid: "cells" in result.grid ? { ...gridPage(result.grid), startOutcome: result.grid.startOutcome } : result.grid };
    }, true);
  register("slopgrid_list_grids", "List your grids, or publicly listed grids. Unlisted grids are not discoverable in the public listing.",
    { page, public: z.boolean().optional() }, "slopgrid:read", readOnly,
    (args, actor) => operations.list(actor, args));
  register("slopgrid_get_grid", "Read a visible grid's configuration, status and paginated cells. Use get_results to read complete output files in bounded pages.",
    { gridId: id, cellOffset: offset, cellLimit: z.number().int().min(1).max(50).optional() },
    "slopgrid:read", readOnly, async ({ gridId, cellOffset, cellLimit }, actor) =>
      gridPage(await operations.get(actor, { gridId }), cellOffset, cellLimit));
  register("slopgrid_get_results", "List output, saved-thinking and judgment availability (up to 50 cells). With cellId, read an output path, or choose kind thinking/judgment to read the saved reasoning trace or complete judgment details without browser cookies. For thinking, echo the manifest's thinkingId to pin the attempt. Pages contain lossless base64 bytes; offset/nextOffset are byte offsets and total is the complete byte length. Text pages also include readable text. Continue until nextOffset is absent.",
    { gridId: id, cellId: id.optional(), path: z.string().max(4096).optional(),
      kind: z.enum(["output", "thinking", "judgment"]).optional(), thinkingId: id.optional(), offset,
      limit: z.number().int().min(1).max(65536).optional() }, "slopgrid:read", readOnly,
    (args, actor) => operations.results(actor, args));
  register("slopgrid_pause_grid", "Pause an owned unfinished grid. Work already sent to OpenRouter may still incur charges.",
    { gridId: id }, "slopgrid:write", mutation, async (args, actor) => gridPage(await operations.pause(actor, args)));
  register("slopgrid_resume_grid", "Resume or retry unfinished cells of an owned private grid. PAID: new provider calls spend OpenRouter balance. Completed output is retained; published grids cannot resume.",
    { gridId: id, continueWithLowBalance: z.boolean().optional() }, "slopgrid:generate", paid,
    async (args, actor) => gridPage(await operations.resume(actor, args)), true);
  register("slopgrid_set_title", "Set an owned grid's title, up to 40 characters.",
    { gridId: id, title: z.string().trim().max(40) }, "slopgrid:write", mutation,
    async (args, actor) => gridPage(await operations.title(actor, args)));
  register("slopgrid_publish_grid", "IRREVERSIBLE: publish an owned paused or completed grid and its referenced attachments. Unlisted publication is accessible to anyone with its link; public publication also appears in discovery. Published grids cannot become private or resume generation. Public slugs are permanent. Requires explicit confirmation of irreversible publication.",
    { gridId: id, visibility: z.enum(["unlisted", "public"]), slug: z.string().max(200).optional(),
      confirmIrreversiblePublication: z.literal(true) }, "slopgrid:publish",
    { ...mutation, destructiveHint: true }, async (args, actor) => gridPage(await operations.publish(actor, args)));
  register("slopgrid_billing", "Read your inference call history and recorded charges, paginated in batches of 50 using offset.",
    { offset }, "slopgrid:read", readOnly, (args, actor) => operations.billing(actor, args));
  register("slopgrid_attach_image", "Upload a PNG, JPEG or WebP reference image as base64. Accepts up to 20 MiB decoded (27,962,028 base64 characters). Returns an owned attachment ID usable in grid message/variable images.",
    { name: z.string().min(1).max(255), data: z.string().min(4).max(27962028)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/).refine((value) => value.length % 4 === 0, "Use padded base64.") },
    "slopgrid:write", { ...mutation, idempotentHint: false }, ({ name, data }, actor) => {
      const bytes = Buffer.from(data, "base64");
      return operations.attach(actor, { name, bytes });
    });
}
