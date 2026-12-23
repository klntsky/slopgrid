import { createHash, randomBytes } from "node:crypto";
import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/client";
import { expect, test } from "./fixtures";

const protocolVersion = "2026-07-28";

test("authorize an MCP client and complete its OpenRouter URL elicitation", async ({
  mockServer, page, request,
}) => {
  const resource = `${mockServer}/mcp`;
  const redirect = `${mockServer}/fixture/calls`;
  const registered = await request.post("/register", { data: {
    client_name: "Browser journey client",
    redirect_uris: [redirect],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  } });
  expect(registered.status()).toBe(201);
  const { client_id: clientId } = await registered.json();
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(24).toString("hex");
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
    scope: "slopgrid:read slopgrid:connect",
    resource,
  });
  await page.goto(`/authorize?${query}`);
  await expect(page.getByRole("heading", { name: "Authorize MCP client" })).toBeVisible();
  await expect(page.getByText("Browser journey client")).toBeVisible();
  await expect(page.getByText("Your browser's existing credential is not shared.", { exact: false })).toBeVisible();
  const approval = page.waitForResponse((response) =>
    response.request().method() === "POST" &&
    new URL(response.url()).pathname.startsWith("/mcp/consent/"),
  );
  await page.getByRole("button", { name: "Authorize client" }).click();
  const approvalResponse = await approval;
  expect(approvalResponse.status()).toBe(303);
  await page.waitForURL((url) => url.origin + url.pathname === redirect);
  const callback = new URL(page.url());
  expect(callback.searchParams.get("state")).toBe(state);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();
  const exchanged = await request.post("/token", { form: {
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: redirect,
    code: code!,
    code_verifier: verifier,
    resource,
  } });
  await expect(exchanged).toBeOK();
  const { access_token: accessToken } = await exchanged.json();

  async function tool(name: string, inputResponses?: Record<string, { action: "accept" }>) {
    return request.post("/mcp", {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": protocolVersion,
        "mcp-method": "tools/call",
        "mcp-name": name,
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: {
        name, arguments: {}, inputResponses,
        _meta: {
          [PROTOCOL_VERSION_META_KEY]: protocolVersion,
          [CLIENT_INFO_META_KEY]: { name: "browser-journey", version: "1" },
          [CLIENT_CAPABILITIES_META_KEY]: { elicitation: { url: {} } },
        },
      } },
    });
  }
  const start = await tool("slopgrid_connect_openrouter");
  await expect(start).toBeOK();
  const { result } = await start.json();
  expect(result.resultType).toBe("input_required");
  const openRouter = result.inputRequests.openrouter;
  expect(openRouter).toMatchObject({ method: "elicitation/create", params: { mode: "url" } });
  expect(new URL(openRouter.params.url).origin).toBe(mockServer);
  await page.goto(openRouter.params.url);
  await expect(page.getByRole("heading", { name: "Connect OpenRouter for MCP" })).toBeVisible();
  await page.getByRole("button", { name: "Authorize with OpenRouter" }).click();
  await expect(page.getByRole("heading", { name: "OpenRouter connected" })).toBeVisible();

  const continued = await tool("slopgrid_connect_openrouter", { openrouter: { action: "accept" } });
  await expect(continued).toBeOK();
  expect((await continued.json()).result.structuredContent).toEqual({ connected: true });
  const browserSession = await page.request.get("/api/session");
  expect((await browserSession.json()).connected).toBe(false);
  await page.getByRole("link", { name: "Manage MCP connections" }).click();
  await expect(page.getByText("OpenRouter: connected.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Revoke client access" }).click();
  await expect(page.getByText("No active MCP client authorizations", { exact: false })).toBeVisible();
  expect((await tool("slopgrid_connection_status")).status()).toBe(401);
});
