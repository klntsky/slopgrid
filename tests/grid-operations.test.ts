import { test } from "node:test";
import assert from "node:assert/strict";
import { gridOperationsFixture } from "./grid-operations-fixture.js";
import { currentDefinition } from "./current-grid-fixture.js";
import { pixelPng } from "./reference-image-fixture.js";

test("creation replay preserves ownership and never restarts a saved paused grid", { timeout: 10000 }, async (t) => {
  const { operations, context, generation, store, provider } = await gridOperationsFixture(t);
  await generation.drain();
  const request = { definition: currentDefinition(), creationRequestId: "mcp-create-replay-001" };
  const created = await operations.create(context(), request);
  assert.equal(created.created, true);
  assert.equal(created.grid.startOutcome, "not_started");
  await generation.accept();
  const replay = await operations.create(context(), request);
  assert.equal(replay.created, false);
  assert.equal(replay.grid.id, created.grid.id);
  assert.equal(provider.started.length, 0);
  assert.equal(store.all().length, 1);
  await assert.rejects(operations.create(context(), { ...request,
    definition: currentDefinition({ budgetUsd: 2 }) }), { status: 409 });
  const stranger = { ...context(), session: { id: "other-owner", created: Date.now() } };
  await assert.rejects(operations.get(stranger, { gridId: created.grid.id }), { status: 404 });
  await operations.resume(context(), { gridId: created.grid.id });
  assert.equal((await operations.get(context(), { gridId: created.grid.id })).status, "running");
  await operations.pause(context(), { gridId: created.grid.id });
  await operations.publish(context(), { gridId: created.grid.id, visibility: "public", slug: "operation-result" });
  await assert.rejects(operations.resume(context(), { gridId: created.grid.id }), { status: 409 });
  assert.equal((await operations.get(stranger, { gridId: created.grid.id })).canEdit, false);
});

test("result pages preserve complete output bytes and never read another cell's artifact", { timeout: 10000 }, async (t) => {
  const { operations, context, store, completeGrid } = await gridOperationsFixture(t);
  const created = await operations.create(context(), {
    definition: currentDefinition(), creationRequestId: "result-content-page-001",
  });
  await completeGrid(created.grid.id);
  const grid = store.get(created.grid.id)!;
  const cell = grid.cells[0];
  const manifest = await operations.results(context(), { gridId: grid.id });
  assert.ok("cells" in manifest);
  assert.deepEqual(manifest.cells[0].files, ["index.md"]);
  const chunks: Buffer[] = [];
  let offset = 0;
  for (;;) {
    const result = await operations.results(context(), {
      gridId: grid.id, cellId: cell.id, path: "index.md", offset, limit: 7,
    });
    assert.ok("data" in result);
    chunks.push(Buffer.from(result.data, "base64"));
    if (result.nextOffset === undefined) break;
    offset = result.nextOffset;
  }
  assert.equal(Buffer.concat(chunks).toString(), cell.generationId);
  await assert.rejects(operations.results(context(), {
    gridId: grid.id, cellId: "another-cell", path: "index.md",
  }), { status: 404 });
});

test("saved thinking and judgment details are authorized paginated MCP-readable results", { timeout: 10000 }, async (t) => {
  const { operations, context, store, completeGrid } = await gridOperationsFixture(t);
  const created = await operations.create(context(), {
    definition: currentDefinition({ judge: true }), creationRequestId: "thinking-judgment-001",
  });
  await completeGrid(created.grid.id, true);
  const cellId = store.get(created.grid.id)!.cells[0].id;
  const manifest = await operations.results(context(), { gridId: created.grid.id, cellId });
  assert.ok("cells" in manifest);
  assert.equal(manifest.cells[0].judgeStatus, "complete");
  assert.ok(manifest.cells[0].thinkingId);
  await assert.rejects(operations.results(context(), {
    gridId: created.grid.id, cellId, kind: "thinking", thinkingId: "superseded-attempt",
  }), { status: 404 });
  for (const kind of ["thinking", "judgment"] as const) {
    const chunks: Buffer[] = [];
    let offset = 0;
    for (;;) {
      const result = await operations.results(context(), {
        gridId: created.grid.id, cellId, kind, offset, limit: 5,
        ...(kind === "thinking" && { thinkingId: manifest.cells[0].thinkingId }),
      });
      assert.ok("data" in result);
      chunks.push(Buffer.from(result.data, "base64"));
      if (result.nextOffset === undefined) break;
      offset = result.nextOffset;
    }
    const value = Buffer.concat(chunks).toString();
    if (kind === "thinking") assert.equal(value, "Saved reasoning trace");
    else assert.deepEqual(JSON.parse(value).results, [{ verdict: true, explanation: "Fixture judgment details" }]);
    const stranger = { ...context(), session: { id: "stranger", created: Date.now() } };
    await assert.rejects(operations.results(stranger, { gridId: created.grid.id, cellId, kind }), { status: 404 });
  }
});

test("public listing needs no fabricated actor and absent actors cannot list private grids", { timeout: 10000 }, async (t) => {
  const { operations, context, generation } = await gridOperationsFixture(t);
  await generation.drain();
  await operations.create(context(), {
    definition: currentDefinition(), creationRequestId: "public-list-actor-001",
  });
  assert.equal(operations.list(undefined, { public: true }).total, 0);
  assert.throws(() => operations.list(undefined), { status: 401 });
  assert.equal(operations.list(context()).total, 1);
});

test("validation and creation share reference authorization and explicit credential boundaries", { timeout: 10000 }, async (t) => {
  const { operations, context, generation, store } = await gridOperationsFixture(t);
  const reference = operations.attach(context(), { name: "pixel.png", bytes: pixelPng });
  const definition = currentDefinition({ parameters: { input: { kind: "common",
    value: [{ role: "user", content: "Describe", images: [reference] }] } } });
  const validation = await operations.validate(context(), definition);
  assert.equal(validation.cells, 1);
  const stranger = { ...context(), session: { id: "another-session", created: Date.now() } };
  await assert.rejects(operations.validate(stranger, definition), { status: 400 });
  await generation.drain();
  await assert.rejects(operations.create({ ...context(), credential: undefined }, {
    definition, creationRequestId: "missing-credential-001" }), { status: 401 });
  assert.equal(store.all().length, 0);
  const created = await operations.create(context(), { definition, creationRequestId: "with-attachment-001" });
  await assert.rejects(operations.results(stranger, { gridId: created.grid.id }), { status: 404 });
  await assert.rejects(operations.results(context(), { gridId: created.grid.id,
    cellId: store.get(created.grid.id)!.cells[0].id, path: "../db.sqlite" }), { status: 400 });
  assert.deepEqual(operations.billing(context(), { offset: 0 }).calls, []);
});
