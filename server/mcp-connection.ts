import { Router, urlencoded, type Request } from "express";
import {
  CLIENT_CAPABILITIES_META_KEY, inputRequired, inputResponse, requireScopes,
  type CallToolResult, type InputRequiredResult, type McpServer, type ServerContext,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { token } from "./ids.js";
import { codeChallenge, startOAuth, validOAuth } from "./oauth.js";
import type { Provider } from "./provider.js";
import type { Store, Session } from "./store.js";
import type { SessionReader } from "./session.js";
import type { McpStorage, McpConnection } from "./mcp-storage.js";
import { escapeMcpHtml, mcpCsrfField, mcpPage, validMcpBrowserPost } from "./mcp-browser.js";

function result(value: Record<string, unknown>, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value, ...(isError && { isError: true }) };
}

export function createMcpConnection({ storage, store, session, provider, origin, authURL }: {
  storage: McpStorage; store: Store; session: SessionReader; provider: Provider;
  origin: URL; authURL?: string;
}) {
  const router = Router();
  const authorizationURL = new URL(authURL ?? "https://openrouter.ai/auth");
  router.use("/mcp/connect", urlencoded({ extended: false, limit: "8kb", inflate: false }));
  router.use("/mcp/connections", urlencoded({ extended: false, limit: "8kb", inflate: false }));
  function boundConnection(req: Request, id: string) {
    const pending = storage.connection(id);
    const browser = session.read(req);
    const grant = pending && storage.grant(pending.grantId);
    if (!pending || !browser || !grant || !storage.owns(grant, browser) ||
      (pending.browserSessionId !== undefined && pending.browserSessionId !== browser.id)) return;
    return { pending, browser, grant };
  }
  function rejected(res: Parameters<typeof mcpPage>[0]) {
    res.status(400);
    mcpPage(res, "Connection unavailable", "<p>This connection is invalid, expired, or belongs to another browser. Restart from your MCP client.</p>");
  }
  function validPost(req: Request, pending: McpConnection, browser: Session) {
    return pending.browserSessionId === browser.id && validMcpBrowserPost(req, origin, pending.csrf);
  }
  router.get("/mcp/connect/:id", (req, res) => {
    const bound = boundConnection(req, req.params.id);
    if (!bound) return rejected(res);
    const { pending, browser, grant } = bound;
    if (!pending.browserSessionId) {
      pending.browserSessionId = browser.id;
      pending.csrf = token();
      storage.saveConnection(pending);
    }
    const client = storage.client(grant.clientId)!;
    const base = `/mcp/connect/${pending.id}`;
    mcpPage(res, "Connect OpenRouter for MCP", `
      <p>Connect a separate OpenRouter credential for <strong>${escapeMcpHtml(client.client_name ?? "MCP client")}</strong>. Generation may spend your OpenRouter balance.</p>
      <p>Your existing browser credential is not shared or changed. API keys stay on the server and are never sent to the MCP client or model.</p>
      <form method="post" action="${base}/openrouter">${mcpCsrfField(pending.csrf!)}<button>Authorize with OpenRouter</button></form>
      <h2>Use an existing API key</h2>
      <form method="post" action="${base}/key">${mcpCsrfField(pending.csrf!)}<label>OpenRouter API key <input type="password" name="key" required maxlength="4096" autocomplete="off"></label><button>Connect API key</button></form>
      <form method="post" action="${base}/cancel">${mcpCsrfField(pending.csrf!)}<button>Cancel connection</button></form>`, [authorizationURL.origin]);
  });
  router.post("/mcp/connect/:id/openrouter", async (req, res) => {
    const bound = boundConnection(req, req.params.id);
    if (!bound || !validPost(req, bound.pending, bound.browser)) return rejected(res);
    const pending = startOAuth("openrouter", "/settings");
    bound.pending.attempt = pending;
    storage.saveConnection(bound.pending);
    const url = new URL(authorizationURL);
    const callback = new URL("/mcp/openrouter/callback", origin);
    callback.searchParams.set("ticket", bound.pending.id);
    url.searchParams.set("callback_url", callback.href);
    url.searchParams.set("state", pending.state);
    url.searchParams.set("code_challenge", await codeChallenge(pending.verifier));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("key_label", "slopgrid MCP");
    res.redirect(303, url.href);
  });
  router.post("/mcp/connect/:id/key", async (req, res) => {
    const bound = boundConnection(req, req.params.id);
    if (!bound || !validPost(req, bound.pending, bound.browser)) return rejected(res);
    const key = z.string().min(1).max(4096).safeParse(req.body?.key);
    if (!key.success) return rejected(res);
    const attempt = startOAuth("manual", "/settings");
    attempt.exchanging = true;
    bound.pending.attempt = attempt;
    storage.saveConnection(bound.pending);
    try {
      await provider.keyInfo(key.data);
      if (!storage.completeConnection(bound.pending.id, attempt.state, bound.browser.id, key.data))
        return rejected(res);
      res.redirect(303, "/mcp/connected");
    } catch {
      const current = storage.connection(bound.pending.id);
      if (current?.attempt?.state === attempt.state) {
        delete current.attempt;
        storage.saveConnection(current);
      }
      res.status(400);
      mcpPage(res, "Could not connect OpenRouter", `<p>The API key could not be verified. No credential was changed.</p><p><a href="/mcp/connect/${bound.pending.id}">Try again</a></p>`);
    }
  });
  router.post("/mcp/connect/:id/cancel", (req, res) => {
    const bound = boundConnection(req, req.params.id);
    if (!bound || !validPost(req, bound.pending, bound.browser)) return rejected(res);
    storage.cancelConnection(bound.grant.id);
    res.redirect(303, "/mcp/connections");
  });
  router.get("/mcp/openrouter/callback", async (req, res) => {
    if (typeof req.query.ticket !== "string" ||
      (req.get("sec-fetch-mode") && req.get("sec-fetch-mode") !== "navigate") ||
      (req.get("sec-fetch-dest") && req.get("sec-fetch-dest") !== "document")) return rejected(res);
    const bound = boundConnection(req, req.query.ticket);
    const attempt = bound?.pending.attempt;
    if (!bound || attempt?.provider !== "openrouter" || !validOAuth(attempt, req.query.state))
      return rejected(res);
    if (typeof req.query.code !== "string" || !req.query.code || req.query.error) {
      storage.cancelConnection(bound.grant.id);
      return res.redirect(303, "/mcp/connections?connection=failed");
    }
    attempt.exchanging = true;
    storage.saveConnection(bound.pending);
    try {
      const key = await provider.exchangeKey(req.query.code, attempt.verifier);
      const completed = storage.completeConnection(bound.pending.id, attempt.state, bound.browser.id, key);
      res.redirect(303, completed ? "/mcp/connected" : "/mcp/connections?connection=failed");
    } catch {
      res.redirect(303, "/mcp/connections?connection=failed");
    } finally {
      const current = storage.connection(bound.pending.id);
      if (current?.attempt?.state === attempt.state) storage.cancelConnection(bound.grant.id);
    }
  });
  router.get("/mcp/connected", (_req, res) => {
    mcpPage(res, "OpenRouter connected", "<p>Return to your MCP client to continue. Your API key has not been sent to the client or model.</p><p><a href=\"/mcp/connections\">Manage MCP connections</a></p>");
  });
  router.get("/mcp/connections", (req, res) => {
    const browser = session(req, res);
    const grants = storage.grants(browser);
    const body = grants.map((grant) => {
      const client = storage.client(grant.clientId)!;
      const field = mcpCsrfField(grant.csrf);
      const base = `/mcp/connections/${grant.id}`;
      return `<section><h2>${escapeMcpHtml(client.client_name ?? "MCP client")}</h2><p>OpenRouter: ${store.session(grant.sessionId)?.key ? "connected" : "not connected"}. Authorization expires ${new Date(grant.expiresAt).toISOString()}.</p><ul>${grant.scopes.map((scope) => `<li>${escapeMcpHtml(scope)}</li>`).join("")}</ul>
        ${grant.scopes.includes("slopgrid:connect") ? `<form method="post" action="${base}/connect">${field}<button>Connect OpenRouter</button></form><form method="post" action="${base}/disconnect">${field}<button>Disconnect OpenRouter</button></form>` : ""}
        <form method="post" action="${base}/revoke">${field}<button>Revoke client access</button></form></section>`;
    }).join("");
    mcpPage(res, "MCP connections", body || "<p>No active MCP client authorizations for this browser or account.</p>");
  });
  router.post("/mcp/connections/:id/:action", (req, res) => {
    const grant = storage.grant(req.params.id);
    const browser = session.read(req);
    if (!grant || !browser || !storage.owns(grant, browser) || !validMcpBrowserPost(req, origin, grant.csrf))
      return rejected(res);
    if (req.params.action === "revoke") storage.revoke(grant.id);
    else if (["connect", "disconnect"].includes(req.params.action) && grant.scopes.includes("slopgrid:connect")) {
      if (req.params.action === "disconnect") storage.disconnect(grant.id);
      else {
        storage.cancelConnection(grant.id);
        const pending = storage.beginConnection(grant.id)!;
        return res.redirect(303, `/mcp/connect/${pending.id}`);
      }
    } else return rejected(res);
    res.redirect(303, "/mcp/connections");
  });

  function register(server: McpServer, grantId: string) {
    function current() {
      const grant = storage.grant(grantId);
      const target = grant && store.session(grant.sessionId);
      if (!grant || !target) throw new Error("MCP authorization expired or was revoked.");
      return { grant, target };
    }
    async function ensureProvider(ctx: ServerContext): Promise<CallToolResult | InputRequiredResult | undefined> {
      const { grant, target } = current();
      const response = inputResponse(ctx.mcpReq.inputResponses, "openrouter");
      if (response.kind === "elicit" && response.action !== "accept") {
        storage.cancelConnection(grant.id);
        return result({ connected: !!target.key, action: response.action }, true);
      }
      if (target.key) return;
      if (response.kind === "elicit")
        return result({ connected: false, error: "Browser approval has not completed. Reconnect OpenRouter and retry." }, true);
      if (!grant.scopes.includes("slopgrid:connect"))
        return result({ connected: false, error: "Authorize the slopgrid:connect scope to connect OpenRouter." }, true);
      const capabilities = (ctx.mcpReq.envelope as Record<string, unknown> | undefined)?.[CLIENT_CAPABILITIES_META_KEY] as { elicitation?: { url?: object } } | undefined;
      if (!capabilities?.elicitation?.url)
        return result({ connected: false, error: "This operation requires protocol 2026-07-28 with URL elicitation support." }, true);
      const pending = storage.beginConnection(grant.id)!;
      return inputRequired({ inputRequests: {
        openrouter: inputRequired.elicitUrl({
          message: "Connect OpenRouter in your browser. Your API key stays on the server and is not shared with the model.",
          url: new URL(`/mcp/connect/${pending.id}`, origin).href,
        }),
      } });
    }
    server.registerTool("slopgrid_connection_status", {
      description: "Check this MCP client's separate OpenRouter connection and authorization permissions.",
      inputSchema: z.object({}), scopeChallenge: requireScopes("slopgrid:read"),
    }, async () => {
      const { grant, target } = current();
      return result({ connected: !!target.key, scopes: grant.scopes, expiresAt: new Date(grant.expiresAt).toISOString(), managementUrl: new URL("/mcp/connections", origin).href });
    });
    server.registerTool("slopgrid_connect_openrouter", {
      description: "Connect OpenRouter through a secure browser URL. Never supply an API key to this tool.",
      inputSchema: z.object({}), scopeChallenge: requireScopes("slopgrid:connect"),
    }, async (_args, ctx): Promise<CallToolResult | InputRequiredResult> =>
      (await ensureProvider(ctx)) ?? result({ connected: true }));
    server.registerTool("slopgrid_disconnect_openrouter", {
      description: "Disconnect only this MCP client's OpenRouter credential and cancel its pending connection approvals.",
      inputSchema: z.object({}), scopeChallenge: requireScopes("slopgrid:connect"),
    }, async () => {
      current();
      storage.disconnect(grantId);
      return result({ connected: false });
    });
    return { ensureProvider };
  }
  return { router, register };
}
