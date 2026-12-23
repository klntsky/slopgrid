import type Database from "better-sqlite3";

export function initializeMcpSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE mcp_clients (
      id TEXT PRIMARY KEY, data TEXT NOT NULL
    ) STRICT;
    CREATE TABLE mcp_authorizations (
      id TEXT PRIMARY KEY, data TEXT NOT NULL, expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE mcp_grants (
      id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES mcp_clients(id),
      session_id TEXT NOT NULL UNIQUE,
      browser_session_id TEXT NOT NULL, user_id TEXT,
      data TEXT NOT NULL, expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX mcp_grants_anonymous_owner ON mcp_grants(json_extract(data,'$.owner')) WHERE user_id IS NULL;
    CREATE INDEX mcp_grants_user ON mcp_grants(user_id);
    CREATE TABLE mcp_credentials (
      digest TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES mcp_grants(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('code','access','refresh')),
      expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0,1)),
      data TEXT NOT NULL
    ) STRICT;
    CREATE INDEX mcp_credentials_grant ON mcp_credentials(grant_id,kind);
    CREATE TABLE mcp_connections (
      id TEXT PRIMARY KEY, grant_id TEXT NOT NULL UNIQUE REFERENCES mcp_grants(id) ON DELETE CASCADE,
      data TEXT NOT NULL, expires_at INTEGER NOT NULL
    ) STRICT;
  `);
}
