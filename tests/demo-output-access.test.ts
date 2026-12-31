import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, get, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { createApp } from "../server/app.js";
import { expandGrid, type Grid } from "../server/domain.js";
import { createFrontendRoutes } from "../server/frontend.js";
import { generationClient } from "../server/generation-client.js";
import { token } from "../server/ids.js";
import { createWorkflow } from "../server/workflow.js";
import { currentInput } from "./current-grid-fixture.js";

const origin = new URL("https://ded.demo.ts.net:8443");
const outputDomain = "-output.demo.invalid";

test("demo website access allocates only after authorization and keeps private cells isolated", async (t) => {
  const dir = await mkdtemp("/dev/shm/slopgrid-demo-output-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  const allocations: string[] = [];
  const ports = new Map<string, number>();
  let allocatedOverride: string | undefined;
  const { app, store, modelCatalog } = createApp({
    origin: origin.origin,
    outputDomain,
    database: ":memory:",
    outputsPath: join(dir, "outputs"),
    secret: Buffer.alloc(32, 7),
    github: { clientId: "fixture", clientSecret: "fixture" },
    sessionCookieName: "__Host-slopgrid-demo",
    generation: generationClient(join(dir, "generation.sock")),
    async resolveDemoOutputOrigin(cellId) {
      allocations.push(cellId);
      const port = ports.get(cellId);
      assert.ok(port);
      return allocatedOverride ?? `https://${origin.hostname}:${port}`;
    },
  });
  t.after(() => {
    modelCatalog.close();
    store.db.close();
  });
  await writeFile(
    join(dir, "index.html"),
    "<!doctype html><html><head></head></html>",
  );
  app.use(await createFrontendRoutes(dir));
  const owner = token();
  const stranger = token();
  for (const id of [owner, stranger])
    store.saveSession({ id, created: Date.now() });
  function completeWebsite(port: number) {
    const input = currentInput({ format: "html" });
    const grid: Grid & { input: typeof input } = {
      id: token(),
      owner,
      input,
      status: "complete",
      published: false,
      visibility: "private",
      createdAt: new Date().toISOString(),
      cells: expandGrid(input).map((cell) => ({
        ...cell,
        id: token(),
        status: "complete",
      })),
    };
    const tasks = createWorkflow(input, grid.cells);
    const artifactId = token();
    const files = {
      "index.html": "<h1>Website</h1>",
      "pages/hello.html": "<h1>Hello</h1>",
    };
    for (const task of tasks) {
      if (task.kind !== "generation") continue;
      task.status = "complete";
      task.output = {
        artifactId,
        provenance: { signature: "fixture", files: Object.keys(files) },
      };
    }
    store.files.write(artifactId, files);
    store.insert(grid, tasks);
    const cellId = grid.cells[0].id;
    ports.set(cellId, port);
    return {
      gridId: grid.id,
      cellId,
      origin: `https://${origin.hostname}:${port}`,
    };
  }
  const first = completeWebsite(34567);
  const second = completeWebsite(34568);
  const server = createServer(app);
  t.after(async () => {
    server.closeAllConnections();
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    server.close((error) => (error ? reject(error) : resolve()));
    await promise;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const { port } = address;
  function request(path: string, host: string, cookie?: string) {
    const { promise, resolve, reject } =
      Promise.withResolvers<IncomingMessage>();
    get(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: { host, ...(cookie ? { cookie } : {}) },
      },
      (response) => {
        response.resume();
        resolve(response);
      },
    ).once("error", reject);
    return promise;
  }
  const entry = (cellId: string, session?: string, path?: string) =>
    request(
      `/outputs/${cellId}/website${path ? `?path=${encodeURIComponent(path)}` : ""}`,
      origin.host,
      session ? `__Host-slopgrid-demo=${session}` : undefined,
    );
  const isolated = (cellId: string, path: string, cookie?: string) =>
    request(path, cellId + outputDomain, cookie);

  const html = await request("/", origin.host);
  assert.equal(html.statusCode, 200);
  assert.equal(html.headers["origin-agent-cluster"], "?1");
  const policy = html.headers["content-security-policy"];
  assert.ok(typeof policy === "string");
  assert.match(policy, /frame-src 'self' https:\/\/ded\.demo\.ts\.net:\*;/);
  assert.equal((await entry(first.cellId)).statusCode, 404);
  assert.equal((await entry(first.cellId, stranger)).statusCode, 404);
  assert.equal((await entry(token(), owner)).statusCode, 404);
  assert.equal(
    (await entry(first.cellId, owner, "../index.html")).statusCode,
    404,
  );
  assert.deepEqual(allocations, []);

  async function authorize(cell: typeof first, path: string) {
    const opening = await entry(cell.cellId, owner, path);
    assert.equal(opening.statusCode, 302);
    const redirect = new URL(opening.headers.location!);
    assert.equal(redirect.origin, cell.origin);
    assert.match(redirect.pathname, /^\/__session\/[a-f0-9]{48}$/);
    const grant = await isolated(cell.cellId, redirect.pathname);
    assert.equal(grant.statusCode, 303);
    assert.equal(grant.headers.location, "/" + path);
    const cookie = grant.headers["set-cookie"]?.[0].split(";")[0];
    assert.ok(cookie?.startsWith(`__Host-slopgrid-output-${cell.cellId}=`));
    return cookie;
  }
  const firstCookie = await authorize(first, "__preview/attempt/index.html");
  const secondCookie = await authorize(second, "pages/hello.html");
  assert.deepEqual(allocations, [first.cellId, second.cellId]);
  assert.equal(
    (await isolated(second.cellId, "/index.html", firstCookie)).statusCode,
    404,
  );
  const cookies = `${firstCookie}; ${secondCookie}`;
  assert.equal(
    (await isolated(first.cellId, "/index.html", cookies)).statusCode,
    200,
  );
  assert.equal(
    (await isolated(second.cellId, "/pages/hello.html", cookies)).statusCode,
    200,
  );

  assert.equal(store.publish(first.gridId, "unlisted", undefined), undefined);
  const publicEntry = await entry(first.cellId, undefined, "pages/hello.html");
  assert.equal(publicEntry.statusCode, 302);
  assert.equal(publicEntry.headers.location, `${first.origin}/pages/hello.html`);
  assert.equal(
    (await isolated(first.cellId, "/pages/hello.html")).statusCode,
    200,
  );

  for (const invalid of [
    origin.origin,
    "https://other.demo.ts.net:34567",
    `http://${origin.hostname}:34567`,
    `${first.origin}/bad`,
  ]) {
    allocatedOverride = invalid;
    const failed = await entry(first.cellId);
    assert.equal(failed.statusCode, 503);
    assert.equal(failed.headers.location, undefined);
  }
});
