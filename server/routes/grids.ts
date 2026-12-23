import { Router, type Request, type Response } from "express";
import type { Store } from "../store.js";
import type { Provider } from "../provider.js";
import type { GenerationAPI } from "../generation-api.js";
import type { EventEmitter } from "node:events";
import type { SessionReader } from "../session.js";
import type { RateLimiter } from "../rate-limit.js";
import type { GridPresenter } from "../grid-presentation.js";
import { manualKey } from "../manual-keys.js";
import { createGridOperations, OperationError, type OperationContext } from "../grid-operations.js";

export function createGridRoutes({ store, provider, generation, session, rate, snapshot, updates }: {
  store: Store; provider: Provider; generation: GenerationAPI; session: SessionReader;
  rate: RateLimiter; snapshot: GridPresenter; updates: EventEmitter;
}) {
  const app = Router();
  const operations = createGridOperations({ store, provider, generation, rate, snapshot, updates });
  function context(req: Request, res: Response): OperationContext {
    const s = session(req, res);
    const supplied = manualKey(req);
    const key = supplied ?? s.key;
    return { session: s,
      credential: key ? { key, supplied: supplied !== undefined } : undefined,
      rateSubject: s.id, networkSubject: String(req.ip) };
  }
  function route(action: (req: Request, res: Response) => unknown) {
    return async (req: Request, res: Response) => {
      try { await action(req, res); }
      catch (error) {
        if (!(error instanceof OperationError)) throw error;
        res.status(error.status).json({ error: error.message,
          ...(error.code !== undefined && error.code !== "AUTH_REQUIRED" && { code: error.code }),
          ...(error.balanceUsd !== undefined && { balanceUsd: error.balanceUsd }) });
      }
    };
  }
  app.get("/api/inference-capacity", route(async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(await operations.capacity(context(req, res), { format: req.query.format === "image" ? "image" : "svg" }));
  }));
  app.get(["/api/grids", "/api/grids/public"], route((req, res) => {
    const value = req.query.page ?? "1";
    const page = typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(page)) throw new OperationError(400, "Invalid page");
    res.set("Cache-Control", "no-store");
    // Public listing does not create a browser identity.
    const actor = req.path === "/api/grids" ? context(req, res) : undefined;
    res.json(operations.list(actor, { page, public: req.path !== "/api/grids" }));
  }));
  app.post("/api/grids", route(async (req, res) => {
    const actor = context(req, res);
    const definition = { ...req.body };
    delete definition.creationRequestId;
    delete definition.sourceGridId;
    delete definition.reuseArtifacts;
    delete definition.continueWithLowBalance;
    const result = await operations.create(actor, { definition,
      creationRequestId: req.body?.creationRequestId,
      sourceGridId: req.body?.sourceGridId, reuseArtifacts: req.body?.reuseArtifacts,
      continueWithLowBalance: req.body?.continueWithLowBalance });
    res.status(result.created ? 201 : 200).json(result.grid);
  }));
  app.get("/api/grid-slugs/:slug", route((req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(operations.slug(String(req.params.slug)));
  }));
  app.get("/api/grids/:id", route(async (req, res) => {
    res.json(await operations.get(context(req, res), { gridId: String(req.params.id) }));
  }));
  app.patch("/api/grids/:id/title", route(async (req, res) => {
    res.json(await operations.title(context(req, res), { gridId: String(req.params.id), title: req.body?.title }));
  }));
  app.post("/api/grids/:id/retry", route(async (req, res) => {
    res.json(await operations.resume(context(req, res), { gridId: String(req.params.id),
      continueWithLowBalance: req.body?.continueWithLowBalance }));
  }));
  app.post("/api/grids/:id/pause", route(async (req, res) => {
    res.json(await operations.pause(context(req, res), { gridId: String(req.params.id) }));
  }));
  app.post("/api/grids/:id/edit", route(async (req, res) => {
    res.json(await operations.pause(context(req, res), { gridId: String(req.params.id), edit: true }));
  }));
  app.post("/api/grids/:id/publish", route(async (req, res) => {
    res.json(await operations.publish(context(req, res), { gridId: String(req.params.id),
      visibility: req.body?.visibility, slug: req.body?.slug }));
  }));
  return app;
}
