import type Database from "better-sqlite3";

/** Return a current fixture to the pre-MCP schema before testing an old migration. */
export function removeMcpSchemaForMigration(db: Database.Database) {
  db.exec(`
    DROP TABLE mcp_connections;
    DROP TABLE mcp_credentials;
    DROP TABLE mcp_grants;
    DROP TABLE mcp_authorizations;
    DROP TABLE mcp_clients;
  `);
}

export function serializedMcpPersistence(db: Database.Database) {
  return JSON.stringify({
    clients: db.prepare("SELECT * FROM mcp_clients ORDER BY id").all(),
    authorizations: db.prepare("SELECT * FROM mcp_authorizations ORDER BY id").all(),
    grants: db.prepare("SELECT * FROM mcp_grants ORDER BY id").all(),
    credentials: db.prepare("SELECT * FROM mcp_credentials ORDER BY digest").all(),
    connections: db.prepare("SELECT * FROM mcp_connections ORDER BY id").all(),
    sessions: db.prepare("SELECT * FROM sessions ORDER BY id").all(),
  });
}

export function expireMcpAuthorization(db: Database.Database, id: string) {
  db.prepare("UPDATE mcp_authorizations SET expires_at=0 WHERE id=?").run(id);
}

export function expireMcpAccessTokens(db: Database.Database) {
  db.prepare("UPDATE mcp_credentials SET expires_at=0 WHERE kind='access'").run();
}

export function mcpSchemaNames(db: Database.Database) {
  return db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE 'mcp_%' ORDER BY name").all();
}
