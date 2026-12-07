import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { createFrontendRoutes } from "../server/frontend.js";
import { createFrontendPage } from "../server/frontend-page.js";
import { createSessionReader } from "../server/session.js";
import { Store } from "../server/store.js";
import { token } from "../server/ids.js";
import { favoriteAccounts, favoriteGrid } from "./favorites-storage-fixture.js";
import { storedSessionIds } from "./session-storage-fixture.js";

const canonicalOrigin = "https://canonical.slopgrid.test";

async function frontendPageFixture(t: TestContext) {
  const directory = await mkdtemp("/dev/shm/slopgrid-frontend-page-");
  const server = createServer();
  let store: Store | undefined;
  t.after(async () => {
    server.closeAllConnections();
    const { promise, resolve } = Promise.withResolvers<void>();
    server.close(() => resolve());
    await promise;
    store?.db.close();
    await rm(directory, { recursive: true, force: true });
  });
  await writeFile(
    join(directory, "index.html"),
    '<!doctype html><html><head><title>Slopgrid</title></head><body><div id="root"></div></body></html>',
  );
  const database = new Store(join(directory, "db.sqlite"), Buffer.alloc(32, 7));
  store = database;
  const session = createSessionReader(database, new URL("http://127.0.0.1"));
  const app = express();
  app.use(
    await createFrontendRoutes(directory, {
      origin: canonicalOrigin,
      page: createFrontendPage(database, session),
    }),
  );
  server.on("request", app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { store: database, origin: `http://127.0.0.1:${address.port}` };
}

function canonical(html: string) {
  return html.match(
    /<link\b(?=[^>]*\brel=["']canonical["'])(?=[^>]*\bhref=["']([^"']+)["'])[^>]*>/,
  )?.[1];
}

async function assertPage(
  response: Response,
  expected: { status: 200; path: string } | { status: 404 },
) {
  assert.equal(response.status, expected.status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type")!, /text\/html/);
  const html = await response.text();
  assert.match(html, /<div id="root"><\/div>/);
  if (expected.status === 200) {
    assert.equal(canonical(html), canonicalOrigin + expected.path);
    assert.doesNotMatch(
      html,
      /<meta\b(?=[^>]*\bname=["']robots["'])(?=[^>]*\bcontent=["'][^"']*noindex)/,
    );
  } else {
    assert.equal(canonical(html), undefined);
    assert.match(
      html,
      /<meta\b(?=[^>]*\bname=["']robots["'])(?=[^>]*\bcontent=["'][^"']*noindex)/,
    );
  }
}

test("home canonicals strip tracking and private pagination but retain valid public pages", async (t) => {
  const { origin, store } = await frontendPageFixture(t);
  const sessions = storedSessionIds(store.db);
  for (const [query, path] of [
    ["", "/"],
    ["?utm_source=search&gclid=tracking", "/"],
    ["?yourPage=5&favoritesPage=3", "/"],
    ["?utm_source=search&publicPage=2&yourPage=5&favoritesPage=3", "/?publicPage=2"],
    ["?publicPage=002", "/?publicPage=2"],
    ["?publicPage=1", "/"],
    ["?publicPage=0", "/"],
    ["?publicPage=-2", "/"],
    ["?publicPage=1.5", "/"],
    ["?publicPage=invalid", "/"],
    ["?publicPage=9007199254740992", "/"],
  ]) {
    const response = await fetch(origin + "/" + query);
    assert.equal(response.headers.get("set-cookie"), null);
    await assertPage(response, { status: 200, path });
  }
  assert.deepEqual(storedSessionIds(store.db), sessions);
});

test("static page canonicals retain their own path and ignore listing queries", async (t) => {
  const { origin } = await frontendPageFixture(t);
  for (const path of ["/create", "/settings", "/billing"])
    await assertPage(
      await fetch(origin + path + "?publicPage=3&utm_campaign=tracking"),
      { status: 200, path },
    );
});

test("published grid IDs canonicalize to their slug or retain an unslugged ID", async (t) => {
  const { origin, store } = await frontendPageFixture(t);
  const owner = token();
  const slug = `canonical-grid-${token()}`;
  const slugged = favoriteGrid(store, {
    owner,
    published: true,
    visibility: "public",
    slug,
  });
  const unslugged = favoriteGrid(store, {
    owner,
    published: true,
    visibility: "public",
  });
  const unlisted = favoriteGrid(store, {
    owner,
    published: true,
    visibility: "unlisted",
  });
  for (const path of [`/grid/${slugged.id}`, `/${slug}`])
    await assertPage(await fetch(origin + path + "?utm_source=search"), {
      status: 200,
      path: `/${slug}`,
    });
  for (const grid of [unslugged, unlisted])
    await assertPage(await fetch(`${origin}/grid/${grid.id}`), {
      status: 200,
      path: `/grid/${grid.id}`,
    });
});

test("unpublished IDs remain available only to the owner across successive viewers", async (t) => {
  const { origin, store } = await frontendPageFixture(t);
  const accounts = favoriteAccounts(store);
  const grid = favoriteGrid(store, {
    owner: accounts.sessions.alice,
    ownerUserId: accounts.alice.id,
  });
  const path = `/grid/${grid.id}`;
  for (const viewer of [
    accounts.sessions.alice,
    accounts.sessions.bob,
    accounts.sessions.secondAlice,
    undefined,
    accounts.sessions.alice,
  ])
    await assertPage(
      await fetch(origin + path, {
        headers: viewer ? { cookie: `slopgrid=${viewer}` } : {},
      }),
      viewer === accounts.sessions.alice || viewer === accounts.sessions.secondAlice
        ? { status: 200, path }
        : { status: 404 },
    );
  const anonymousGrid = favoriteGrid(store, { owner: accounts.lineage });
  await assertPage(
    await fetch(`${origin}/grid/${anonymousGrid.id}`, {
      headers: { cookie: `slopgrid=${accounts.sessions.anonymous}` },
    }),
    { status: 200, path: `/grid/${anonymousGrid.id}` },
  );
});

test("missing grid IDs and slugs return a non-indexable app shell", async (t) => {
  const { origin, store } = await frontendPageFixture(t);
  const sessions = storedSessionIds(store.db);
  for (const path of [`/grid/${token()}`, `/missing-grid-${token()}`]) {
    const response = await fetch(origin + path);
    assert.equal(response.headers.get("set-cookie"), null);
    await assertPage(response, { status: 404 });
  }
  assert.deepEqual(storedSessionIds(store.db), sessions);
});

test("HEAD retains page status and cache headers without sending the app shell", async (t) => {
  const { origin, store } = await frontendPageFixture(t);
  const accounts = favoriteAccounts(store);
  const grid = favoriteGrid(store, {
    owner: accounts.sessions.alice,
    ownerUserId: accounts.alice.id,
  });
  for (const [path, viewer, status] of [
    ["/?publicPage=2", undefined, 200],
    [`/grid/${grid.id}`, accounts.sessions.alice, 200],
    [`/grid/${grid.id}`, accounts.sessions.bob, 404],
    [`/grid/${token()}`, undefined, 404],
    [`/missing-grid-${token()}`, undefined, 404],
  ] as const) {
    const response = await fetch(origin + path, {
      method: "HEAD",
      headers: viewer ? { cookie: `slopgrid=${viewer}` } : {},
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-type")!, /text\/html/);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(await response.text(), "");
  }
});

test("a spoofed Host cannot change the configured canonical origin", async (t) => {
  const { origin } = await frontendPageFixture(t);
  await assertPage(
    await fetch(origin + "/?publicPage=2&utm_source=search", {
      headers: { host: "attacker.example" },
    }),
    { status: 200, path: "/?publicPage=2" },
  );
});
