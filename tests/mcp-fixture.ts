import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { once } from "node:events";
import { setImmediate as immediate } from "node:timers/promises";
import { createServer } from "node:http";
import express from "express";
import { Client, StreamableHTTPClientTransport, type ElicitRequest, type ElicitResult } from "@modelcontextprotocol/client";
import {
  CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import { createApp } from "../server/app.js";
import { Store } from "../server/store.js";
import { Provider } from "../server/provider.js";
import { createGenerationService } from "../server/generation-service.js";
import { createMcpStorage, mcpScopes, type McpStorage } from "../server/mcp-storage.js";
import { codeChallenge, startOAuth } from "../server/oauth.js";
import { token } from "../server/ids.js";

export interface McpTestBrowser {
  cookie: string;
  request(path: string, options?: RequestInit): Promise<Response>;
}
export interface McpTestAuthorization {
  clientId: string;
  verifier: string;
  redirectUri: string;
  consentPath: string;
  csrf: string;
}
export interface McpTestTokens {
  access_token: string;
  refresh_token: string;
  scope: string;
  expires_in: number;
}
export interface McpFixture {
  origin: string;
  readonly store: Store;
  readonly storage: McpStorage;
  browser(): Promise<McpTestBrowser>;
  restart(): Promise<void>;
  holdNextExchange(): { entered: Promise<void>; release(key: string): void };
}

export async function mcpFixture(t: TestContext): Promise<McpFixture> {
  const directory = await mkdtemp("/dev/shm/slopgrid-mcp-");
  const secret = Buffer.alloc(32, 61);
  const database = join(directory, "db.sqlite");
  const codes = new Map<string, string>();
  let held: { entered: () => void; key: Promise<string> } | undefined;
  const upstream = express();
  upstream.use(express.json());
  upstream.get("/auth", (req, res) => {
    const code = token();
    codes.set(code, String(req.query.code_challenge));
    const callback = new URL(String(req.query.callback_url));
    callback.searchParams.set("state", String(req.query.state));
    callback.searchParams.set("code", code);
    res.redirect(callback.href);
  });
  upstream.post("/api/v1/auth/keys", async (req, res) => {
    const { code, code_verifier: verifier } = req.body;
    if (typeof code !== "string" || typeof verifier !== "string" || codes.get(code) !== await codeChallenge(verifier))
      return res.sendStatus(400);
    codes.delete(code);
    const waiting = held;
    held = undefined;
    waiting?.entered();
    res.json({ key: waiting ? await waiting.key : `fixture-oauth-key-${code}` });
  });
  upstream.get("/api/v1/key", (req, res) => {
    if (!req.get("authorization")?.startsWith("Bearer fixture-manual-")) return res.sendStatus(401);
    res.json({ data: { limit_remaining: 20 } });
  });
  upstream.get("/api/v1/credits", (_req, res) => res.json({ data: { total_credits: 20, total_usage: 0 } }));
  upstream.get(["/api/v1/models", "/api/v1/images/models"], (_req, res) => res.json({ data: [] }));
  const upstreamServer = createServer(upstream);
  upstreamServer.listen(0, "127.0.0.1");
  await once(upstreamServer, "listening");
  const upstreamAddress = upstreamServer.address();
  assert.ok(upstreamAddress && typeof upstreamAddress !== "string");
  const upstreamOrigin = `http://127.0.0.1:${upstreamAddress.port}`;
  const provider = new Provider(`${upstreamOrigin}/api/v1`);
  const engineStore = new Store(database, secret);
  const engine = createGenerationService(engineStore, provider);
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const port = address.port;
  const origin = `http://127.0.0.1:${port}`;
  const config = {
    github: { clientId: "mcp-fixture-client", clientSecret: "mcp-fixture-client-secret" },
    origin, database, secret, outputDomain: `-output.localhost:${port}`,
    provider, authURL: `${upstreamOrigin}/auth`, generation: engine.api,
  };
  let application = createApp(config);
  server.on("request", application.app);
  t.after(async () => {
    await application.mcp.close();
    application.modelCatalog.close();
    server.closeAllConnections();
    const serverClosed = once(server, "close");
    server.close();
    await serverClosed;
    for (const grid of engineStore.all()) engine.jobs.pause(grid);
    await immediate();
    engine.executor.previews.clearAll();
    upstreamServer.closeAllConnections();
    const upstreamClosed = once(upstreamServer, "close");
    upstreamServer.close();
    await upstreamClosed;
    application.store.db.close();
    engineStore.db.close();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    origin,
    get store() { return application.store; },
    get storage() { return createMcpStorage(application.store, secret); },
    async browser() {
      const response = await fetch(`${origin}/api/session`);
      let cookie = response.headers.get("set-cookie")!.split(";")[0];
      return {
        get cookie() { return cookie; },
        async request(path, options = {}) {
          const headers = new Headers(options.headers);
          headers.set("cookie", cookie);
          if (options.method && options.method !== "GET") headers.set("origin", origin);
          const response = await fetch(new URL(path, origin), { redirect: "manual", ...options, headers });
          cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
          return response;
        },
      };
    },
    async restart() {
      server.removeListener("request", application.app);
      await application.mcp.close();
      application.modelCatalog.close();
      application.store.db.close();
      application = createApp(config);
      server.on("request", application.app);
    },
    holdNextExchange() {
      const entered = Promise.withResolvers<void>();
      const key = Promise.withResolvers<string>();
      held = { entered: entered.resolve, key: key.promise };
      t.after(() => key.resolve("fixture-released-on-cleanup"));
      return { entered: entered.promise, release: key.resolve };
    },
  };
}

export async function registerMcpTestClient(origin: string, redirectUri = "http://127.0.0.1:47631/callback") {
  const response = await fetch(`${origin}/register`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Fixture MCP client", redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
    }),
  });
  assert.equal(response.status, 201);
  return (await response.json()).client_id as string;
}

export async function beginMcpTestAuthorization(origin: string, browser: McpTestBrowser, options: { clientId?: string; scopes?: string[]; redirectUri?: string } = {}): Promise<McpTestAuthorization> {
  const redirectUri = options.redirectUri ?? "http://127.0.0.1:47631/callback";
  const clientId = options.clientId ?? await registerMcpTestClient(origin, redirectUri);
  const oauth = startOAuth("mcp", "/settings");
  const query = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code",
    code_challenge: await codeChallenge(oauth.verifier), code_challenge_method: "S256",
    state: "fixture-state", scope: (options.scopes ?? mcpScopes).join(" "), resource: `${origin}/mcp`,
  });
  const started = await browser.request(`/authorize?${query}`);
  assert.equal(started.status, 302);
  const consentPath = started.headers.get("location")!;
  const consent = await browser.request(consentPath);
  assert.equal(consent.status, 200);
  const csrf = mcpFormCsrf(await consent.text());
  return { clientId, verifier: oauth.verifier, redirectUri, consentPath, csrf };
}

export function mcpFormCsrf(html: string) {
  const value = html.match(/name="csrf" value="([a-f0-9]+)"/)?.[1];
  assert.ok(value, "the real browser page provides a CSRF form field");
  return value;
}

export async function approveMcpTestAuthorization(origin: string, browser: McpTestBrowser, pending: McpTestAuthorization) {
  const approved = await browser.request(pending.consentPath, {
    method: "POST", body: new URLSearchParams({ csrf: pending.csrf, decision: "approve" }),
  });
  assert.equal(approved.status, 303);
  const callback = new URL(approved.headers.get("location")!);
  assert.equal(callback.searchParams.get("state"), "fixture-state");
  const code = callback.searchParams.get("code")!;
  const tokens = await exchangeMcpTestCode(origin, pending, code);
  assert.equal(tokens.status, 200);
  return { tokens: await tokens.json() as McpTestTokens, code };
}

export function exchangeMcpTestCode(origin: string, pending: McpTestAuthorization, code: string, overrides: Record<string, string> = {}) {
  return fetch(`${origin}/token`, {
    method: "POST", body: new URLSearchParams({
      grant_type: "authorization_code", client_id: pending.clientId,
      code, code_verifier: pending.verifier, redirect_uri: pending.redirectUri,
      resource: `${origin}/mcp`, ...overrides,
    }),
  });
}

export async function callMcpTestTool(origin: string, accessToken: string, name: string, options: { inputResponses?: Record<string, unknown>; capabilities?: Record<string, unknown>; args?: Record<string, unknown> } = {}) {
  const response = await fetch(`${origin}/mcp`, {
    method: "POST", headers: {
      authorization: `Bearer ${accessToken}`, "content-type": "application/json", accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": name,
    }, body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "tools/call", params: {
        name, arguments: options.args ?? {}, inputResponses: options.inputResponses,
        _meta: {
          [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
          [CLIENT_INFO_META_KEY]: { name: "mcp-fixture", version: "1.0.0" },
          [CLIENT_CAPABILITIES_META_KEY]: options.capabilities ?? { elicitation: { url: {} } },
        },
      },
    }),
  });
  return { response, body: await response.json() };
}

export async function mcpSdkTestClient(t: TestContext, origin: string, accessToken: string, handler?: (request: ElicitRequest) => Promise<ElicitResult>) {
  const client = new Client({ name: "mcp-http-fixture", version: "1.0.0" }, {
    versionNegotiation: { mode: { pin: "2026-07-28" } }, capabilities: { elicitation: { url: {} } },
  });
  if (handler) client.setRequestHandler("elicitation/create", handler);
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${accessToken}` } },
  }));
  return client;
}
