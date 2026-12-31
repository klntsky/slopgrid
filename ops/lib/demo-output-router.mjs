import { lstat, mkdir, open } from "node:fs/promises";
import { request } from "node:http";
import { createServer } from "node:https";
import { isIP } from "node:net";
import { join } from "node:path";
import { pipeline } from "node:stream";
import { createSecureContext } from "node:tls";

const cellPattern = /^[a-f0-9]{48}$/;
const allocationAttempts = 64;
const hopHeaders = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade",
]);

async function prepareReservations(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) {
    throw new Error("Demo output port reservations must use a private directory owned by the current user");
  }
}

function listen(server, host, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host, port, ipv6Only: isIP(host) === 6 }, () => {
      server.off("error", reject);
      resolve(server.address().port);
    });
  });
}

async function closeListeners({ servers, sockets }) {
  const closed = servers.map((server) => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  for (const socket of sockets) socket.destroy();
  await Promise.all(closed);
}

function endToEnd(headers) {
  const connection = headers.connection?.toLowerCase().split(",").map((name) => name.trim());
  const result = Object.create(null);
  for (const name in headers) {
    if (!hopHeaders.has(name) && !connection?.includes(name)) result[name] = headers[name];
  }
  return result;
}

function rejectRequest(res, status, headers) {
  res.writeHead(status, { "cache-control": "no-store", ...headers }).end();
}

function forward(req, res, backendPort, internalHost, cookiePrefix) {
  const headers = endToEnd(req.headers);
  const cookie = headers.cookie?.split(";")
    .map((part) => part.trim()).find((part) => part.startsWith(cookiePrefix));
  for (const name in headers) {
    if (name.startsWith("x-forwarded-")) delete headers[name];
  }
  delete headers.authorization;
  delete headers["content-length"];
  delete headers.cookie;
  delete headers.expect;
  delete headers.forwarded;
  delete headers["set-cookie"];
  if (cookie) headers.cookie = cookie;
  headers.host = internalHost;
  headers["x-forwarded-for"] = req.socket.remoteAddress;
  headers["x-forwarded-proto"] = "https";

  const upstream = request({
    hostname: "127.0.0.1", port: backendPort, method: req.method, path: req.url, headers,
  }, (response) => {
    const headers = endToEnd(response.headers);
    const cookies = headers["set-cookie"]?.filter((value) => value.startsWith(cookiePrefix));
    if (cookies?.length) headers["set-cookie"] = cookies;
    else delete headers["set-cookie"];
    headers["origin-agent-cluster"] = "?1";
    headers["permissions-policy"] = "document-domain=()";
    res.writeHead(response.statusCode, headers);
    pipeline(response, res, () => {});
  });
  upstream.on("error", () => {
    if (res.headersSent) res.destroy();
    else rejectRequest(res, 502);
  });
  res.once("close", () => {
    if (!res.writableFinished) upstream.destroy();
  });
  upstream.end();
}

export function createDemoOutputRouter({
  hostname, addresses, directory, backendPort, outputSuffix, cert, key, excludedPorts = new Set(),
}) {
  const families = addresses.map(isIP);
  if (addresses.length !== 2 || !families.includes(4) || !families.includes(6) ||
      addresses.some((address, i) => families[i] === 4 ? address === "0.0.0.0" : new URL(`http://[${address}]`).hostname === "[::]")) {
    throw new Error("Demo outputs need explicit IPv4 and IPv6 listener addresses");
  }
  const publicHost = new URL(`https://${hostname.toLowerCase()}`);
  if (publicHost.hostname !== hostname.toLowerCase()) throw new Error("Invalid demo output hostname");
  const context = createSecureContext({ cert, key });
  const tlsOptions = { cert, key, SNICallback: (_hostname, callback) => callback(null, context) };
  const cells = new Map();
  let reservations;
  let closing;

  async function allocate(cellId) {
    await (reservations ??= prepareReservations(directory).catch((error) => {
      reservations = undefined;
      throw error;
    }));
    const internalHost = `${cellId}${outputSuffix}`;
    const cookiePrefix = `__Host-slopgrid-output-${cellId}=`;
    allocation: for (let attempt = 0; attempt < allocationAttempts && !closing; ++attempt) {
      const lease = { authority: undefined, servers: [], sockets: new Set() };
      let port = 0;
      try {
        for (const host of addresses) {
          const server = createServer(tlsOptions, (req, res) => {
            if (!lease.authority || req.headersDistinct.host?.length !== 1 ||
                req.headers.host.toLowerCase() !== lease.authority) return rejectRequest(res, 421);
            if (req.method !== "GET" && req.method !== "HEAD") {
              return rejectRequest(res, 405, { allow: "GET, HEAD" });
            }
            if (!req.url.startsWith("/")) return rejectRequest(res, 400);
            if (req.headers["service-worker"]?.toLowerCase() === "script") return rejectRequest(res, 403);
            forward(req, res, backendPort, internalHost, cookiePrefix);
          });
          server.on("connection", (socket) => {
            lease.sockets.add(socket);
            socket.once("close", () => lease.sockets.delete(socket));
          });
          port = await listen(server, host, port);
          lease.servers.push(server);
          if (excludedPorts.has(port)) continue allocation;
        }
        const marker = await open(join(directory, String(port)), "wx", 0o600);
        await marker.close();
        if (closing) break;
        lease.authority = port === 443 ? publicHost.hostname : `${publicHost.hostname}:${port}`;
        return lease;
      } catch (error) {
        if (error.code !== "EADDRINUSE" && error.code !== "EEXIST") throw error;
      } finally {
        if (!lease.authority) await closeListeners(lease);
      }
    }
    if (closing) throw new Error("Demo output router is closed");
    throw new Error("No unreserved demo output port could be allocated");
  }

  return {
    async origin(cellId) {
      if (closing) throw new Error("Demo output router is closed");
      if (typeof cellId !== "string" || !cellPattern.test(cellId)) throw new Error("Invalid output identifier");
      let cell = cells.get(cellId);
      if (!cell) {
        cell = allocate(cellId).catch((error) => {
          cells.delete(cellId);
          throw error;
        });
        cells.set(cellId, cell);
      }
      const { authority } = await cell;
      if (closing) throw new Error("Demo output router is closed");
      return `https://${authority}`;
    },
    close() {
      return closing ??= Promise.all(Array.from(cells.values(), async (cell) => {
        const lease = await cell.catch(() => undefined);
        if (lease) await closeListeners(lease);
      })).then(() => cells.clear());
    },
  };
}
