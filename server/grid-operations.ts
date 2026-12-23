import { z } from "zod";
import { open } from "node:fs/promises";
import { extname } from "node:path";
import type { EventEmitter } from "node:events";
import type { Store, Session } from "./store.js";
import type { Provider } from "./provider.js";
import type { GenerationAPI } from "./generation-api.js";
import type { GridPresenter, GridView } from "./grid-presentation.js";
import type { RateLimiter } from "./rate-limit.js";
import type { ModelCatalog, ModelInfo } from "./model-catalog.js";
import type { BillingPage } from "./billing.js";
import type { GridListPage } from "./grid-listing.js";
import type { ReferenceImage } from "./image-settings.js";
import { gridSchema, type Grid, type GridInput, type Cell } from "./domain.js";
import { selectedReferences } from "./image-settings.js";
import { reuseArtifacts } from "./artifact-reuse.js";
import { createWorkflow, projectWorkflow } from "./workflow.js";
import { canViewGrid, ownsGrid } from "./grid-policy.js";
import { anonymousOwner } from "./session.js";
import { presentIdentity } from "./grid-presentation.js";
import { gridListPage } from "./grid-listing.js";
import { prepareGridModels } from "./model-resolution.js";
import { ModelResolutionError } from "./model-alias.js";
import { createInferenceGuard, inferenceCapacity, OperationError } from "./inference-policy.js";
import { token } from "./ids.js";
import { creationRequest } from "./creation-request.js";
import { safePath } from "./files.js";
import { isGridSlug, slugNamingError } from "../shared/grid-slug.js";
export { OperationError } from "./inference-policy.js";

/** Created only by trusted transport adapters; credentials never form operation results. */
export type OperationContext = {
  session: Session;
  credential?: { key: string; supplied: boolean };
  rateSubject: string;
  networkSubject?: string;
};
export type CreateGridOperation = {
  definition: unknown;
  creationRequestId?: string;
  sourceGridId?: string;
  reuseArtifacts?: boolean;
  continueWithLowBalance?: boolean;
};

export type CreatedGridView = (GridView | { id: string }) & {
  startOutcome: "started" | "not_started" | "unknown";
};
export type ResultPage = {
  gridId: string;
  cells: { id: string; status: Cell["status"]; files: string[]; mediaType?: string;
    thinkingId?: string; judgeStatus?: Cell["status"] }[];
  total: number;
  nextOffset?: number;
} | {
  gridId: string; cellId?: string; path?: string; kind: "output" | "thinking" | "judgment"; thinkingId?: string; mediaType: string;
  encoding: "base64"; data: string; text?: string;
  offset: number; total: number; nextOffset?: number;
};
export interface GridOperations {
  models(): Promise<ModelInfo[]>;
  validate(context: OperationContext, definition: unknown): Promise<{ input: GridInput; cells: number }>;
  capacity(context: OperationContext, request?: { format?: GridInput["format"] }): Promise<{ balanceUsd: number | null; parallelWorkers: number }>;
  create(context: OperationContext, request: CreateGridOperation): Promise<{ created: boolean; grid: CreatedGridView }>;
  list(context: OperationContext | undefined, request?: { page?: number; public?: boolean }): GridListPage;
  slug(slug: string): { id: string };
  get(context: OperationContext, request: { gridId: string }): Promise<GridView>;
  title(context: OperationContext, request: { gridId: string; title: unknown }): Promise<GridView>;
  resume(context: OperationContext, request: { gridId: string; continueWithLowBalance?: boolean }): Promise<GridView>;
  pause(context: OperationContext, request: { gridId: string; edit?: boolean }): Promise<GridView>;
  publish(context: OperationContext, request: { gridId: string; visibility: unknown; slug?: unknown }): Promise<GridView>;
  billing(context: OperationContext, request?: { offset?: number }): BillingPage;
  attach(context: OperationContext, request: { name: string; bytes: Buffer }): ReferenceImage;
  results(context: OperationContext, request: {
    gridId: string; cellId?: string; path?: string; kind?: "output" | "thinking" | "judgment";
    thinkingId?: string; offset?: number; limit?: number;
  }): Promise<ResultPage>;
}

export function createGridOperations({ store, provider, generation, rate, snapshot, updates, catalog }: {
  store: Store; provider: Provider; generation: GenerationAPI; rate: RateLimiter;
  snapshot: GridPresenter; updates: EventEmitter; catalog?: ModelCatalog;
}): GridOperations {
  const allowInference = createInferenceGuard(store, provider);
  function readGrid(context: OperationContext, id: string, view = false) {
    const grid = store.get(id);
    if (!grid || !(view ? canViewGrid(grid, context.session) : ownsGrid(grid, context.session)))
      throw new OperationError(404, "Grid not found");
    return grid;
  }
  async function prepare(context: OperationContext, definition: unknown) {
    const parsed = gridSchema.safeParse(definition);
    if (!parsed.success) throw new OperationError(400, parsed.error.issues[0].message);
    if (selectedReferences(parsed.data).some((image) => !store.references.allowed(image.id, context.session)))
      throw new OperationError(400, "A reference image is unavailable.");
    try {
      return prepareGridModels(store.references.input(parsed.data), await provider.models());
    } catch (error) {
      throw new OperationError(error instanceof ModelResolutionError ? 400 : 502,
        error instanceof ModelResolutionError ? error.message : "Could not load OpenRouter models. Try again.");
    }
  }
  async function saved(context: OperationContext, grid: Grid, start: boolean) {
    try {
      const current = start ? await generation.startGrid({ gridId: grid.id,
        sessionId: context.session.id, manualKey: context.credential?.supplied ? context.credential.key : undefined })
        : await generation.getGrid(grid.id);
      return { ...snapshot(current, context.session),
        startOutcome: current.status === "paused" ? "not_started" as const : "started" as const };
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error && typeof error.code === "string"
        ? error.code : undefined;
      if (!["UNAVAILABLE", "DRAINING", "PERSISTENCE_UNAVAILABLE", "AUTH_REQUIRED"].includes(code ?? "")) throw error;
      return { id: grid.id, startOutcome: ["UNAVAILABLE", "PERSISTENCE_UNAVAILABLE"].includes(code!)
        ? "unknown" as const : "not_started" as const };
    }
  }
  async function changed(context: OperationContext, id: string) {
    const current = await generation.getGrid(id);
    updates.emit(id, current);
    return snapshot(current, context.session);
  }
  return {
    async models() {
      try { return await (catalog ? catalog.read() : provider.models()); }
      catch { throw new OperationError(502, "Could not load OpenRouter models. Try again."); }
    },
    async validate(context: OperationContext, definition: unknown) {
      const prepared = await prepare(context, definition);
      return { input: prepared.input, cells: prepared.cells.length };
    },
    async capacity(context: OperationContext, { format = "svg" }: { format?: GridInput["format"] } = {}) {
      if (!context.credential) throw new OperationError(401, "Connect OpenRouter before generating.", "AUTH_REQUIRED");
      if (!rate(`capacity:${context.rateSubject}`, 60, 60000))
        throw new OperationError(429, "Too many balance checks. Try again shortly.");
      try { return await inferenceCapacity(provider, context.credential.key, context.credential.supplied, format); }
      catch { throw new OperationError(502, "Could not check your OpenRouter balance. Try again."); }
    },
    async create(context: OperationContext, request: CreateGridOperation) {
      const s = context.session;
      const requestId = z.string().min(16).max(200).optional().safeParse(request.creationRequestId);
      if (!requestId.success) throw new OperationError(400, "Invalid creation request ID.");
      // Fingerprint the original request, before domain defaults and model resolution.
      const body = { ...(request.definition as Record<string, unknown>),
        ...(request.sourceGridId !== undefined && { sourceGridId: request.sourceGridId }),
        ...(request.reuseArtifacts !== undefined && { reuseArtifacts: request.reuseArtifacts }) };
      const creation = requestId.data ? creationRequest(store, s, requestId.data, body) : undefined;
      const previous = creation?.existing();
      if (previous) return { created: false, grid: await saved(context, previous, false) };
      if (!context.credential) throw new OperationError(401, "Connect OpenRouter before generating.", "AUTH_REQUIRED");
      const reuse = z.object({ sourceGridId: z.string().min(1).optional(), reuseArtifacts: z.boolean().default(false) }).safeParse(request);
      if (!reuse.success) throw new OperationError(400, "Invalid artifact reuse request.");
      const source = reuse.data.sourceGridId ? store.get(reuse.data.sourceGridId) : undefined;
      if (reuse.data.sourceGridId && (!source || !canViewGrid(source, s))) throw new OperationError(404, "Grid not found");
      const { input, cells: preparedCells } = await prepare(context, request.definition);
      const cells = preparedCells.map((cell) => ({ ...cell, id: token() }));
      const tasks = createWorkflow(input, cells);
      if (!rate(`create:${context.rateSubject}`, 10) ||
        (context.networkSubject !== undefined && !rate(`create-ip:${context.networkSubject}`, 30)))
        throw new OperationError(429, "Grid limit reached. Try again in an hour.");
      const grid: Grid & { input: typeof input } = { id: token(), owner: anonymousOwner(s), ownerUserId: s.userId,
        input, status: "paused", published: false, visibility: "private", cells, createdAt: new Date().toISOString() };
      if (source && reuse.data.reuseArtifacts) await reuseArtifacts(store, provider, source, tasks);
      projectWorkflow(grid, tasks);
      if (cells.some((cell) => cell.status !== "complete"))
        await allowInference(context, input.parallelWorkers, input.format, cells, request.continueWithLowBalance === true);
      if (cells.every((cell) => cell.status === "complete")) grid.status = "complete";
      const inserted = creation ? creation.insert(grid, tasks) : (store.insert(grid, tasks), grid);
      const created = inserted.id === grid.id;
      return { created, grid: await saved(context, inserted, created) };
    },
    list(context: OperationContext | undefined, { page = 1, public: publicOnly = false }: { page?: number; public?: boolean } = {}) {
      if (!Number.isSafeInteger(page) || page < 1) throw new OperationError(400, "Invalid page");
      if (!publicOnly && !context) throw new OperationError(401, "Authorize access before listing your grids.");
      return gridListPage(store, page, publicOnly ? undefined : context!.session);
    },
    slug(slug: string) {
      const id = isGridSlug(slug) ? store.gridIdBySlug(slug) : undefined;
      if (!id) throw new OperationError(404, "Grid not found");
      return { id };
    },
    async get(context: OperationContext, { gridId }: { gridId: string }) {
      readGrid(context, gridId, true);
      return snapshot(await generation.getGrid(gridId), context.session);
    },
    async title(context: OperationContext, { gridId, title }: { gridId: string; title: unknown }) {
      readGrid(context, gridId);
      const parsed = z.string().trim().max(40).safeParse(title);
      if (!parsed.success) throw new OperationError(400, "Use a title of up to 40 characters.");
      store.setTitle(gridId, parsed.data);
      return changed(context, gridId);
    },
    async resume(context: OperationContext, { gridId, continueWithLowBalance }: { gridId: string; continueWithLowBalance?: boolean }) {
      const grid = readGrid(context, gridId);
      if (grid.published) throw new OperationError(409, "Published grids cannot be changed.");
      if (!context.credential) throw new OperationError(401, "Reconnect OpenRouter to continue.", "AUTH_REQUIRED");
      const current = await generation.getGrid(gridId);
      if (current.status === "running") return snapshot(current, context.session);
      const unfinished = grid.cells.some((cell) => cell.status !== "complete");
      if (unfinished) await allowInference(context, grid.input.parallelWorkers, grid.input.format,
        current.cells, continueWithLowBalance === true);
      if (!rate(`retry:${context.rateSubject}`, 30)) throw new OperationError(429, "Retry limit reached. Try again in an hour.");
      const resumed = unfinished ? await generation.startGrid({ gridId, sessionId: context.session.id,
        manualKey: context.credential.supplied ? context.credential.key : undefined }) : current;
      return snapshot(resumed, context.session);
    },
    async pause(context: OperationContext, { gridId, edit = false }: { gridId: string; edit?: boolean }) {
      const grid = readGrid(context, gridId);
      if (edit ? grid.published : grid.published || grid.status === "complete")
        throw new OperationError(409, edit ? "Published grids can only be forked." : "This grid has finished generating.");
      return snapshot(await generation.pauseGrid({ gridId, sessionId: context.session.id }), context.session);
    },
    async publish(context: OperationContext, { gridId, visibility, slug }: { gridId: string; visibility: unknown; slug?: unknown }) {
      readGrid(context, gridId);
      const parsed = z.enum(["private", "unlisted", "public"]).safeParse(visibility);
      if (!parsed.success) throw new OperationError(400, "Choose a valid visibility.");
      const parsedSlug = z.string().refine((value) => value === "" || isGridSlug(value)).optional().safeParse(slug);
      if (!parsedSlug.success) throw new OperationError(400, slugNamingError);
      const error = store.publish(gridId, parsed.data,
        presentIdentity(context.session.userId ? store.user(context.session.userId) : undefined), parsedSlug.data);
      if (error) throw new OperationError(409, error);
      return changed(context, gridId);
    },
    billing(context: OperationContext, { offset = 0 }: { offset?: number } = {}) {
      if (!Number.isSafeInteger(offset) || offset < 0) throw new OperationError(400, "Invalid page");
      return store.billing.page(anonymousOwner(context.session), offset, context.session.userId);
    },
    attach(context: OperationContext, { name, bytes }: { name: string; bytes: Buffer }) {
      if (!name || name.length > 255 || !bytes.length) throw new OperationError(400, "Choose an image file.");
      if (bytes.length > 20 * 1024 * 1024) throw new OperationError(413, "Image file is too large.");
      const image = store.references.add(bytes, name, context.session);
      if (!image) throw new OperationError(400, "Choose a PNG, JPEG, or WebP image.");
      return image;
    },
    async results(context: OperationContext, { gridId, cellId, path, kind = "output", thinkingId,
      offset = 0, limit = 65536 }: {
      gridId: string; cellId?: string; path?: string; kind?: "output" | "thinking" | "judgment";
      thinkingId?: string; offset?: number; limit?: number;
    }) {
      const grid = readGrid(context, gridId, true);
      if (path !== undefined && (!cellId || kind !== "output" || !safePath(path)))
        throw new OperationError(400, "Choose a safe output path and cell.");
      if ((kind !== "output" || thinkingId !== undefined) && !cellId)
        throw new OperationError(400, "Choose a cell to read its saved trace or judgment.");
      if (thinkingId !== undefined && kind !== "thinking")
        throw new OperationError(400, "A thinking attempt applies only to saved thinking.");
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 65536)
        throw new OperationError(400, "Invalid result page.");
      const cells = cellId ? grid.cells.filter((cell) => cell.id === cellId) : grid.cells;
      if (cellId && !cells.length) throw new OperationError(404, "Output not found");
      if (kind === "output" && path === undefined) {
        const size = Math.min(limit, 50);
        return { gridId, cells: cells.slice(offset, offset + size).map((cell) => ({ id: cell.id,
          status: cell.status, files: cell.provenance?.files ?? [], mediaType: cell.mediaType,
          thinkingId: cell.thinkingId, judgeStatus: cell.judge?.status })),
          total: cells.length, nextOffset: offset + size < cells.length ? offset + size : undefined };
      }
      const cell = cells[0];
      function content(data: Buffer, total: number, mediaType: string, savedThinkingId?: string) {
        return { gridId, cellId, path, kind, thinkingId: savedThinkingId, mediaType,
          encoding: "base64" as const, data: data.toString("base64"),
          ...(mediaType.startsWith("text/") || ["application/json", "image/svg+xml"].includes(mediaType)
            ? { text: data.toString("utf8") } : {}),
          offset, total, nextOffset: offset + data.length < total ? offset + data.length : undefined };
      }
      if (kind === "judgment") {
        if (!cell.judge) throw new OperationError(404, "Judgment not found");
        const data = Buffer.from(JSON.stringify(cell.judge));
        if (offset > data.length) throw new OperationError(400, "Invalid result page.");
        return content(data.subarray(offset, offset + limit), data.length, "application/json");
      }
      let file: string | undefined;
      let savedThinkingId: string | undefined;
      let mediaType: string;
      if (kind === "thinking") {
        const metadata = store.outputMetadata(cell.id);
        if (!metadata?.thinkingId || !metadata.thinkingSourceId ||
          (thinkingId !== undefined && thinkingId !== metadata.thinkingId))
          throw new OperationError(404, "Saved thinking not found");
        savedThinkingId = metadata.thinkingId;
        file = store.files.thinkingPath(metadata.thinkingSourceId, savedThinkingId);
        mediaType = "text/plain";
      } else {
        file = cell.artifactId && path && cell.provenance?.files.includes(path)
          ? store.files.path(cell.artifactId, path) : undefined;
        const mediaTypes: Record<string, string> = { ".html": "text/html", ".md": "text/markdown",
          ".json": "application/json", ".svg": "image/svg+xml", ".css": "text/css",
          ".js": "text/javascript", ".txt": "text/plain" };
        mediaType = path === "image" ? cell.mediaType ?? "application/octet-stream"
          : mediaTypes[extname(path!)] ?? "application/octet-stream";
      }
      if (!file) throw new OperationError(404, "Output not found");
      const handle = await open(file, "r");
      try {
        const { size } = await handle.stat();
        if (offset > size) throw new OperationError(400, "Invalid result page.");
        const bytes = Buffer.allocUnsafe(Math.min(limit, size - offset));
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, offset);
        return content(bytes.subarray(0, bytesRead), size, mediaType, savedThinkingId);
      } finally { await handle.close(); }
    },
  };
}
