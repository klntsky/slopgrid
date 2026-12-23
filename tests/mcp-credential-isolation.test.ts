import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { Store, type Session } from "../server/store.js";
import { createGenerationService } from "../server/generation-service.js";
import { createMcpStorage } from "../server/mcp-storage.js";
import { expandGrid, type Grid } from "../server/domain.js";
import { ControlledProvider } from "./controlled-provider.js";
import { currentInput } from "./current-grid-fixture.js";
import { validatedGrid } from "./grid-storage-fixture.js";

class CredentialProvider extends ControlledProvider {
  credentials: string[] = [];

  override generate(...args: Parameters<ControlledProvider["generate"]>) {
    this.credentials.push(args[0]);
    return super.generate(...args);
  }
}

test("browser rotation, MCP disconnect, and expired grants isolate queued provider calls", async () => {
  const directory = await mkdtemp("/dev/shm/slopgrid-mcp-credentials-");
  const secret = Buffer.alloc(32, 9);
  const store = new Store(join(directory, "db.sqlite"), secret);
  const provider = new CredentialProvider();
  const { api, jobs } = createGenerationService(store, provider, 1);
  const browser: Session = { id: "browser", key: "browser-key", created: 1 };
  store.saveSession(browser);
  const storage = createMcpStorage(store, secret);
  storage.saveClient({
    client_id: "credential-test-client",
    redirect_uris: ["https://client.example/callback"],
    token_endpoint_auth_method: "none",
  });
  function connection(key: string) {
    const grant = storage.createGrant({
      id: key,
      clientId: "credential-test-client",
      params: {
        redirectUri: "https://client.example/callback",
        codeChallenge: "x".repeat(43),
        scopes: ["slopgrid:generate"],
        resource: "https://slopgrid.example/mcp",
      },
      expiresAt: Date.now() + 60_000,
    }, browser);
    const session = store.session(grant.sessionId)!;
    session.key = key;
    store.saveSession(session);
    return { session, grant };
  }
  const { session: first } = connection("grant-a-key");
  const { session: second } = connection("grant-b-key");
  const { session: expiring, grant: expiredGrant } = connection("expired-grant-key");
  function grid(id: string): Grid {
    const input = currentInput({
      caseAxes: ["rows"],
      parameters: {
        input: { kind: "common", value: [{ role: "user", content: "$ROW1" }] },
      },
      rows: [{ variable: [{ text: `${id}-first` }] }, { variable: [{ text: `${id}-second` }] }],
    });
    const grid: Grid = {
      id,
      owner: browser.id,
      input,
      status: "paused",
      published: false,
      visibility: "private",
      createdAt: new Date().toISOString(),
      cells: expandGrid(input).map((cell, index) => ({ ...cell, id: `${id}-${index}` })),
    };
    store.insert(validatedGrid(grid));
    return grid;
  }
  const browserGrid = grid("browser-grid");
  const firstGrid = grid("first-grant-grid");
  const secondGrid = grid("second-grant-grid");
  const expiredGrid = grid("expired-grant-grid");
  async function finish() {
    const task = provider.pending.keys().next().value;
    assert(task, "Expected an active provider call");
    provider.finish(task);
    await setImmediate();
  }
  try {
    await api.startGrid({ gridId: browserGrid.id, sessionId: browser.id });
    await api.startGrid({
      gridId: firstGrid.id,
      sessionId: first.id,
      manualKey: first.key,
    });
    await api.startGrid({ gridId: secondGrid.id, sessionId: second.id });
    await api.startGrid({ gridId: expiredGrid.id, sessionId: expiring.id });
    expiredGrant.expiresAt = Date.now() - 1;
    storage.saveGrant(expiredGrant);
    await setImmediate();
    assert.deepEqual(provider.credentials, ["browser-key"]);
    store.saveSession({ id: "rotated-browser", anonymousId: browser.id, key: "rotated-browser-key", created: 4 });
    store.deleteSession(browser.id);
    await finish();
    assert.deepEqual(provider.credentials, ["browser-key", "rotated-browser-key"]);
    await finish();
    assert.equal(provider.credentials.at(-1), "grant-a-key");
    const disconnected = store.session(first.id)!;
    delete disconnected.key;
    store.saveSession(disconnected);
    await finish();
    await finish();
    await finish();
    assert.deepEqual(provider.credentials, ["browser-key", "rotated-browser-key", "grant-a-key", "grant-b-key", "grant-b-key"]);
    assert.equal(store.get(browserGrid.id)!.status, "complete");
    assert.deepEqual(store.get(firstGrid.id)!.cells.map((cell) => cell.status), ["complete", "error"]);
    assert.equal(store.get(secondGrid.id)!.status, "complete");
    assert.deepEqual(
      store.get(expiredGrid.id)!.cells.map((cell) => cell.status),
      ["error", "error"],
    );
  } finally {
    for (const grid of [browserGrid, firstGrid, secondGrid, expiredGrid]) jobs.pause(grid);
    await setImmediate();
    store.db.close();
    await rm(directory, { recursive: true, force: true });
  }
});
