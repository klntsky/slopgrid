import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { appFixture } from "./app-fixture.js";
import { ControlledProvider } from "./controlled-provider.js";
import { currentDefinition } from "./current-grid-fixture.js";
import { until } from "./runtime-fixture.js";
import type { Grid } from "../server/domain.js";
import type { Model } from "../server/provider.js";
import { z } from "zod";

class Provider extends ControlledProvider {
  balance = 10;
  balanceError = false;
  override async manualCredits() {
    if (this.balanceError) throw new Error("Billing unavailable");
    return this.balance;
  }
  override async models(): Promise<Model[]> {
    return ["fixture/text", "fixture/image"].map((id) => ({
      id,
      name: id,
      text: true,
      image: true,
      imageInput: false,
      reasoning: false,
      reasoningMandatory: false,
      pricing: { prompt: 0, completion: 0.001 },
      contextLength: 10000,
      maxCompletionTokens: 100,
    }));
  }
}

async function fixture(t: TestContext) {
  const provider = new Provider();
  const app = await appFixture(t, { provider });
  async function client(ip: string, cookie?: string) {
    if (!cookie) {
      const response = await fetch(`${app.origin}/api/session`, {
        headers: { "x-forwarded-for": ip },
      });
      cookie = response.headers.get("set-cookie")!.split(";")[0];
      await response.arrayBuffer();
    }
    return {
      cookie,
      async create(
        extra: Record<string, unknown> = {},
        format: "markdown" | "image" = "markdown",
      ) {
        return fetch(`${app.origin}/api/grids`, {
          method: "POST",
          headers: {
            authorization: "Bearer fixture",
            "content-type": "application/json",
            "x-forwarded-for": ip,
            cookie,
          },
          body: JSON.stringify({
            ...currentDefinition({ format, parallelWorkers: 1 }),
            ...extra,
          }),
        });
      },
    };
  }
  async function started(response: Response) {
    assert.equal(response.status, 201, await response.clone().text());
    const grid: Grid & { startOutcome: string } = await response.json();
    assert.equal(grid.startOutcome, "started");
    return grid;
  }
  async function complete(grid: Grid) {
    const taskId = grid.cells[0].generationId!;
    await until(() => provider.pending.has(taskId), Boolean);
    provider.finish(taskId);
    await until(
      () => app.store.get(grid.id)?.status,
      (status) => status === "complete",
    );
  }
  return { ...app, provider, client, started, complete };
}

for (const scope of ["session", "IP"] as const)
  test(`creation allows 20 starts per ${scope} and rejected requests do not charge the other allowance`, async (t) => {
    const f = await fixture(t);
    const original = await f.client("192.0.2.100");
    for (let index = 0; index < 20; index++) {
      const client =
        scope === "session"
          ? await f.client(`192.0.2.${index + 1}`, original.cookie)
          : await f.client("192.0.2.100");
      await f.started(await client.create());
    }
    const blocked =
      scope === "session"
        ? await f.client("192.0.2.101", original.cookie)
        : await f.client("192.0.2.100");
    const rejected = await blocked.create();
    assert.equal(rejected.status, 429);
    assert.equal(
      (await rejected.json()).error,
      "Grid limit reached. Try again in an hour.",
    );
    const available =
      scope === "session"
        ? await f.client("192.0.2.101")
        : await f.client("192.0.2.101", blocked.cookie);
    for (let index = 0; index < 20; index++)
      await f.started(await available.create());
    assert.equal((await available.create()).status, 429);
  });

test("balance errors, low-balance rejection and engine startup failures preserve all 20 starts", async (t) => {
  const f = await fixture(t);
  const client = await f.client("192.0.2.110");
  f.provider.balanceError = true;
  for (let index = 0; index < 21; index++)
    assert.equal((await client.create()).status, 502);
  f.provider.balanceError = false;
  f.provider.balance = 0;
  for (let index = 0; index < 21; index++) {
    const response = await client.create({}, "image");
    assert.equal(response.status, 409, await response.clone().text());
    assert.equal((await response.json()).code, "LOW_BALANCE");
  }
  f.provider.balance = 10;
  await f.generation.drain();
  for (let index = 0; index < 21; index++) {
    const response = await client.create();
    assert.equal(response.status, 201, await response.clone().text());
    assert.equal((await response.json()).startOutcome, "not_started");
  }
  await f.generation.accept();
  for (let index = 0; index < 20; index++)
    await f.started(await client.create());
  assert.equal((await client.create()).status, 429);
});

test("provider billing errors refund both creation allowances", async (t) => {
  const f = await fixture(t);
  const client = await f.client("192.0.2.120");
  for (let index = 0; index < 21; index++) {
    const grid = await f.started(await client.create());
    const taskId = grid.cells[0].generationId!;
    await until(() => f.provider.pending.has(taskId), Boolean);
    f.provider.fail(taskId, 402);
    await until(
      () => f.store.get(grid.id),
      (saved) => saved?.interruption === "billing",
    );
  }
  for (let index = 0; index < 20; index++)
    await f.started(await client.create());
  assert.equal((await client.create()).status, 429);
});

for (const action of ["edit", "retry"] as const)
  test(`billing refunds survive ${action} and release both session and IP slots`, async (t) => {
    const f = await fixture(t);
    const original = await f.client("192.0.2.121");
    for (let index = 0; index < 19; index++)
      await f.complete(await f.started(await original.create()));
    const failed = await f.started(await original.create());
    const taskId = failed.cells[0].generationId!;
    await until(() => f.provider.pending.has(taskId), Boolean);
    f.provider.fail(taskId, 402);
    await until(
      () => f.store.get(failed.id)?.cells[0].errorCode,
      (code) => code === 402,
    );
    const moved = await f.client("192.0.2.122", original.cookie);
    if (action === "retry")
      await f.complete(await f.started(await moved.create()));
    const response = await fetch(
      `${f.origin}/api/grids/${failed.id}/${action}`,
      {
        method: "POST",
        headers: { cookie: original.cookie, authorization: "Bearer fixture" },
      },
    );
    assert.equal(response.status, 200, await response.clone().text());
    await response.arrayBuffer();
    const replacement =
      action === "edit" ? original : await f.client("192.0.2.121");
    await f.complete(await f.started(await replacement.create()));
    assert.equal((await replacement.create()).status, 429);
    assert.equal((await moved.create()).status, 429);
  });

test("completed inference still counts when its startup acknowledgement is lost", async (t) => {
  const f = await fixture(t);
  const client = await f.client("192.0.2.123");
  for (let index = 0; index < 19; index++)
    await f.complete(await f.started(await client.create()));
  const blocked = Promise.withResolvers<{
    id: string;
    disconnect: () => void;
  }>();
  f.engineServer.prependOnceListener("request", (_request, response) => {
    t.mock.method(response, "end", (body: unknown) => {
      const { id } = z
        .object({ id: z.string() })
        .parse(JSON.parse(String(body)));
      blocked.resolve({ id, disconnect: () => response.destroy() });
      return response;
    });
  });
  const creating = client.create();
  const { id, disconnect } = await blocked.promise;
  try {
    await f.complete(f.store.get(id)!);
  } finally {
    disconnect();
  }
  const created = await creating;
  assert.equal(created.status, 201);
  assert.equal((await created.json()).startOutcome, "unknown");
  assert.equal((await client.create()).status, 429);
});

test("concurrent starts share 20 slots and creation replay does not consume another slot", async (t) => {
  const f = await fixture(t);
  const client = await f.client("192.0.2.130");
  const body = { creationRequestId: "quota-replayed-creation" };
  const first = await f.started(await client.create(body));
  for (let index = 0; index < 21; index++) {
    const replay = await client.create(body);
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).id, first.id);
  }
  const responses = await Promise.all(
    Array.from({ length: 25 }, () => client.create()),
  );
  assert.equal(
    responses.filter((response) => response.status === 201).length,
    19,
  );
  assert.equal(
    responses.filter((response) => response.status === 429).length,
    6,
  );
  const denied = await client.create();
  assert.equal(denied.status, 429);
  const replay = await client.create(body);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, first.id);
});
