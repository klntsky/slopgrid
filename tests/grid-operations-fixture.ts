import type { TestContext } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import { setImmediate } from "node:timers/promises";
import { Store, type Session } from "../server/store.js";
import { createGenerationService } from "../server/generation-service.js";
import { serveGeneration } from "../server/generation-server.js";
import { generationClient } from "../server/generation-client.js";
import { createGridPresenter } from "../server/grid-presentation.js";
import { createModelCatalog } from "../server/model-catalog.js";
import { createRateLimiter } from "../server/rate-limit.js";
import { createGridOperations, type OperationContext } from "../server/grid-operations.js";
import { ControlledProvider } from "./controlled-provider.js";

export async function gridOperationsFixture(t: TestContext) {
  const directory = await mkdtemp("/dev/shm/slopgrid-operations-");
  const store = new Store(join(directory, "db.sqlite"), Buffer.alloc(32, 7));
  const calls = new EventEmitter();
  class Provider extends ControlledProvider {
    override generate(...args: Parameters<ControlledProvider["generate"]>) {
      const result = super.generate(...args);
      calls.emit("started");
      return result;
    }
    override async models() {
      return [{ id: "fixture/text", name: "Fixture", image: false, imageInput: true,
        text: true, reasoning: false, reasoningMandatory: false, structuredOutputs: true }];
    }
    override async balanceUsd() { return 100; }
    override async manualCredits() { return 100; }
    override async judge() {
      return { results: [{ verdict: true, explanation: "Fixture judgment details" }] };
    }
  }
  const provider = new Provider();
  const engine = createGenerationService(store, provider, 1);
  const socket = join(directory, "generation.sock");
  const server = await serveGeneration(engine.api, socket);
  const generation = generationClient(socket);
  const catalog = createModelCatalog(provider);
  const operations = createGridOperations({ store, provider, generation,
    rate: createRateLimiter(), snapshot: createGridPresenter(store, new URL("https://slopgrid.test")),
    updates: new EventEmitter(), catalog });
  const session: Session = { id: "mcp-grant-session", anonymousId: "browser-owner", key: "fixture-provider-key", created: Date.now() };
  store.saveSession(session);
  const context = (): OperationContext => ({ session: store.session(session.id)!,
    credential: store.session(session.id)?.key ? { key: store.session(session.id)!.key!, supplied: false } : undefined,
    rateSubject: session.id });
  t.after(async () => {
    for (const grid of store.all()) engine.jobs.pause(grid);
    await setImmediate();
    catalog.close();
    server.closeAllConnections();
    const closed = Promise.withResolvers<void>();
    server.close(() => closed.resolve());
    await closed.promise;
    engine.executor.previews.clearAll();
    store.db.close();
    await rm(directory, { recursive: true, force: true });
  });
  async function completeGrid(gridId: string, withThinking = false) {
    const grid = store.get(gridId)!;
    const taskId = grid.cells[0].generationId!;
    if (!provider.pending.has(taskId)) {
      const started = Promise.withResolvers<void>();
      calls.once("started", () => started.resolve());
      await started.promise;
    }
    const completed = Promise.withResolvers<void>();
    const unsubscribe = generation.subscribeGrid(gridId, (current) => {
      if (current.status === "complete") completed.resolve();
    }, () => completed.reject(new Error("Generation subscription disconnected")));
    if (withThinking) provider.pending.get(taskId)!.write("Draft output", undefined, "Saved reasoning trace");
    provider.finish(taskId);
    try { await completed.promise; } finally { unsubscribe(); }
  }
  return { store, provider, generation, operations, context, completeGrid };
}
