import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { createFrontendRoutes } from "../server/frontend.js";
import { createFrontendPage } from "../server/frontend-page.js";
import type { ModelCatalog, ModelInfo } from "../server/model-catalog.js";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import { appFixture } from "./app-fixture.js";
import { createServer as createViteServer } from "vite";

test("page entries avoid stale caching while previous hashed chunks remain downloadable", async (t) => {
  const { app, origin, store, session } = await appFixture(t);
  const directory = await mkdtemp("/dev/shm/slopgrid-frontend-");
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, "assets"));
  await writeFile(
    join(directory, "index.html"),
    '<!doctype html><html><head><title>Current build</title></head><body><div id="root"></div></body></html>',
  );
  await writeFile(
    join(directory, "assets", "markdown-previous.js"),
    "export const previous = true;",
  );
  await writeFile(
    join(directory, "assets", "markdown-current.js"),
    "export const current = true;",
  );
  app.use(
    await createFrontendRoutes(directory, {
      origin: "https://canonical.example",
      page: createFrontendPage(store, session),
    }),
  );
  for (const path of ["/", "/create", "/settings", "/billing"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const html = await response.text();
    assert.match(html, /Current build/);
    assert.ok(
      html.includes(
        `<link rel="canonical" href="https://canonical.example${path}">`,
      ),
    );
    assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /name="robots"/);
  }
  for (const path of ["/index.html", "/grids"]) {
    for (const query of ["", "?publicPage=2&utm_source=a%26b&yourPage=3"]) {
      const response = await fetch(origin + path + query, {
        redirect: "manual",
      });
      assert.equal(response.status, 308);
      assert.equal(response.headers.get("location"), `/${query}`);
    }
  }
  for (const path of ["/my-cool-grid-1", `/grid/${"a".repeat(48)}`]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const html = await response.text();
    assert.match(html, /Current build/);
    assert.match(html, /<div id="root"><\/div>/);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.equal((html.match(/name="robots"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /rel="canonical"/);
  }
  for (const path of [
    "/nohyphen",
    "/Upper-case",
    "/nested/slug-name",
    "/slug_name-1",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  for (const name of ["previous", "current"]) {
    const response = await fetch(`${origin}/assets/markdown-${name}.js`);
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("cache-control"),
      "public, max-age=31536000, immutable",
    );
    assert.match(response.headers.get("content-type")!, /javascript/);
    assert.match(await response.text(), new RegExp(`export const ${name}`));
  }
  const missing = await fetch(`${origin}/assets/missing.js`);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
});

test("page HTML contains the complete model dump before rendering and updates from server snapshots", async (t) => {
  const { app, origin, store, session } = await appFixture(t);
  const directory = await mkdtemp("/dev/shm/slopgrid-bootstrap-");
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(
    join(directory, "index.html"),
    '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
  );
  const model: ModelInfo = {
    id: "image",
    name: '</script><script>window.bad = true</script> $& "quoted"',
    image: true,
    imageInput: false,
    text: false,
    reasoning: false,
    reasoningMandatory: false,
    imageEndpoints: [
      {
        provider_name: "Fixture",
        supported_parameters: {},
        pricing: [{ billable: "output_image", unit: "image", cost_usd: 0.4 }],
      },
    ],
  };
  let publish: (models: ModelInfo[]) => void = () => {};
  const catalog: ModelCatalog = {
    read: async () => [model],
    subscribe(listener) {
      publish = listener;
      listener([model]);
    },
    close() {},
  };
  app.use((_req, res, next) => {
    res.set("Content-Security-Policy", "default-src 'self'; script-src 'self'");
    next();
  });
  app.use(
    await createFrontendRoutes(directory, {
      origin: "https://user&name:pass'word@canonical.example",
      page: createFrontendPage(store, session),
      catalog,
    }),
  );
  for (const path of ["/", "/settings"]) {
    const response = await fetch(origin + path);
    const html = await response.text();
    assert.ok(
      html.includes(
        `<link rel="canonical" href="https://user&amp;name:pass&#39;word@canonical.example${path}">`,
      ),
    );
    assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1);
    assert.equal((html.match(/<script/g) ?? []).length, 1);
    const script = html.match(
      /<script id="slopgrid-models">([\s\S]*?)<\/script>/,
    )![1];
    const context = {
      window: {} as { __SLOPGRID_MODELS__: ModelInfo[]; bad?: boolean },
    };
    runInNewContext(script, context);
    assert.equal(
      JSON.stringify(context.window.__SLOPGRID_MODELS__),
      JSON.stringify([model]),
    );
    assert.equal(context.window.bad, undefined);
    const hash = createHash("sha256").update(script).digest("base64");
    assert.ok(
      response.headers
        .get("content-security-policy")!
        .includes(`'sha256-${hash}'`),
    );
  }
  publish([{ ...model, name: "Updated catalog" }]);
  assert.match(await (await fetch(origin)).text(), /Updated catalog/);
});

test("development serves live HTML and redirects aliases before Vite can serve index.html", async (t) => {
  const { store, session } = await appFixture(t);
  const directory = await mkdtemp("/dev/shm/slopgrid-vite-");
  t.after(() => rm(directory, { recursive: true, force: true }));
  const template = (title: string) =>
    `<!doctype html><html><head><title>${title}</title></head><body><div id="root"></div></body></html>`;
  await writeFile(join(directory, "index.html"), template("First version"));
  const app = express();
  const server = createServer(app);
  const vite = await createViteServer({
    root: directory,
    configFile: false,
    server: { middlewareMode: true, hmr: { server } },
    appType: "custom",
  });
  try {
    app.use((_req, res, next) => {
      res.set(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'unsafe-inline'",
      );
      next();
    });
    app.use(
      await createFrontendRoutes(directory, {
        origin: "https://canonical.example",
        page: createFrontendPage(store, session),
        vite,
      }),
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;
    for (const path of ["/index.html", "/grids"]) {
      const response = await fetch(`${origin}${path}?publicPage=2&x=a%26b`, {
        redirect: "manual",
      });
      assert.equal(response.status, 308);
      assert.equal(response.headers.get("location"), "/?publicPage=2&x=a%26b");
    }
    for (const path of ["/", "/create", "/settings", `/grid/${"a".repeat(48)}`]) {
      const response = await fetch(origin + path);
      const missing = path.startsWith("/grid/");
      assert.equal(response.status, missing ? 404 : 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(
        response.headers.get("content-security-policy"),
        "default-src 'self'; script-src 'self' 'unsafe-inline'",
      );
      const html = await response.text();
      assert.match(html, /First version/);
      assert.match(html, /src="\/@vite\/client"/);
      assert.match(html, /window\.__SLOPGRID_MODELS__ = \[\]/);
      if (missing) {
        assert.match(html, /<meta name="robots" content="noindex">/);
        assert.doesNotMatch(html, /rel="canonical"/);
      } else {
        assert.ok(
          html.includes(
            `<link rel="canonical" href="https://canonical.example${path}">`,
          ),
        );
        assert.doesNotMatch(html, /name="robots"/);
      }
    }
    const client = await fetch(`${origin}/@vite/client`);
    assert.equal(client.status, 200);
    assert.match(client.headers.get("content-type")!, /javascript/);
    await client.arrayBuffer();
    await writeFile(join(directory, "index.html"), template("Second version"));
    const refreshed = await (await fetch(origin + "/create")).text();
    assert.match(refreshed, /Second version/);
    assert.doesNotMatch(refreshed, /First version/);
  } finally {
    await vite.close();
    server.closeAllConnections();
    const closed = once(server, "close");
    server.close();
    await closed;
  }
});

