import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { request } from "node:https";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { createDemoOutputRouter } from "../lib/demo-output-router.mjs";

const hostname = "demo.example.test";
const addresses = ["127.0.0.1", "::1"];
const outputSuffix = "-output.internal.test";
const firstCell = "a".repeat(48);
const secondCell = "b".repeat(48);
const firstCookie = `__Host-slopgrid-output-${firstCell}`;
const secondCookie = `__Host-slopgrid-output-${secondCell}`;
const openssl = promisify(execFile);

async function fixture(t, handle) {
  const root = await mkdtemp("/dev/shm/slopgrid-output-router-");
  const backend = createServer(handle);
  const routers = [];
  t.after(async () => {
    try {
      await Promise.all(routers.map((router) => router.close()));
      if (backend.listening) await new Promise((resolve) => backend.close(resolve));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  const keyPath = join(root, "test.key");
  const certPath = join(root, "test.crt");
  await openssl("openssl", [
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-days", "1",
    "-subj", `/CN=${hostname}`, "-addext", `subjectAltName=DNS:${hostname}`,
    "-keyout", keyPath, "-out", certPath,
  ]);
  const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
  backend.listen(0, "127.0.0.1");
  await once(backend, "listening");
  const backendPort = backend.address().port;
  const directory = join(root, "ports");
  return {
    cert,
    directory,
    router() {
      const router = createDemoOutputRouter({ hostname, addresses, directory, backendPort, outputSuffix, cert, key });
      routers.push(router);
      return router;
    },
  };
}

function call(origin, address, ca, { method = "GET", path = "/", headers = {} } = {}) {
  const target = new URL(origin);
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: address, port: target.port, servername: target.hostname,
      ca, agent: false, method, path, headers: { host: target.host, ...headers },
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("error", reject);
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("proxies generated pages and assets on separate HTTPS origins over both addresses", async (t) => {
  const seen = [];
  const redirect = `https://${hostname}:8443/outputs/${firstCell}/website?path=index.html`;
  const outputCookie = `${firstCookie}=new; Secure; HttpOnly; Partitioned; Path=/`;
  const { cert, router } = await fixture(t, (req, res) => {
    seen.push({ method: req.method, path: req.url, headers: req.headers });
    if (req.url === "/index.html?lang=en") {
      res.writeHead(303, {
        location: redirect,
        "cache-control": "no-store",
        "set-cookie": [
          `${secondCookie}=other; Secure; Path=/`,
          `${firstCookie}-extra=other; Secure; Path=/`,
          outputCookie,
          "__Host-demo-app=other; Secure; Path=/",
        ],
        connection: "x-backend-hop",
        "x-backend-hop": "discarded",
      }).end();
      return;
    }
    res.writeHead(200, { "content-type": "text/css", "cache-control": "no-store" }).end("body { color: red; }");
  });
  const output = router();
  await assert.rejects(output.origin(firstCell.toUpperCase()), /Invalid output identifier/);
  await assert.rejects(output.origin(firstCell + "\n"), /Invalid output identifier/);
  const [first, duplicate, second] = await Promise.all([
    output.origin(firstCell), output.origin(firstCell), output.origin(secondCell),
  ]);
  assert.equal(first, duplicate);
  assert.notEqual(first, second);
  for (const origin of [first, second]) {
    const url = new URL(origin);
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, hostname);
  }

  const page = await call(first, addresses[0], cert, {
    path: "/index.html?lang=en",
    headers: {
      cookie: `__Host-demo-app=secret; ${secondCookie}=other; ${firstCookie}-extra=other; ${firstCookie}=viewer`,
      authorization: "Bearer not-forwarded",
      forwarded: "for=192.0.2.10",
      "x-forwarded-for": "192.0.2.10, 192.0.2.11",
      "x-forwarded-host": "not-forwarded.invalid",
      "x-forwarded-proto": "http",
      "sec-fetch-dest": "document",
      connection: "x-client-hop",
      "x-client-hop": "not forwarded",
    },
  });
  assert.equal(page.status, 303);
  assert.equal(page.headers.location, redirect);
  assert.equal(page.headers["cache-control"], "no-store");
  assert.equal(page.headers["origin-agent-cluster"], "?1");
  assert.equal(page.headers["permissions-policy"], "document-domain=()");
  assert.equal(page.headers["x-backend-hop"], undefined);
  assert.deepEqual(page.headers["set-cookie"], [outputCookie]);
  assert.equal(seen[0].path, "/index.html?lang=en");
  assert.equal(seen[0].headers.host, firstCell + outputSuffix);
  assert.equal(seen[0].headers.cookie, `${firstCookie}=viewer`);
  assert.equal(seen[0].headers["x-forwarded-for"], addresses[0]);
  assert.equal(seen[0].headers["x-forwarded-proto"], "https");
  assert.equal(seen[0].headers["sec-fetch-dest"], "document");
  for (const name of ["authorization", "forwarded", "x-forwarded-host", "x-client-hop"]) {
    assert.equal(seen[0].headers[name], undefined, name);
  }

  const asset = await call(second, addresses[1], cert, {
    path: "/assets/style.css",
    headers: { cookie: `${firstCookie}=viewer; ${secondCookie}=its-viewer` },
  });
  assert.equal(asset.status, 200);
  assert.equal(asset.headers["content-type"], "text/css");
  assert.equal(asset.body, "body { color: red; }");
  assert.equal(seen[1].path, "/assets/style.css");
  assert.equal(seen[1].headers.host, secondCell + outputSuffix);
  assert.equal(seen[1].headers.cookie, `${secondCookie}=its-viewer`);
  assert.equal(seen[1].headers["x-forwarded-for"], addresses[1]);

  const head = await call(first, addresses[1], cert, { method: "HEAD", path: "/assets/style.css" });
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
  assert.equal(seen[2].method, "HEAD");
  assert.equal(seen[2].headers.host, firstCell + outputSuffix);
  assert.equal(seen[2].headers.cookie, undefined);

  const wrongHost = await call(first, addresses[0], cert, { headers: { host: new URL(second).host } });
  const post = await call(first, addresses[0], cert, { method: "POST" });
  const worker = await call(first, addresses[0], cert, { path: "/sw.js", headers: { "service-worker": "script" } });
  assert.equal(wrongHost.status, 421);
  assert.equal(post.status, 405);
  assert.equal(worker.status, 403);
  assert.equal(seen.length, 3, "rejected requests must not reach the loopback server");
});

test("closing stops both listeners without freeing their persistent reservation", async (t) => {
  const { cert, directory, router } = await fixture(t, (_req, res) => res.end());
  const output = router();
  const origin = await output.origin(firstCell);
  const { port } = new URL(origin);
  assert.deepEqual(await readdir(directory), [port]);
  await Promise.all([output.close(), output.close()]);
  for (const address of addresses) {
    await assert.rejects(call(origin, address, cert), { code: "ECONNREFUSED" });
  }
  await assert.rejects(output.origin(firstCell), /router is closed/);
  assert.deepEqual(await readdir(directory), [port]);

  const nextOrigin = await router().origin(secondCell);
  assert.notEqual(nextOrigin, origin);
  assert.deepEqual((await readdir(directory)).sort(), [port, new URL(nextOrigin).port].sort());
});
