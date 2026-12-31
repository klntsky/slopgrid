import { execFile, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { get } from "node:https";
import { createServer, isIP } from "node:net";
import { lstat, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";
import { createDemoOutputRouter } from "./demo-output-router.mjs";

const durationSeconds = 10 * 24 * 60 * 60;
const startupMilliseconds = 60000;
const modulePath = fileURLToPath(import.meta.url);
const outputRouterPath = fileURLToPath(new URL("./demo-output-router.mjs", import.meta.url));
const outputSuffix = "-output.demo.invalid";
const execute = promisify(execFile);
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
const leasePath = (run) => join(run, "demo.json");
const readJSON = (path) => JSON.parse(readFileSync(path, "utf8"));
const validUnit = (value) => typeof value === "string" && /^slopgrid-demo(?:-[a-zA-Z0-9][a-zA-Z0-9-]{0,127})?\.service$/.test(value);

function runUnit(run) {
  const id = basename(run);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(id)) throw new Error("Invalid demo run ID");
  return `slopgrid-demo-${id}.service`;
}

function writeJSON(path, value) {
  writeFileSync(`${path}.next`, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  renameSync(`${path}.next`, path);
}

function invoke(program, args, allowMissingUnit = false) {
  const result = spawnSync(program, args, {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10000, maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    if (allowMissingUnit && !result.error && /not[- ]found|could not be found|not loaded/i.test(`${result.stdout}\n${result.stderr}`)) return "";
    throw new Error(`${program} failed: ${result.error?.message ?? result.stderr?.trim() ?? result.signal ?? result.status}`);
  }
  return result.stdout.trim();
}

function property(unit, name) {
  if (!validUnit(unit)) throw new Error("Invalid demo lease unit");
  return invoke("systemctl", ["--user", "show", unit, `--property=${name}`, "--value"], true);
}

function systemdArgument(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%").replaceAll("$", "$$")}"`;
}

export function demoServiceArguments({ runPath, durationSeconds: duration = durationSeconds }) {
  if (typeof runPath !== "string" || !isAbsolute(runPath) || /[\r\n\0]/.test(runPath)) throw new Error("Demo run path must be absolute");
  if (!Number.isInteger(duration) || duration < 1) throw new Error("Demo service duration must be a positive integer");
  const executable = join(runPath, "tools/demo.mjs");
  const unit = runUnit(runPath);
  return [
    "--user", `--unit=${unit}`, "--collect", "--quiet",
    "--property=Type=exec", `--property=RuntimeMaxSec=${duration}s`,
    "--property=KillMode=control-group", "--property=KillSignal=SIGKILL",
    "--property=Restart=no", "--property=TimeoutStopSec=15s", "--property=UMask=0077",
    "--property=UnsetEnvironment=NODE_OPTIONS NODE_PATH",
    `--property=StandardOutput=append:${join(runPath, "demo.log").replaceAll("%", "%%")}`,
    `--property=StandardError=append:${join(runPath, "demo.log").replaceAll("%", "%%")}`,
    `--property=ExecStopPost=${[process.execPath, executable, "finalize", runPath].map(systemdArgument).join(" ")}`,
    `--setenv=PATH=${process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin"}`,
    process.execPath, executable, "runtime", runPath,
  ];
}

function ownsActiveUnit(run, lease) {
  const state = property(lease.unit, "ActiveState");
  if (!["active", "activating", "deactivating", "reloading"].includes(state)) return false;
  if (lease.invocationId) return property(lease.unit, "InvocationID") === lease.invocationId;
  return property(lease.unit, "ExecStart").includes(join(run, "tools/demo.mjs"));
}

export function readDemoStatus(run) {
  if (!existsSync(leasePath(run))) return undefined;
  const lease = readJSON(leasePath(run));
  if (lease.status === "starting" && !lease.invocationId) return lease;
  if (!["starting", "running"].includes(lease.status) || ownsActiveUnit(run, lease)) return lease;
  const observed = new Date().toISOString();
  return {
    ...lease,
    status: Date.now() >= Date.parse(lease.expiresAt) ? "expired" : "stopped",
    stoppedAt: observed,
    statusObservedAt: observed,
    reason: "The demo service no longer owns this lease; stoppedAt is when this was observed.",
  };
}

function validPort(value, name) {
  const port = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid demo ${name} port`);
  return port;
}

function listenerOccupied(config, port) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid Tailscale Serve status");
  if (Object.hasOwn(config.TCP ?? {}, String(port))) return true;
  if (Object.keys(config.Web ?? {}).some((name) => name.endsWith(`:${port}`))) return true;
  return Object.values(config.Foreground ?? {}).some((session) => listenerOccupied(session, port));
}

async function reserveAppPort(directory, port) {
  const path = join(directory, String(port));
  try {
    await mkdir(path, { mode: 0o700 });
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const marker = await lstat(path);
    return marker.isDirectory() && marker.uid === process.getuid() && (marker.mode & 0o077) === 0;
  }
}

async function selectHTTPSPort(preferred, serve, addresses, directory) {
  if (preferred !== null) {
    const port = validPort(preferred, "HTTPS");
    if (listenerOccupied(serve, port)) throw new Error(`Tailscale Serve HTTPS port ${port} is occupied`);
    if (!await reserveAppPort(directory, port))
      throw new Error(`HTTPS port ${port} is reserved for generated websites`);
    return port;
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    const { promise, resolve: ready, reject } = Promise.withResolvers();
    const server = createServer();
    server.once("error", reject);
    server.listen(0, addresses[0], () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : ready(port));
    });
    const port = await promise;
    if (!listenerOccupied(serve, port) && await reserveAppPort(directory, port)) return port;
  }
  throw new Error("Could not assign a free Tailscale HTTPS port");
}

async function tailnetCertificate(hostname, runtimeDir) {
  const directory = await mkdtemp(join(runtimeDir, ".tailscale-tls-"));
  const certFile = join(directory, "cert.pem");
  const keyFile = join(directory, "key.pem");
  try {
    await execute("tailscale", ["cert", "--min-validity=264h", `--cert-file=${certFile}`, `--key-file=${keyFile}`, hostname], {
      timeout: 30000, maxBuffer: 16384,
    });
    const [cert, key] = await Promise.all([readFile(certFile), readFile(keyFile)]);
    return { cert, key };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function removeSocketDirectory(lease) {
  const path = lease.socketDir;
  if (typeof path !== "string" || dirname(path) !== "/tmp" || !/^sg-demo-[a-zA-Z0-9]{6}$/.test(basename(path))) return;
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat?.isDirectory() && stat.uid === process.getuid()) rmSync(path, { recursive: true, force: true });
}

function checkedReusePath(path, directory = false) {
  const stat = lstatSync(path);
  if (realpathSync(path) !== path || stat.uid !== process.getuid() ||
      (directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) ||
      (stat.mode & 0o022) !== 0) {
    throw new Error(`Unsafe demo reuse ${directory ? "directory" : "file"}: ${path}`);
  }
  return stat;
}

function sourceStamp(stat) {
  return [stat.dev, stat.ino, stat.mode, stat.uid, stat.nlink, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
}

function readReuseSource(request, run) {
  if (request.reuseDemo === undefined) return undefined;
  if (typeof request.reuseDemo !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(request.reuseDemo)) throw new Error("Invalid demo reuse run ID");
  const root = request.config.demo.stateRoot;
  if (typeof root !== "string" || !isAbsolute(root) || resolve(root) !== root || /[\r\n\0]/.test(root)) throw new Error("Demo reuse requires a canonical absolute stateRoot");
  checkedReusePath(root, true);
  const sourceRun = join(root, request.reuseDemo);
  if (run === sourceRun || dirname(run) !== root) throw new Error("Demo reuse requires an independent run under the same demo stateRoot");
  checkedReusePath(run, true);
  const stamps = new Map();
  const check = (path, directory = false) => {
    const stat = checkedReusePath(path, directory);
    const stamp = sourceStamp(stat);
    if (stamps.has(path) && stamps.get(path).stamp !== stamp) throw new Error(`Demo reuse source changed during snapshot: ${path}`);
    stamps.set(path, { directory, stamp });
    return stat;
  };
  check(sourceRun, true);
  check(leasePath(sourceRun));
  const lease = readJSON(leasePath(sourceRun));
  if (!validUnit(lease.unit) || !["stopped", "expired", "failed"].includes(lease.status)) throw new Error("Demo reuse requires a stopped, expired or failed source demo lease");
  if (ownsActiveUnit(sourceRun, lease)) throw new Error("Cannot reuse an active demo");
  const runtimeDir = join(sourceRun, "demo");
  if (lease.runtimeDir !== runtimeDir) throw new Error("Demo reuse source runtimeDir must be its own run/demo directory");
  check(runtimeDir, true);
  const envPath = join(runtimeDir, "demo.env");
  if ((check(envPath).mode & 0o077) !== 0) throw new Error("Demo reuse environment must be private");
  const env = parseEnv(readFileSync(envPath, "utf8"));
  const database = join(runtimeDir, "slopgrid.sqlite");
  const outputs = join(runtimeDir, "outputs");
  if (env.DATABASE_PATH !== database || env.OUTPUTS_PATH !== outputs) throw new Error("Demo reuse cannot borrow database or outputs outside its own runtime");
  if (!/^[a-fA-F0-9]{64}$/.test(env.KEY_ENCRYPTION_SECRET ?? "")) throw new Error("Demo reuse source has an invalid encryption key");
  const cookieName = env.SESSION_COOKIE_NAME ?? "__Host-slopgrid";
  if (!/^__Host-[a-zA-Z0-9-]{1,180}$/.test(cookieName)) throw new Error("Demo reuse source has an invalid session cookie name");
  check(database);
  check(outputs, true);
  const sidecars = new Map();
  const journal = database + "-journal";
  if (lstatSync(journal, { throwIfNoEntry: false })) throw new Error("Demo reuse does not support a retained SQLite rollback journal");
  sidecars.set(journal, false);
  for (const suffix of ["-wal", "-shm"]) {
    const path = database + suffix;
    const stat = lstatSync(path, { throwIfNoEntry: false });
    sidecars.set(path, Boolean(stat));
    if (stat) check(path);
  }
  return { sourceRun, runtimeDir, database, outputs, key: env.KEY_ENCRYPTION_SECRET, cookieName, lease, stamps, sidecars, check };
}

function assertReuseSourceUnchanged(source) {
  if (ownsActiveUnit(source.sourceRun, source.lease)) throw new Error("Demo reuse source became active");
  for (const [path, { directory, stamp }] of source.stamps) {
    if (sourceStamp(checkedReusePath(path, directory)) !== stamp) throw new Error(`Demo reuse source changed during snapshot: ${path}`);
  }
  for (const [path, present] of source.sidecars) {
    if (Boolean(lstatSync(path, { throwIfNoEntry: false })) !== present) throw new Error(`Demo reuse SQLite sidecar changed during snapshot: ${path}`);
  }
}

function copyReuseOutputs(source, destination, from = source.outputs) {
  source.check(from, true);
  for (const name of readdirSync(from)) {
    const path = join(from, name);
    const target = join(destination, name);
    const stat = lstatSync(path);
    source.check(path, stat.isDirectory());
    if (stat.isDirectory()) {
      mkdirSync(target, { mode: 0o700 });
      copyReuseOutputs(source, target, path);
    } else {
      copyFileSync(path, target);
      chmodSync(target, 0o600);
    }
  }
}

function snapshotReuseDatabase(source, runtimeDir, buildPath) {
  const scratch = mkdtempSync(join(runtimeDir, ".reuse-sqlite-"));
  chmodSync(scratch, 0o700);
  try {
    const copied = join(scratch, "source.sqlite");
    copyFileSync(source.database, copied);
    chmodSync(copied, 0o600);
    if (source.sidecars.get(source.database + "-wal")) {
      copyFileSync(source.database + "-wal", copied + "-wal");
      chmodSync(copied + "-wal", 0o600);
    }
    const destination = join(runtimeDir, "slopgrid.sqlite");
    writeFileSync(destination, "", { mode: 0o600, flag: "wx" });
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    delete env.NODE_PATH;
    // Even readonly WAL connections can write shared memory. SQLite opens only the private scratch copy.
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval", `
      import { createRequire } from "node:module";
      import { join } from "node:path";
      const [build, source, destination] = process.argv.slice(1);
      const Database = createRequire(join(build, "package.json"))("better-sqlite3");
      const db = new Database(source, { readonly: true, fileMustExist: true });
      try { await db.backup(destination); } finally { db.close(); }
    `, buildPath, copied, destination], {
      env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300000, maxBuffer: 1024 * 1024,
    });
    if (result.error || result.status !== 0) throw new Error(`Demo reuse SQLite snapshot failed: ${result.error?.message ?? result.stderr?.trim() ?? result.signal ?? result.status}`);
    chmodSync(destination, 0o600);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function startDemo(request, run, build, github) {
  if (
    !github || typeof github !== "object" || Array.isArray(github) ||
    typeof github.clientId !== "string" || !github.clientId.trim() ||
    typeof github.clientSecret !== "string" || !github.clientSecret.trim()
  ) throw new Error("Demo requires staging GitHub client ID and secret");
  const config = request.config?.demo;
  if (request.target !== "demo") throw new Error("Demo runtime requires demo target");
  if (!config || typeof config.envFile !== "string" || !isAbsolute(config.envFile) || /[\r\n\0]/.test(config.envFile)) throw new Error("Demo needs an absolute private envFile");
  if (request.reuseDemo === undefined && request.skipDataCloning !== true && !config.stagingSource)
    throw new Error("Demo staging source is required; configure OPS_STAGING_APPLICATION_ROOT and OPS_STAGING_CONFIG or use --skip-data-cloning for empty storage");
  if (!isAbsolute(run) || !isAbsolute(build.path)) throw new Error("Demo run and build paths must be absolute");
  if (existsSync(leasePath(run))) throw new Error("Demo run already has a lease; use a fresh run");
  const source = readReuseSource(request, run);
  const unit = runUnit(run);
  const loadState = property(unit, "LoadState");
  if (loadState && loadState !== "not-found") throw new Error(`Demo service ${unit} already exists; use a fresh run`);
  if (invoke("loginctl", ["show-user", String(process.getuid()), "--property=Linger", "--value"]) !== "yes") throw new Error(`Demo needs current-user lingering to survive logout. Ask an administrator to enable lingering for ${process.env.USER ?? process.getuid()}`);
  const tailscale = JSON.parse(invoke("tailscale", ["status", "--json"]));
  const dnsName = tailscale.Self?.DNSName?.replace(/\.$/, "");
  if (typeof dnsName !== "string" || !/^[a-zA-Z0-9.-]+$/.test(dnsName) || dnsName.startsWith("-") || dnsName.includes("..")) throw new Error("Tailscale has no valid Self.DNSName for demo HTTPS");
  const addresses = invoke("tailscale", ["ip"]).split(/\s+/).filter(Boolean);
  if (!addresses.length || addresses.some((address) => !isIP(address)))
    throw new Error("Tailscale has no valid IP address for demo HTTPS");
  const serve = JSON.parse(invoke("tailscale", ["serve", "status", "--json"]));
  const directory = config.portDirectory;
  await mkdir(directory, { mode: 0o700, recursive: true });
  const directoryStat = await lstat(directory);
  if (!directoryStat.isDirectory() || directoryStat.uid !== process.getuid() || (directoryStat.mode & 0o077) !== 0)
    throw new Error("Demo HTTPS port reservations must use a private directory");
  for (const entry of readdirSync(config.stateRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const leaseFile = leasePath(join(config.stateRoot, entry.name));
    if (!existsSync(leaseFile)) continue;
    const { httpsPort } = readJSON(leaseFile);
    if (Number.isInteger(httpsPort) && httpsPort > 0 && httpsPort <= 65535)
      await reserveAppPort(directory, httpsPort);
  }
  const previousPort = source ? (new URL(source.lease.origin).port || 443) : null;
  const httpsPort = await selectHTTPSPort(config.httpsPort ?? previousPort, serve, addresses, directory);
  const origin = `https://${dnsName}${httpsPort === 443 ? "" : `:${httpsPort}`}`;
  mkdirSync(run, { recursive: true, mode: 0o700 });
  chmodSync(run, 0o700);
  const runtimeDir = join(run, "demo");
  const socketDir = mkdtempSync("/tmp/sg-demo-");
  chmodSync(socketDir, 0o700);
  const startedAt = new Date().toISOString();
  let lease = {
    status: "starting", unit, origin, httpsPort, port: 0, startedAt,
    expiresAt: new Date(Date.parse(startedAt) + durationSeconds * 1000).toISOString(),
    runtimeDir, socketDir, revision: request.revision,
    ...(source ? { reusedFrom: request.reuseDemo } : {}),
  };
  writeJSON(leasePath(run), lease);
  try {
    let key;
    if (source) {
      mkdirSync(runtimeDir, { mode: 0o700 });
      mkdirSync(join(runtimeDir, "outputs"), { mode: 0o700 });
      snapshotReuseDatabase(source, runtimeDir, build.path);
      copyReuseOutputs(source, join(runtimeDir, "outputs"));
      assertReuseSourceUnchanged(source);
      key = source.key;
    } else {
      const { prepareDemoSeed, initializeEmptyDemoSeed } = await import("./demo-seed.mjs");
      const seed = request.skipDataCloning === true
        ? await initializeEmptyDemoSeed({ buildPath: build.path, runtimeDir })
        : await prepareDemoSeed({ source: config.stagingSource, buildPath: build.path, runtimeDir });
      key = seed.key;
      lease = {
        ...lease,
        seed: seed.kind === "imported"
          ? { kind: "imported" }
          : { kind: "skipped", reason: seed.reason },
      };
      writeJSON(leasePath(run), lease);
    }
    mkdirSync(join(runtimeDir, "tmp"), { mode: 0o700 });
    cpSync(join(build.path, "dist"), join(runtimeDir, "frontend"), { recursive: true, errorOnExist: true, force: false });
    const env = {
      GITHUB_CLIENT_ID: github.clientId.trim(), GITHUB_CLIENT_SECRET: github.clientSecret.trim(),
      NODE_ENV: "production", PORT: "0", BIND_ADDRESS: "127.0.0.1", APP_ORIGIN: origin,
      DEMO_TAILNET_OUTPUTS: "1", OUTPUT_DOMAIN: outputSuffix,
      DATABASE_PATH: join(runtimeDir, "slopgrid.sqlite"), OUTPUTS_PATH: join(runtimeDir, "outputs"),
      GENERATION_SOCKET: join(socketDir, "generation.sock"), FRONTEND_PATH: join(runtimeDir, "frontend"),
      KEY_ENCRYPTION_SECRET: key, TMPDIR: join(runtimeDir, "tmp"),
      SESSION_COOKIE_NAME: source && source.lease.origin === origin ? source.cookieName : `__Host-slopgrid-demo-${basename(run)}`,
    };
    writeFileSync(join(runtimeDir, "demo.env"), Object.entries(env).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n", { mode: 0o600 });
    writeJSON(join(runtimeDir, "runtime.json"), { buildPath: build.path, env, addresses, directory });
    mkdirSync(join(run, "tools"), { mode: 0o700 });
    copyFileSync(modulePath, join(run, "tools/demo.mjs"));
    copyFileSync(outputRouterPath, join(run, "tools/demo-output-router.mjs"));
    writeFileSync(join(run, "demo.log"), "", { mode: 0o600, flag: "wx" });
    if (source) assertReuseSourceUnchanged(source);
    invoke("systemd-run", demoServiceArguments({ runPath: run }));
    const deadline = Date.now() + startupMilliseconds + 10000;
    while (Date.now() < deadline) {
      lease = readJSON(leasePath(run));
      if (lease.status === "running") {
        process.stdout.write(`Demo ${lease.origin}\nExpires ${lease.expiresAt}\nService ${lease.unit}\nLog ${join(run, "demo.log")}\n`);
        return lease;
      }
      if (["failed", "expired", "stopped"].includes(lease.status)) throw new Error(lease.error ?? `Demo startup ${lease.status}; see ${join(run, "demo.log")}`);
      await delay(50);
    }
    throw new Error(`Demo startup exceeded ${startupMilliseconds / 1000}s; see ${join(run, "demo.log")}`);
  } catch (error) {
    lease = readJSON(leasePath(run));
    if (ownsActiveUnit(run, lease)) {
      writeJSON(leasePath(run), { ...lease, error: error.message });
      invoke("systemctl", ["--user", "stop", unit]);
    } else if (["starting", "running"].includes(lease.status)) {
      removeSocketDirectory(lease);
      writeJSON(leasePath(run), { ...lease, status: "failed", stoppedAt: new Date().toISOString(), error: error.message });
    }
    throw error;
  }
}

function probeHTTPS(origin, output = false) {
  return new Promise((resolveProbe, reject) => {
    const request = get(origin, { timeout: 2000, headers: { accept: "text/html" } }, (response) => {
      const status = response.statusCode;
      response.resume();
      response.once("error", reject);
      response.once("end", () => {
        const ready = output
          ? status === 404 && response.headers["cache-control"] === "no-store"
          : status === 200 && response.headers["content-type"]?.includes("text/html");
        if (!ready) reject(new Error(`Demo HTTPS ${output ? "website" : "app"} probe failed (${status})`));
        else resolveProbe();
      });
    });
    request.once("timeout", () => request.destroy(new Error("Demo HTTPS probe timed out")));
    request.once("error", reject);
  });
}

async function runDemo(run) {
  let lease = readJSON(leasePath(run));
  const { buildPath, env, addresses, directory } = readJSON(join(lease.runtimeDir, "runtime.json"));
  const startedAt = new Date().toISOString();
  lease = { ...lease, invocationId: process.env.INVOCATION_ID, startedAt, expiresAt: new Date(Date.parse(startedAt) + durationSeconds * 1000).toISOString() };
  writeJSON(leasePath(run), lease);
  const children = [];
  let websites;
  let stopping = false;
  let rejectFailure;
  const failure = new Promise((_resolve, reject) => { rejectFailure = reject; });
  failure.catch(() => {});
  const fail = (error) => rejectFailure(error);
  const timeout = setTimeout(() => fail(new Error(`Demo startup exceeded ${startupMilliseconds / 1000}s`)), startupMilliseconds);
  const wait = (promise) => Promise.race([promise, failure]);
  const terminate = () => fail(new Error("Demo supervisor was interrupted"));
  process.once("SIGTERM", terminate);
  process.once("SIGINT", terminate);
  function launch(name, program, args, options = {}) {
    const child = spawn(program, args, { cwd: buildPath, stdio: ["ignore", "pipe", "inherit"], ...options });
    children.push(child);
    child.stdout.pipe(process.stdout);
    child.once("error", (error) => fail(new Error(`Demo ${name} failed: ${error.message}`)));
    child.once("exit", (code, signal) => { if (!stopping) fail(new Error(`Demo ${name} exited (${signal ?? code})`)); });
    return child;
  }
  const inherited = Object.fromEntries(["PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TZ"].filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]]));
  const engineKeys = ["NODE_ENV", "DATABASE_PATH", "OUTPUTS_PATH", "GENERATION_SOCKET", "KEY_ENCRYPTION_SECRET", "TMPDIR"];
  try {
    const engineEnv = { ...inherited, ...Object.fromEntries(engineKeys.map((key) => [key, env[key]])) };
    const engine = launch("engine", process.execPath, ["--import", "tsx", "server/engine.ts"], { env: engineEnv });
    await wait(new Promise((resolveReady) => {
      let output = "";
      engine.stdout.on("data", (chunk) => {
        output = (output + chunk.toString()).slice(-4096);
        if (/(?:^|\n)Generation engine ready\r?\n/.test(output)) resolveReady();
      });
    }));
    const web = launch("web", process.execPath, ["--import", "tsx", "server/index.ts"], { env: { ...inherited, ...env }, stdio: ["ignore", "pipe", "inherit", "ipc"] });
    await wait(new Promise((resolveReady, reject) => {
      web.on("message", (message) => {
        if (message?.type !== "ready") return;
        if (message.demoTailnetOutputs !== true) {
          reject(new Error("Candidate does not support Tailnet website hosting"));
          return;
        }
        if (!Number.isInteger(message.port) || message.port < 1 || message.port > 65535) {
          reject(new Error("Demo web ready message has the wrong port"));
        } else {
          lease = { ...lease, port: message.port };
          writeJSON(leasePath(run), lease);
          resolveReady();
        }
      });
    }));
    const { hostname } = new URL(lease.origin);
    const tls = await wait(tailnetCertificate(hostname, lease.runtimeDir));
    const serve = JSON.parse(invoke("tailscale", ["serve", "status", "--json"]));
    const excludedPorts = new Set([lease.httpsPort]);
    function reserveServePorts(entry) {
      for (const port of Object.keys(entry.TCP ?? {})) excludedPorts.add(Number(port));
      for (const child of Object.values(entry.Foreground ?? {})) reserveServePorts(child);
    }
    reserveServePorts(serve);
    websites = createDemoOutputRouter({
      ...tls, hostname, addresses, backendPort: lease.port, outputSuffix,
      directory, excludedPorts,
    });
    web.on("message", async (message) => {
      if (message?.type !== "demo-output-origin") return;
      const { cellId } = message;
      try {
        const origin = await websites.origin(cellId);
        if (web.connected) web.send({ type: message.type, cellId, origin });
      } catch {
        if (web.connected) web.send({ type: message.type, cellId, error: "Could not open a Tailnet website origin." });
      }
    });
    const preview = await wait(websites.origin("0".repeat(48)));
    await wait(probeHTTPS(preview, true));
    launch("Serve", "tailscale", ["serve", `--https=${lease.httpsPort}`, `http://127.0.0.1:${lease.port}`]);
    while (true) {
      try { await wait(probeHTTPS(lease.origin)); break; }
      catch (error) {
        if (!["ECONNREFUSED", "ECONNRESET", "EAI_AGAIN"].includes(error.code)) throw error;
        await wait(delay(100));
      }
    }
    await wait(Promise.resolve());
    clearTimeout(timeout);
    lease = { ...lease, status: "running" };
    writeJSON(leasePath(run), lease);
    process.stdout.write(`Demo ready ${lease.origin}\n`);
    await failure;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    writeJSON(leasePath(run), { ...lease, error: error.message });
    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    stopping = true;
    await Promise.all(children.map(async (child) => {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, "exit").catch(() => {});
      child.kill("SIGKILL");
      await exited;
    }));
    await websites?.close();
    process.off("SIGTERM", terminate);
    process.off("SIGINT", terminate);
  }
}

function finalizeDemo(run) {
  const lease = readJSON(leasePath(run));
  if (lease.invocationId && process.env.INVOCATION_ID && lease.invocationId !== process.env.INVOCATION_ID) return;
  removeSocketDirectory(lease);
  const result = process.env.SERVICE_RESULT;
  const status = result === "timeout" ? "expired" : lease.error || result !== "success" ? "failed" : "stopped";
  writeJSON(leasePath(run), { ...lease, status, stoppedAt: new Date().toISOString() });
}

if (process.argv[1] && resolve(process.argv[1]) === modulePath) {
  const [action, run, ...extra] = process.argv.slice(2);
  if (!run || !isAbsolute(run) || extra.length || !["runtime", "finalize"].includes(action)) throw new Error("Internal demo invocation requires runtime|finalize and an absolute run path");
  if (action === "runtime") await runDemo(run);
  else finalizeDemo(run);
}
