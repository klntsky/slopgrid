import { Router, urlencoded } from "express";
import {
  mcpAuthRouter,
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidScopeError,
  InvalidTargetError,
  InvalidRequestError,
  type OAuthServerProvider,
} from "@modelcontextprotocol/server-legacy/auth";
import {
  OAuthError,
  OAuthErrorCode,
  type OAuthClientInformationFull,
  type OAuthTokens,
} from "@modelcontextprotocol/server";
import type { Store } from "./store.js";
import type { SessionReader } from "./session.js";
import { token } from "./ids.js";
import {
  mcpAccessLifetime, mcpAttemptLifetime, mcpCodeLifetime, mcpScopes,
  type McpStorage, type McpGrant,
} from "./mcp-storage.js";
import { escapeMcpHtml, mcpCsrfField, mcpPage, validMcpBrowserPost } from "./mcp-browser.js";

const loopbackHosts: Record<string, true> = {
  localhost: true,
  "127.0.0.1": true,
  "[::1]": true,
};
const permissionDescriptions: Record<string, string> = {
  "slopgrid:read": "Read your grids, outputs, billing, and available models.",
  "slopgrid:write": "Edit grids, pause generation, and upload reference images.",
  "slopgrid:generate": "Create grids and run paid generation using this connection's OpenRouter credential.",
  "slopgrid:publish": "Publish grids and their outputs for others to access.",
  "slopgrid:connect": "Connect or disconnect this client's separate OpenRouter credential.",
};

function validateRedirect(value: string) {
  const url = new URL(value);
  if (url.hash || url.username || url.password ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && Object.hasOwn(loopbackHosts, url.hostname))))
    throw new InvalidClientMetadataError("Redirect URIs must use HTTPS or HTTP loopback and contain no fragment or credentials.");
}

export function createMcpAuthorization({ storage, store, session, origin }: {
  storage: McpStorage; store: Store; session: SessionReader; origin: URL;
}) {
  const resource = new URL("/mcp", origin);
  function requireResource(value?: URL) {
    if (value && value.href !== resource.href)
      throw new InvalidTargetError("The requested resource is not this MCP server.");
  }
  function code(clientId: string, raw: string) {
    const saved = storage.credential(raw);
    const grant = saved && storage.grant(saved.grantId);
    if (!saved || saved.kind !== "code" || !grant || grant.clientId !== clientId || saved.expiresAt <= Date.now())
      throw new InvalidGrantError("Authorization code is invalid or expired.");
    return { saved, grant };
  }
  function issueTokens(grant: McpGrant): OAuthTokens {
    const accessExpiry = Math.min(Date.now() + mcpAccessLifetime, grant.expiresAt);
    return {
      token_type: "Bearer",
      access_token: storage.saveCredential({ grantId: grant.id, kind: "access", expiresAt: accessExpiry, used: false, data: { resource: resource.href } }),
      refresh_token: storage.saveCredential({ grantId: grant.id, kind: "refresh", expiresAt: grant.expiresAt, used: false, data: { resource: resource.href } }),
      expires_in: Math.max(0, Math.floor((accessExpiry - Date.now()) / 1000)),
      scope: grant.scopes.join(" "),
    };
  }
  const provider: OAuthServerProvider = {
    clientsStore: {
      getClient: storage.client,
      registerClient(metadata) {
        if (!metadata.redirect_uris.length || metadata.redirect_uris.length > 10)
          throw new InvalidClientMetadataError("Register between one and ten redirect URIs.");
        for (const redirect of metadata.redirect_uris) validateRedirect(redirect);
        if (metadata.token_endpoint_auth_method !== "none" && metadata.token_endpoint_auth_method !== "client_secret_post")
          throw new InvalidClientMetadataError("Use none or client_secret_post client authentication.");
        if (metadata.grant_types?.some((type) => type !== "authorization_code" && type !== "refresh_token") ||
          metadata.response_types?.some((type) => type !== "code"))
          throw new InvalidClientMetadataError("Only authorization code and refresh token grants are supported.");
        const client: OAuthClientInformationFull = {
          ...metadata, client_id: token(), client_id_issued_at: Math.floor(Date.now() / 1000),
        };
        storage.saveClient(client);
        return client;
      },
    },
    async authorize(client, params, res) {
      requireResource(params.resource);
      if (!/^[A-Za-z0-9_-]{43}$/.test(params.codeChallenge))
        throw new InvalidRequestError("A valid S256 PKCE challenge is required.");
      const scopes = [...new Set(params.scopes?.length ? params.scopes : mcpScopes)];
      if (scopes.some((scope) => !(mcpScopes as readonly string[]).includes(scope)))
        throw new InvalidScopeError("An unsupported scope was requested.");
      const browser = session(res.req, res);
      if (browser.mcpGrantId) throw new InvalidRequestError("A browser session is required.");
      storage.prune();
      const pending = {
        id: token(), clientId: client.client_id,
        params: { ...params, scopes, resource: resource.href },
        expiresAt: Date.now() + mcpAttemptLifetime,
        browserSessionId: browser.id, csrf: token(),
      };
      storage.saveAuthorization(pending);
      res.redirect(`/mcp/consent/${pending.id}`);
    },
    async challengeForAuthorizationCode(client, raw) {
      const { saved, grant } = code(client.client_id, raw);
      if (saved.used) {
        storage.revoke(grant.id);
        throw new InvalidGrantError("Authorization code has already been used.");
      }
      return saved.data.challenge!;
    },
    async exchangeAuthorizationCode(client, raw, _verifier, redirectUri, requestedResource) {
      requireResource(requestedResource);
      const exchanged = store.db.transaction(() => {
        const { saved, grant } = code(client.client_id, raw);
        if (saved.used) return { replayedGrant: grant.id };
        if (redirectUri !== saved.data.redirectUri)
          throw new InvalidGrantError("The redirect URI does not match the authorization request.");
        storage.consumeCredential(raw);
        return { tokens: issueTokens(grant) };
      }).immediate();
      if (exchanged.replayedGrant) {
        storage.revoke(exchanged.replayedGrant);
        throw new InvalidGrantError("Authorization code has already been used.");
      }
      return exchanged.tokens!;
    },
    async exchangeRefreshToken(client, raw, scopes, requestedResource) {
      requireResource(requestedResource);
      // Replay revocation must commit, so it occurs outside the token-issuance transaction.
      const saved = storage.credential(raw);
      const current = saved && storage.grant(saved.grantId);
      if (!saved || saved.kind !== "refresh" || !current || current.clientId !== client.client_id || saved.expiresAt <= Date.now())
        throw new InvalidGrantError("Refresh token is invalid or expired.");
      if (saved.used) {
        storage.revoke(current.id);
        throw new InvalidGrantError("Refresh token has already been used.");
      }
      if (scopes && (scopes.length !== current.scopes.length || scopes.some((scope) => !current.scopes.includes(scope))))
        throw new InvalidScopeError("Refresh cannot change the approved scope set.");
      return store.db.transaction(() => {
        storage.consumeCredential(raw);
        storage.removeAccessTokens(current.id);
        return issueTokens(current);
      }).immediate();
    },
    async verifyAccessToken(raw) {
      const saved = storage.credential(raw);
      const grant = saved && storage.grant(saved.grantId);
      if (!saved || saved.kind !== "access" || saved.used || saved.expiresAt <= Date.now() || !grant)
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Access token is invalid or expired.");
      return {
        token: raw, clientId: grant.clientId, scopes: grant.scopes,
        expiresAt: Math.floor(saved.expiresAt / 1000), resource,
        extra: { grantId: grant.id },
      };
    },
    async revokeToken(client, request) {
      const saved = storage.credential(request.token);
      const grant = saved && storage.grant(saved.grantId);
      if (grant?.clientId === client.client_id) storage.revoke(grant.id);
    },
  };
  const router = Router();
  router.use(mcpAuthRouter({
    provider, issuerUrl: origin, resourceServerUrl: resource,
    resourceName: "Slopgrid", scopesSupported: [...mcpScopes],
  }));
  router.use("/mcp/consent", urlencoded({ extended: false, limit: "8kb", inflate: false }));
  router.get("/mcp/consent/:id", (req, res) => {
    const pending = storage.authorization(req.params.id);
    const browser = session.read(req);
    if (!pending || !browser || browser.mcpGrantId || pending.browserSessionId !== browser.id) {
      res.status(400);
      return mcpPage(res, "Authorization expired", "<p>Restart authorization from your MCP client.</p>");
    }
    const client = storage.client(pending.clientId)!;
    const user = browser.userId ? store.user(browser.userId) : undefined;
    const identity = user ? `GitHub account ${user.username}` : "this anonymous browser";
    mcpPage(res, "Authorize MCP client", `
      <p><strong>${escapeMcpHtml(client.client_name ?? "MCP client")}</strong> requests access as ${escapeMcpHtml(identity)}.</p>
      <ul>${pending.params.scopes!.map((scope) => `<li>${escapeMcpHtml(permissionDescriptions[scope])}</li>`).join("")}</ul>
      <p>OpenRouter is connected separately for this client. Your browser's existing credential is not shared.</p>
      <p>Authorization expires after 30 days. Manage or revoke it at <a href="/mcp/connections">MCP connections</a>.</p>
      <p>Client callback: ${escapeMcpHtml(pending.params.redirectUri)}</p>
      <form method="post">${mcpCsrfField(pending.csrf!)}<button name="decision" value="approve">Authorize client</button> <button name="decision" value="reject">Reject</button></form>`,
      [new URL(pending.params.redirectUri).origin]);
  });
  router.post("/mcp/consent/:id", (req, res) => {
    const pending = storage.authorization(req.params.id);
    const browser = session.read(req);
    if (!pending || !browser || browser.mcpGrantId || pending.browserSessionId !== browser.id ||
      !validMcpBrowserPost(req, origin, pending.csrf) || !["approve", "reject"].includes(req.body?.decision)) {
      res.status(400);
      return mcpPage(res, "Authorization rejected", "<p>The approval is invalid or expired. Restart from your MCP client.</p>");
    }
    const callback = new URL(pending.params.redirectUri);
    if (pending.params.state !== undefined) callback.searchParams.set("state", pending.params.state);
    callback.searchParams.set("iss", origin.href);
    store.db.transaction(() => {
      storage.deleteAuthorization(pending.id);
      if (req.body.decision !== "approve") {
        callback.searchParams.set("error", "access_denied");
        return;
      }
      const grant = storage.createGrant(pending, browser);
      callback.searchParams.set("code", storage.saveCredential({
        grantId: grant.id, kind: "code", expiresAt: Date.now() + mcpCodeLifetime, used: false,
        data: { challenge: pending.params.codeChallenge, redirectUri: pending.params.redirectUri, resource: resource.href },
      }));
    }).immediate();
    res.redirect(303, callback.href);
  });
  return { router, provider };
}
