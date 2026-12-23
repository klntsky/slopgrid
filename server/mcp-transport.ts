import { Router, json } from "express";
import { hostHeaderValidation, requireBearerAuth } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import {
  createMcpHandler, getOAuthProtectedResourceMetadataUrl, McpServer,
  OAuthError, OAuthErrorCode,
  type CallToolResult, type InputRequiredResult, type ServerContext,
} from "@modelcontextprotocol/server";
import type { Store } from "./store.js";
import type { Provider } from "./provider.js";
import type { SessionReader } from "./session.js";
import type { RateLimiter } from "./rate-limit.js";
import type { OperationContext } from "./grid-operations.js";
import { createMcpStorage } from "./mcp-storage.js";
import { createMcpAuthorization } from "./mcp-authorization.js";
import { createMcpConnection } from "./mcp-connection.js";
import { mcpBrowserCss } from "./mcp-browser.js";

export interface McpToolContext {
  context(): OperationContext;
  ensureProvider(ctx: ServerContext): Promise<CallToolResult | InputRequiredResult | undefined>;
}
export interface McpTransportDependencies {
  store: Store;
  secret: Buffer;
  session: SessionReader;
  provider: Provider;
  rate: RateLimiter;
  origin: URL;
  authURL?: string;
  registerTools(server: McpServer, context: McpToolContext): void;
}
export interface McpTransport {
  router: Router;
  close(): Promise<void>;
}

/** MCP bearer credentials authorize grants; browser cookies only authorize consent pages. */
export function createMcpTransport(dependencies: McpTransportDependencies): McpTransport {
  const { store, secret, origin, rate, registerTools } = dependencies;
  const storage = createMcpStorage(store, secret);
  const authorization = createMcpAuthorization({ ...dependencies, storage });
  const connection = createMcpConnection({ ...dependencies, storage });
  const resource = new URL("/mcp", origin);
  const router = Router();
  const host = hostHeaderValidation([origin.hostname]);
  router.use([
    "/mcp", "/authorize", "/token", "/register", "/revoke",
    "/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource/mcp",
  ], (req, res, next) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
    host(req, res, () => {
      if (!rate(`mcp:${req.ip}`, 600, 60_000)) {
        res.set("Retry-After", "60").status(429).json({ error: "Too many requests." });
        return;
      }
      next();
    });
  });
  router.use("/mcp/connect", (req, res, next) => {
    if (req.method === "POST" && !rate(`mcp-connect:${req.ip}`, 20, 60_000)) {
      res.set("Retry-After", "60").status(429).send("Too many connection attempts.");
      return;
    }
    next();
  });
  router.get("/mcp/styles.css", (_req, res) => {
    res.type("css").send(mcpBrowserCss);
  });
  router.use(authorization.router);
  router.use(connection.router);
  const handler = createMcpHandler(({ authInfo }) => {
    const grantId = authInfo?.extra?.grantId;
    if (typeof grantId !== "string")
      throw new OAuthError(OAuthErrorCode.InvalidToken, "MCP authorization is required.");
    const server = new McpServer({ name: "slopgrid", version: "1.0.0" }, {
      inputRequired: { legacyShim: false },
    });
    const { ensureProvider } = connection.register(server, grantId);
    registerTools(server, {
      ensureProvider,
      context() {
        const grant = storage.grant(grantId);
        const session = grant && store.session(grant.sessionId);
        if (!grant || !session)
          throw new OAuthError(OAuthErrorCode.InvalidToken, "MCP authorization expired or was revoked.");
        return {
          session,
          credential: session.key ? { key: session.key, supplied: grant.manualCredential === true } : undefined,
          rateSubject: `mcp-owner:${grant.userId ?? grant.owner}`,
          networkSubject: typeof authInfo?.extra?.networkSubject === "string"
            ? authInfo.extra.networkSubject : undefined,
        };
      },
    });
    return server;
  }, { legacy: "reject", responseMode: "json", maxRequestBodySize: 30 * 1024 * 1024 });
  const node = toNodeHandler(handler);
  router.all("/mcp", (req, res, next) => {
    if (req.get("origin") && req.get("origin") !== origin.origin)
      return res.status(403).json({ error: "Request origin is not allowed." });
    next();
  }, requireBearerAuth({
    verifier: authorization.provider,
    expectedResource: resource,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
  }), json({ limit: "30mb", inflate: false }), async (req, res) => {
    req.auth!.extra = { ...req.auth!.extra, networkSubject: req.ip };
    await node(req, res, req.body);
  });
  return { router, close: handler.close };
}
