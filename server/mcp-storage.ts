import { createHash } from "node:crypto";
import type { OAuthClientInformationFull } from "@modelcontextprotocol/server";
import type { AuthorizationParams } from "@modelcontextprotocol/server-legacy/auth";
import { encrypt, decrypt } from "./encryption.js";
import { token } from "./ids.js";
import { anonymousOwner } from "./session.js";
import type { Store, Session } from "./store.js";
import type { OAuthAttempt } from "./oauth.js";

export const mcpScopes = [
  "slopgrid:read",
  "slopgrid:write",
  "slopgrid:generate",
  "slopgrid:publish",
  "slopgrid:connect",
] as const;
export const mcpAttemptLifetime = 10 * 60_000;
export const mcpGrantLifetime = 30 * 86400_000;
export const mcpAccessLifetime = 3600_000;
export const mcpCodeLifetime = 5 * 60_000;
export const credentialDigest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export type McpAuthorization = {
  id: string;
  clientId: string;
  params: Omit<AuthorizationParams, "resource"> & { resource: string };
  expiresAt: number;
  browserSessionId?: string;
  csrf?: string;
};
export type McpGrant = {
  id: string;
  clientId: string;
  sessionId: string;
  browserSessionId: string;
  userId?: string;
  owner: string;
  scopes: string[];
  csrf: string;
  createdAt: number;
  expiresAt: number;
  connectionVersion: number;
  manualCredential?: boolean;
};
export type McpConnection = {
  id: string;
  grantId: string;
  version: number;
  expiresAt: number;
  browserSessionId?: string;
  csrf?: string;
  attempt?: OAuthAttempt;
};
export type McpCredential = {
  grantId: string;
  kind: "code" | "access" | "refresh";
  expiresAt: number;
  used: boolean;
  data: { challenge?: string; redirectUri?: string; resource: string };
};

export interface McpStorage {
  client(id: string): OAuthClientInformationFull | undefined;
  saveClient(value: OAuthClientInformationFull): void;
  authorization(id: string): McpAuthorization | undefined;
  saveAuthorization(value: McpAuthorization): void;
  deleteAuthorization(id: string): void;
  grant(id: string): McpGrant | undefined;
  saveGrant(value: McpGrant): void;
  createGrant(authorization: McpAuthorization, browser: Session): McpGrant;
  owns(grant: McpGrant, browser: Session): boolean;
  grants(browser: Session): McpGrant[];
  revoke(id: string): void;
  credential(value: string): McpCredential | undefined;
  saveCredential(value: McpCredential): string;
  consumeCredential(raw: string): void;
  removeAccessTokens(grantId: string): void;
  connection(id: string): McpConnection | undefined;
  saveConnection(value: McpConnection): void;
  beginConnection(grantId: string): McpConnection | undefined;
  deleteConnections(grantId: string): void;
  disconnect(grantId: string): void;
  cancelConnection(grantId: string): void;
  completeConnection(id: string, state: string, browserSessionId: string, key: string): boolean;
  prune(): void;
}

/** OAuth credentials never share the browser session's credential slot. */
export function createMcpStorage(store: Store, secret: Buffer): McpStorage {
  const db = store.db;
  function client(id: string): OAuthClientInformationFull | undefined {
    const row = db.prepare("SELECT data FROM mcp_clients WHERE id=?").get(id) as
      | { data: string }
      | undefined;
    if (!row) return;
    const value = JSON.parse(row.data) as OAuthClientInformationFull;
    if (value.client_secret) value.client_secret = decrypt(value.client_secret, secret);
    return value;
  }
  function saveClient(value: OAuthClientInformationFull) {
    db.prepare("INSERT INTO mcp_clients (id,data) VALUES (?,?)").run(
      value.client_id,
      JSON.stringify({
        ...value,
        client_secret: value.client_secret ? encrypt(value.client_secret, secret) : undefined,
      }),
    );
  }
  function authorization(id: string): McpAuthorization | undefined {
    const row = db.prepare("SELECT data FROM mcp_authorizations WHERE id=? AND expires_at>?")
      .get(id, Date.now()) as { data: string } | undefined;
    return row ? JSON.parse(row.data) : undefined;
  }
  function saveAuthorization(value: McpAuthorization) {
    db.prepare("INSERT INTO mcp_authorizations (id,data,expires_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at")
      .run(value.id, JSON.stringify(value), value.expiresAt);
  }
  function deleteAuthorization(id: string) {
    db.prepare("DELETE FROM mcp_authorizations WHERE id=?").run(id);
  }
  function revoke(id: string) {
    const row = db.prepare("SELECT session_id AS sessionId FROM mcp_grants WHERE id=?")
      .get(id) as { sessionId: string } | undefined;
    if (!row) return;
    db.transaction(() => {
      db.prepare("DELETE FROM mcp_grants WHERE id=?").run(id);
      store.deleteSession(row.sessionId);
    }).immediate();
  }
  function grant(id: string): McpGrant | undefined {
    const row = db.prepare("SELECT data,expires_at AS expiresAt FROM mcp_grants WHERE id=?")
      .get(id) as { data: string; expiresAt: number } | undefined;
    if (!row) return;
    if (row.expiresAt <= Date.now()) {
      revoke(id);
      return;
    }
    return JSON.parse(row.data);
  }
  function saveGrant(value: McpGrant) {
    db.prepare("INSERT INTO mcp_grants (id,client_id,session_id,browser_session_id,user_id,data,expires_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at")
      .run(value.id, value.clientId, value.sessionId, value.browserSessionId,
        value.userId ?? null, JSON.stringify(value), value.expiresAt);
  }
  function createGrant(authorization: McpAuthorization, browser: Session): McpGrant {
    const now = Date.now();
    const value: McpGrant = {
      id: token(), clientId: authorization.clientId, sessionId: token(),
      browserSessionId: browser.id, userId: browser.userId,
      owner: anonymousOwner(browser), scopes: authorization.params.scopes ?? [],
      csrf: token(), createdAt: now, expiresAt: now + mcpGrantLifetime,
      connectionVersion: 0,
    };
    store.saveSession({
      id: value.sessionId, anonymousId: value.owner, userId: value.userId,
      mcpGrantId: value.id, created: now,
    });
    saveGrant(value);
    return value;
  }
  function owns(grant: McpGrant, browser: Session) {
    return !browser.mcpGrantId && (grant.userId
      ? browser.userId === grant.userId
      : !browser.userId && anonymousOwner(browser) === grant.owner);
  }
  function grants(browser: Session) {
    if (browser.mcpGrantId) return [];
    const rows = (browser.userId
      ? db.prepare("SELECT id FROM mcp_grants WHERE user_id=? ORDER BY expires_at DESC").all(browser.userId)
      : db.prepare("SELECT id FROM mcp_grants WHERE user_id IS NULL AND json_extract(data,'$.owner')=? ORDER BY expires_at DESC").all(anonymousOwner(browser))) as { id: string }[];
    return rows.map(({ id }) => grant(id)).filter((value): value is McpGrant => !!value && owns(value, browser));
  }
  function credential(value: string): McpCredential | undefined {
    const row = db.prepare("SELECT grant_id AS grantId,kind,expires_at AS expiresAt,used,data FROM mcp_credentials WHERE digest=?")
      .get(credentialDigest(value)) as (Omit<McpCredential, "data" | "used"> & { data: string; used: number }) | undefined;
    return row ? { ...row, used: row.used === 1, data: JSON.parse(row.data) } : undefined;
  }
  function saveCredential(value: McpCredential) {
    const raw = token();
    db.prepare("INSERT INTO mcp_credentials (digest,grant_id,kind,expires_at,used,data) VALUES (?,?,?,?,?,?)")
      .run(credentialDigest(raw), value.grantId, value.kind, value.expiresAt, value.used ? 1 : 0, JSON.stringify(value.data));
    return raw;
  }
  function consumeCredential(raw: string) {
    db.prepare("UPDATE mcp_credentials SET used=1 WHERE digest=?").run(credentialDigest(raw));
  }
  function removeAccessTokens(grantId: string) {
    db.prepare("DELETE FROM mcp_credentials WHERE grant_id=? AND kind='access'").run(grantId);
  }
  function connection(id: string): McpConnection | undefined {
    const row = db.prepare("SELECT data FROM mcp_connections WHERE id=? AND expires_at>?")
      .get(id, Date.now()) as { data: string } | undefined;
    if (!row) return;
    const value = JSON.parse(row.data) as McpConnection;
    const current = grant(value.grantId);
    return current?.connectionVersion === value.version ? value : undefined;
  }
  function saveConnection(value: McpConnection) {
    db.prepare("INSERT INTO mcp_connections (id,grant_id,data,expires_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at")
      .run(value.id, value.grantId, JSON.stringify(value), value.expiresAt);
  }
  function deleteConnections(grantId: string) {
    db.prepare("DELETE FROM mcp_connections WHERE grant_id=?").run(grantId);
  }
  function beginConnection(grantId: string) {
    return db.transaction(() => {
      const current = grant(grantId);
      if (!current) return;
      const row = db.prepare("SELECT id FROM mcp_connections WHERE grant_id=?").get(grantId) as { id: string } | undefined;
      const pending = row && connection(row.id);
      if (pending) return pending;
      deleteConnections(grantId);
      current.connectionVersion++;
      saveGrant(current);
      const next: McpConnection = {
        id: token(), grantId, version: current.connectionVersion,
        expiresAt: Date.now() + mcpAttemptLifetime,
      };
      saveConnection(next);
      return next;
    }).immediate();
  }
  function disconnect(grantId: string) {
    db.transaction(() => {
      const current = grant(grantId);
      if (!current) return;
      current.connectionVersion++;
      saveGrant(current);
      deleteConnections(grantId);
      const session = store.session(current.sessionId);
      if (session) {
        delete session.key;
        store.saveSession(session);
      }
    }).immediate();
  }
  function cancelConnection(grantId: string) {
    db.transaction(() => {
      const current = grant(grantId);
      if (!current) return;
      current.connectionVersion++;
      saveGrant(current);
      deleteConnections(grantId);
    }).immediate();
  }
  function completeConnection(id: string, state: string, browserSessionId: string, key: string) {
    return db.transaction(() => {
      const pending = connection(id);
      if (!pending || pending.browserSessionId !== browserSessionId ||
        pending.attempt?.state !== state || !pending.attempt.exchanging) return false;
      const current = grant(pending.grantId);
      const browser = store.session(browserSessionId);
      const target = current && store.session(current.sessionId);
      if (!current || !browser || !owns(current, browser) || !target) return false;
      target.key = key;
      current.manualCredential = pending.attempt.provider === "manual";
      store.saveSession(target);
      saveGrant(current);
      deleteConnections(current.id);
      return true;
    }).immediate();
  }
  function prune() {
    const expired = db.prepare("SELECT id FROM mcp_grants WHERE expires_at<=?").all(Date.now()) as { id: string }[];
    for (const { id } of expired) revoke(id);
    db.prepare("DELETE FROM mcp_authorizations WHERE expires_at<=?").run(Date.now());
    db.prepare("DELETE FROM mcp_connections WHERE expires_at<=?").run(Date.now());
  }
  return {
    client, saveClient, authorization, saveAuthorization, deleteAuthorization,
    grant, saveGrant, createGrant, owns, grants, revoke,
    credential, saveCredential, consumeCredential, removeAccessTokens,
    connection, saveConnection, beginConnection, deleteConnections,
    disconnect, cancelConnection, completeConnection, prune,
  };
}
