import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { McpServer, createMcpHandler, inputRequired, inputResponse } from "@modelcontextprotocol/server";
import { registerMcpTools, type McpToolDependencies } from "../server/mcp-tools.js";
import { gridOperationsFixture } from "./grid-operations-fixture.js";
import { currentDefinition } from "./current-grid-fixture.js";
import { pixelPng } from "./reference-image-fixture.js";

async function modernToolClient(t: TestContext, dependencies: McpToolDependencies) {
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: "elicitation-test", version: "1" });
    registerMcpTools(server, dependencies);
    return server;
  }, { legacy: "reject", responseMode: "json" });
  const client = new Client({ name: "elicitation-client", version: "1" }, {
    versionNegotiation: { mode: { pin: "2026-07-28" } },
    capabilities: { elicitation: { url: {} } },
  });
  t.after(async () => { await client.close(); await handler.close(); });
  await client.connect(new StreamableHTTPClientTransport(new URL("https://slopgrid.test/mcp"), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  }));
  return client;
}

test("MCP advertises full grid schemas, enforces publication confirmation, and replays paid creation", { timeout: 10000 }, async (t) => {
  const f = await gridOperationsFixture(t);
  await f.generation.drain();
  const server = new McpServer({ name: "operation-test", version: "1" });
  let providerRequests = 0;
  registerMcpTools(server, { operations: f.operations, context: f.context,
    ensureProvider: async () => { providerRequests++; return undefined; } });
  const client = new Client({ name: "operation-client", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(async () => { await client.close(); await server.close(); });
  const { tools } = await client.listTools();
  assert.equal(tools.find((tool) => tool.name === "slopgrid_publish_grid")!.annotations?.destructiveHint, true);
  const create = tools.find((tool) => tool.name === "slopgrid_create_grid");
  assert.equal(create?.annotations?.readOnlyHint, false);
  assert.partialDeepStrictEqual(create?.inputSchema, { required: ["definition", "creationRequestId"] });
  const definition = currentDefinition();
  // Missing case IDs are valid input. SDK-side default expansion must not change replay fingerprints.
  const rawDefinition = { ...definition, rows: [{}], columns: [{}] };
  const request = { definition: rawDefinition, creationRequestId: "sdk-creation-replay-001" };
  const created = await client.callTool({ name: "slopgrid_create_grid", arguments: request });
  const disconnected = f.context().session;
  delete disconnected.key;
  f.store.saveSession(disconnected);
  const replay = await client.callTool({ name: "slopgrid_create_grid", arguments: request });
  assert.equal(providerRequests, 0);
  assert.equal(f.provider.started.length, 0);
  assert.equal(f.store.all().length, 1);
  const id = f.store.all()[0].id;
  // A drained worker cannot start a newly saved grid, but replay can still read its full snapshot.
  assert.deepEqual(created.structuredContent, { created: true, grid: { id, startOutcome: "not_started" } });
  assert.partialDeepStrictEqual(replay.structuredContent, {
    created: false, grid: { id, status: "paused", startOutcome: "not_started" },
  });
  const refused = await client.callTool({ name: "slopgrid_publish_grid", arguments: { gridId: id, visibility: "public" } });
  assert.equal(refused.isError, true);
  assert.equal(f.store.get(id)!.published, false);
  const published = await client.callTool({ name: "slopgrid_publish_grid", arguments: {
    gridId: id, visibility: "public", confirmIrreversiblePublication: true } });
  assert.notEqual(published.isError, true);
  assert.equal(f.store.get(id)!.published, true);
  assert.equal(JSON.stringify([created, replay, published]).includes("fixture-provider-key"), false);
  const image = Buffer.alloc(1024 * 1024 + 1);
  pixelPng.copy(image);
  const attachment = await client.callTool({ name: "slopgrid_attach_image",
    arguments: { name: "large.png", data: image.toString("base64") } });
  assert.notEqual(attachment.isError, true);
  assert.partialDeepStrictEqual(attachment.structuredContent, { width: 1 });
});

test("declining a provider continuation prevents paid work even after browser connection", { timeout: 10000 }, async (t) => {
  const f = await gridOperationsFixture(t);
  const disconnected = f.context().session;
  delete disconnected.key;
  f.store.saveSession(disconnected);
  let requests = 0;
  const client = await modernToolClient(t, { operations: f.operations, context: f.context,
    ensureProvider: async (ctx) => {
      requests++;
      const response = inputResponse(ctx.mcpReq.inputResponses, "openrouter");
      if (response.kind === "elicit" && response.action !== "accept")
        return { content: [{ type: "text", text: "Connection cancelled" }], structuredContent: { cancelled: true } };
      return inputRequired({ inputRequests: { openrouter: inputRequired.elicitUrl({
        message: "Connect OpenRouter", url: "https://slopgrid.test/connect" }) } });
    } });
  const arguments_ = { definition: currentDefinition(), creationRequestId: "connected-cancel-001" };
  const initial = await client.callTool({ name: "slopgrid_create_grid", arguments: arguments_ }, { allowInputRequired: true });
  assert.equal(initial.resultType, "input_required");
  const connected = f.context().session;
  connected.key = "fixture-provider-key";
  f.store.saveSession(connected);
  const continuation = { name: "slopgrid_create_grid", arguments: arguments_,
    inputResponses: { openrouter: { action: "decline" } } };
  const declined = await client.callTool(continuation);
  assert.deepEqual(declined.structuredContent, { cancelled: true });
  assert.equal(requests, 2);
  assert.equal(f.store.all().length, 0);
  assert.equal(f.provider.started.length, 0);
});

test("provider URL elicitation returns without admitting paid work", { timeout: 10000 }, async (t) => {
  const f = await gridOperationsFixture(t);
  const disconnected = f.context().session;
  delete disconnected.key;
  f.store.saveSession(disconnected);
  const client = await modernToolClient(t, { operations: f.operations, context: f.context,
    ensureProvider: async () => inputRequired({ inputRequests: { openrouter: inputRequired.elicitUrl({
      message: "Connect OpenRouter", url: "https://slopgrid.test/connect" }) } }) });
  const result = await client.callTool({ name: "slopgrid_create_grid", arguments: {
    definition: currentDefinition(), creationRequestId: "elicitation-create-001" } }, { allowInputRequired: true });
  assert.equal(result.resultType, "input_required");
  assert.deepEqual(result.inputRequests, {
    openrouter: {
      method: "elicitation/create",
      params: { mode: "url", message: "Connect OpenRouter", url: "https://slopgrid.test/connect" },
    },
  });
  assert.equal(f.store.all().length, 0);
  assert.equal(f.provider.started.length, 0);
});
