import { test } from "node:test";
import { get } from "node:http";
import assert from "node:assert/strict";
import { initializeDatabase } from "../server/database.js";
import { setDatabaseVersion } from "./database-migration-fixture.js";
import { token } from "../server/ids.js";
import {
  mcpFixture, beginMcpTestAuthorization, approveMcpTestAuthorization,
  exchangeMcpTestCode, callMcpTestTool, mcpSdkTestClient, registerMcpTestClient,
} from "./mcp-fixture.js";
import {
  serializedMcpPersistence, expireMcpAuthorization, expireMcpAccessTokens,
  removeMcpSchemaForMigration,
} from "./mcp-storage-fixture.js";

// Cover the actual OAuth HTTP boundary, SQLite, browser session, and SDK client.
// Only the external OpenRouter service is controlled by the fixture.
test("MCP consent grants survive restart without inheriting browser keys, and refresh replay revokes their family", async (t) => {
  const fixture = await mcpFixture(t);
  const browser = await fixture.browser();
  const browserId = browser.cookie.split("=")[1];
  const original = fixture.store.session(browserId)!;
  original.key = "fixture-private-browser-key";
  fixture.store.saveSession(original);
  const pending = await beginMcpTestAuthorization(fixture.origin, browser);
  const consent = await browser.request(pending.consentPath);
  assert.equal(consent.headers.get("cache-control"), "no-store");
  const html = await consent.text();
  assert.match(html, /paid generation/);
  assert.match(html, /Publish grids/);
  assert.ok(!html.includes(original.key));
  const { tokens } = await approveMcpTestAuthorization(fixture.origin, browser, pending);
  const [grant] = fixture.storage.grants(original);
  const target = fixture.store.session(grant.sessionId)!;
  assert.equal(target.key, undefined);
  assert.equal(target.anonymousId, browserId);
  assert.equal(target.mcpGrantId, grant.id);
  const client = await mcpSdkTestClient(t, fixture.origin, tokens.access_token);
  assert.equal(client.getProtocolEra(), "modern");
  assert.partialDeepStrictEqual(
    (await client.callTool({ name: "slopgrid_connection_status", arguments: {} })).structuredContent,
    { connected: false },
  );
  await client.close();
  await fixture.restart();
  assert.equal(fixture.store.session(browserId)?.key, original.key);
  const afterRestart = await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_connection_status");
  assert.equal(afterRestart.body.result.structuredContent.connected, false);
  const persisted = serializedMcpPersistence(fixture.store.db);
  for (const secret of [tokens.access_token, tokens.refresh_token, original.key]) assert.ok(!persisted.includes(secret));
  const refresh = (raw: string) => fetch(`${fixture.origin}/token`, {
    method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", client_id: pending.clientId, refresh_token: raw, resource: `${fixture.origin}/mcp` }),
  });
  const rotated = await refresh(tokens.refresh_token);
  assert.equal(rotated.status, 200);
  const next = await rotated.json();
  assert.notEqual(next.refresh_token, tokens.refresh_token);
  assert.equal((await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_connection_status")).response.status, 401);
  assert.equal((await callMcpTestTool(fixture.origin, next.access_token, "slopgrid_connection_status")).response.status, 200);
  assert.equal((await refresh(tokens.refresh_token)).status, 400);
  assert.equal((await callMcpTestTool(fixture.origin, next.access_token, "slopgrid_connection_status")).response.status, 401);
  assert.equal(fixture.store.session(grant.sessionId), undefined);
  assert.equal(fixture.store.session(browserId)?.key, original.key);
});

test("authorization rejects foreign browser approvals, CSRF, rejected and expired consent, and invalid PKCE exchanges", async (t) => {
  const fixture = await mcpFixture(t);
  const browser = await fixture.browser();
  const other = await fixture.browser();
  const pending = await beginMcpTestAuthorization(fixture.origin, browser);
  const form = { csrf: pending.csrf, decision: "approve" };
  assert.equal((await other.request(pending.consentPath, { method: "POST", body: new URLSearchParams(form) })).status, 400);
  assert.equal((await browser.request(pending.consentPath, { method: "POST", body: new URLSearchParams({ ...form, csrf: "forged" }) })).status, 400);
  const crossOrigin = await fetch(new URL(pending.consentPath, fixture.origin), {
    method: "POST", headers: { cookie: browser.cookie, origin: "https://foreign.example" }, body: new URLSearchParams(form),
  });
  assert.equal(crossOrigin.status, 400);
  const approved = await browser.request(pending.consentPath, { method: "POST", body: new URLSearchParams(form) });
  const callback = new URL(approved.headers.get("location")!);
  assert.equal(callback.searchParams.get("iss"), `${fixture.origin}/`);
  const code = callback.searchParams.get("code")!;
  assert.equal((await exchangeMcpTestCode(fixture.origin, pending, code, { code_verifier: token() })).status, 400);
  assert.equal((await exchangeMcpTestCode(fixture.origin, pending, code, { redirect_uri: "http://127.0.0.1:47631/other" })).status, 400);
  assert.equal((await exchangeMcpTestCode(fixture.origin, pending, code, { resource: "https://foreign.example/mcp" })).status, 400);
  const otherClient = await registerMcpTestClient(fixture.origin);
  assert.equal((await exchangeMcpTestCode(fixture.origin, pending, code, { client_id: otherClient })).status, 400);
  const exchanged = await exchangeMcpTestCode(fixture.origin, pending, code);
  assert.equal(exchanged.status, 200);
  const tokens = await exchanged.json();
  assert.equal((await browser.request(pending.consentPath, { method: "POST", body: new URLSearchParams(form) })).status, 400);
  assert.equal((await exchangeMcpTestCode(fixture.origin, pending, code)).status, 400);
  assert.equal((await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_connection_status")).response.status, 401);
  const rejected = await beginMcpTestAuthorization(fixture.origin, browser);
  const denied = await browser.request(rejected.consentPath, { method: "POST", body: new URLSearchParams({ csrf: rejected.csrf, decision: "reject" }) });
  assert.equal(new URL(denied.headers.get("location")!).searchParams.get("error"), "access_denied");
  assert.equal((await browser.request(rejected.consentPath)).status, 400);
  const expired = await beginMcpTestAuthorization(fixture.origin, browser);
  expireMcpAuthorization(fixture.store.db, expired.consentPath.split("/").pop()!);
  assert.equal((await browser.request(expired.consentPath, { method: "POST", body: new URLSearchParams({ csrf: expired.csrf, decision: "approve" }) })).status, 400);
});

test("simultaneous authorization-code redemption leaves one issuance and revokes it on replay", async (t) => {
  const fixture = await mcpFixture(t);
  const browser = await fixture.browser();
  const pending = await beginMcpTestAuthorization(fixture.origin, browser);
  const approved = await browser.request(pending.consentPath, { method: "POST", body: new URLSearchParams({ csrf: pending.csrf, decision: "approve" }) });
  const code = new URL(approved.headers.get("location")!).searchParams.get("code")!;
  const responses = await Promise.all([
    exchangeMcpTestCode(fixture.origin, pending, code),
    exchangeMcpTestCode(fixture.origin, pending, code),
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 400]);
  const issued = await responses.find((response) => response.status === 200)!.json();
  assert.equal((await callMcpTestTool(fixture.origin, issued.access_token, "slopgrid_connection_status")).response.status, 401);
});

test("registered redirects stay HTTPS or loopback and unregistered redirects never receive authorization responses", async (t) => {
  const fixture = await mcpFixture(t);
  for (const redirect of ["http://foreign.example/callback", "https://user:password@client.example/callback", "https://client.example/callback#fragment"]) {
    const response = await fetch(`${fixture.origin}/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: [redirect], token_endpoint_auth_method: "none" }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_client_metadata");
  }
  const browser = await fixture.browser();
  const clientId = await registerMcpTestClient(fixture.origin);
  const response = await browser.request(`/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: "https://foreign.example/callback", response_type: "code", code_challenge: "x".repeat(43), code_challenge_method: "S256" })}`);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("location"), null);
});

test("MCP bearer gates reject cookies, expiry, insufficient scope, foreign origins and hosts", async (t) => {
  const fixture = await mcpFixture(t);
  const browser = await fixture.browser();
  const unauthenticated = await browser.request("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(unauthenticated.status, 401);
  assert.match(unauthenticated.headers.get("www-authenticate")!, /oauth-protected-resource\/mcp/);
  const pending = await beginMcpTestAuthorization(fixture.origin, browser, { scopes: ["slopgrid:read"] });
  const { tokens } = await approveMcpTestAuthorization(fixture.origin, browser, pending);
  assert.equal((await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_disconnect_openrouter")).response.status, 403);
  const foreign = await fetch(`${fixture.origin}/mcp`, { method: "POST", headers: { origin: "https://foreign.example", authorization: `Bearer ${tokens.access_token}` } });
  assert.equal(foreign.status, 403);
  const unknownHost = Promise.withResolvers<number | undefined>();
  get(`${fixture.origin}/mcp/connections`, {
    headers: { host: "foreign.example", cookie: browser.cookie },
  }, (response) => {
    response.resume();
    unknownHost.resolve(response.statusCode);
  }).on("error", unknownHost.reject);
  assert.equal(await unknownHost.promise, 421);
  const metadata = await fetch(`${fixture.origin}/.well-known/OAuth-Authorization-Server/`);
  assert.equal(metadata.status, 200);
  assert.equal(metadata.headers.get("cache-control"), "no-store");
  expireMcpAccessTokens(fixture.store.db);
  assert.equal((await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_connection_status")).response.status, 401);
});

test("the rotated anonymous browser can revoke a grant, but unrelated browsers cannot", async (t) => {
  const fixture = await mcpFixture(t);
  const browser = await fixture.browser();
  const originalCookie = browser.cookie;
  assert.equal((await browser.request("/api/auth/logout", { method: "POST" })).status, 200);
  const pending = await beginMcpTestAuthorization(fixture.origin, browser);
  const { tokens } = await approveMcpTestAuthorization(fixture.origin, browser, pending);
  const approvedCookie = browser.cookie;
  assert.equal((await browser.request("/api/auth/logout", { method: "POST" })).status, 200);
  assert.notEqual(browser.cookie, approvedCookie);
  assert.notEqual(browser.cookie, originalCookie);

  const management = await (await browser.request("/mcp/connections")).text();
  const action = management.match(/action="([^"]+\/revoke)"/)?.[1];
  const csrf = management.match(/name="csrf" value="([a-f0-9]+)"/)?.[1];
  assert.ok(action && csrf);
  const revoke = () => ({ method: "POST", body: new URLSearchParams({ csrf }) });
  const other = await fixture.browser();
  assert.equal((await other.request(action, revoke())).status, 400);
  assert.equal((await fetch(`${fixture.origin}${action}`, {
    ...revoke(), headers: { cookie: approvedCookie, origin: fixture.origin },
  })).status, 400);
  assert.equal((await browser.request(action, revoke())).status, 303);
  assert.equal((await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_connection_status")).response.status, 401);
});

test("v20 migration preserves encrypted browser sessions and initializes usable independent grants", async (t) => {
  const fixture = await mcpFixture(t);
  const browser = await fixture.browser();
  const browserId = browser.cookie.split("=")[1];
  const original = fixture.store.session(browserId)!;
  original.key = "fixture-preserved-v20-browser-key";
  fixture.store.saveSession(original);
  removeMcpSchemaForMigration(fixture.store.db);
  setDatabaseVersion(fixture.store.db, 20);
  initializeDatabase(fixture.store.db);
  assert.deepEqual(fixture.store.session(browserId), original);
  const pending = await beginMcpTestAuthorization(fixture.origin, browser);
  const { tokens } = await approveMcpTestAuthorization(fixture.origin, browser, pending);
  assert.equal((await callMcpTestTool(fixture.origin, tokens.access_token, "slopgrid_connection_status")).body.result.structuredContent.connected, false);
});
