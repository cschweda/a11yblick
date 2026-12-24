import { createServer, request as httpRequest } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import { connect } from "node:net";
import type { Socket } from "node:net";
import type { Duplex } from "node:stream";
import { Refused, vet } from "@a11yblick/net-policy";
import type { Policy } from "@a11yblick/net-policy";
import config from "../../../a11yblick.config.ts";

// The egress proxy (design §10.1). The worker runs other sites' JavaScript in
// Chromium on your server; this is the worker's only way out, and it decides
// where a connection may go. For every connection, including redirects,
// subresources and WebSockets (each is a new connection to here):
//
//   1. it resolves the name itself,
//   2. refuses private, loopback, link-local, carrier-grade NAT and metadata
//      addresses,
//   3. connects to the address it checked, not to the name,
//   4. writes one log line.
//
// It never reads or changes what passes through it, and holds no secrets.

export interface ProxyOptions extends Policy {
  port?: number;
  /** address to listen on (default: all interfaces of the container) */
  host?: string;
  /** one JSON line per decision */
  log?: (entry: LogEntry) => void;
  connectTimeoutMs?: number;
  /** a tunnel with no traffic for this long is closed */
  idleTimeoutMs?: number;
  /** connections open at once, at most */
  maxConnections?: number;
  /** for tests: how the upstream socket is opened */
  connect?: typeof connect;
}

export interface LogEntry {
  at: string;
  decision: "allowed" | "blocked" | "error";
  method: string;
  host: string;
  port: number;
  /** the address connected to, when allowed */
  address?: string;
  reason?: string;
}

export interface RunningProxy {
  port: number;
  url: string;
  /** connections in hand right now */
  connections(): number;
  close(): Promise<void>;
}

function target(authority: string, defaultPort: number): { host: string; port: number } | null {
  const match = /^(\[[0-9a-f:.]+\]|[^:\s/]+)(?::(\d{1,5}))?$/i.exec(authority.trim());
  if (!match) return null;
  return { host: match[1]!, port: match[2] ? Number(match[2]) : defaultPort };
}

export async function startProxy(options: ProxyOptions = {}): Promise<RunningProxy> {
  const log = options.log ?? ((entry) => process.stdout.write(JSON.stringify(entry) + "\n"));
  const connectTimeoutMs = options.connectTimeoutMs ?? 10_000;
  const idleTimeoutMs = options.idleTimeoutMs ?? 120_000;
  const maxConnections = options.maxConnections ?? config.egressConnections.total;
  const policy: Policy = { ...(options.ports ? { ports: options.ports } : {}), ...(options.allow ? { allow: options.allow } : {}), ...(options.resolve ? { resolve: options.resolve } : {}) };
  const open = new Set<Duplex>();
  const entry = (decision: LogEntry["decision"], method: string, host: string, port: number, extra: Partial<LogEntry> = {}) => log({ at: new Date().toISOString(), decision, method, host, port, ...extra });

  // Connections in hand, counted from the moment one is asked for (before
  // its name is looked up), so a burst cannot get past the limit while
  // lookups are in flight.
  let held = 0;

  /** A socket to the checked address of `host:port`, or the reason there is none. */
  const dial = async (method: string, host: string, port: number): Promise<Socket | { status: number; reason: string }> => {
    if (held >= maxConnections) {
      entry("blocked", method, host, port, { reason: "too many connections" });
      return { status: 503, reason: "too many connections" };
    }
    held++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        held--;
      }
    };
    let vetted;
    let slow: NodeJS.Timeout | undefined;
    try {
      // A lookup has no time limit of its own; one that takes longer than a
      // connection may gives its slot back.
      vetted = await Promise.race([vet(host, port, policy), new Promise<never>((_, reject) => (slow = setTimeout(() => reject(new Refused("unresolvable", "the name lookup timed out")), connectTimeoutMs)))]);
    } catch (error) {
      release();
      const reason = error instanceof Error ? error.message : "could not be checked";
      entry("blocked", method, host, port, { reason });
      return { status: 403, reason };
    } finally {
      clearTimeout(slow);
    }
    return new Promise((resolve) => {
      // The address, not the name: no second resolution.
      const upstream = (options.connect ?? connect)({ host: vetted.address, port, family: vetted.family, timeout: connectTimeoutMs });
      // The slot is given back when the socket is gone, however that happens.
      upstream.once("close", release);
      let connected = false;
      upstream.once("connect", () => {
        connected = true;
        upstream.setTimeout(idleTimeoutMs);
        entry("allowed", method, host, port, { address: vetted.address });
        resolve(upstream);
      });
      upstream.once("timeout", () => upstream.destroy(new Error("timed out")));
      upstream.on("error", (error) => {
        if (connected) return;
        entry("error", method, host, port, { address: vetted.address, reason: error.message });
        resolve({ status: 502, reason: "could not connect" });
      });
    });
  };

  /** One connection's failure is that connection's: it never ends the process. */
  const guarded = (work: () => Promise<void>, onFailure: () => void) => {
    work().catch((error: unknown) => {
      entry("error", "-", "-", 0, { reason: `handler failed: ${error instanceof Error ? error.message : String(error)}` });
      try {
        onFailure();
      } catch {
        // nothing left to tell
      }
    });
  };

  const track = (...streams: Duplex[]) => {
    for (const stream of streams) {
      if (stream.destroyed) continue;
      open.add(stream);
      stream.once("close", () => open.delete(stream));
    }
  };

  const server: Server = createServer((request, response) => {
    // Plain HTTP through a proxy arrives with an absolute URL.
    guarded(
      async () => {
        let url: URL;
        try {
          url = new URL(request.url ?? "");
          if (url.protocol !== "http:") throw new Error("not http");
        } catch {
          response.writeHead(400, { "content-type": "text/plain" }).end("a11yblick egress proxy: absolute http URL expected\n");
          return;
        }
        const port = url.port ? Number(url.port) : 80;
        const upstream = await dial(request.method ?? "GET", url.hostname, port);
        if (!("write" in upstream)) {
          response.writeHead(upstream.status, { "content-type": "text/plain", "x-a11yblick-egress": "blocked" }).end(`a11yblick egress proxy: ${upstream.reason}\n`);
          return;
        }
        // The client may have gone while the name was being checked.
        if (response.destroyed || request.destroyed) {
          upstream.destroy();
          return;
        }
        track(upstream);
        response.once("close", () => upstream.destroy());
        const fail = () => {
          upstream.destroy();
          if (!response.headersSent) response.writeHead(502, { "content-type": "text/plain" });
          response.end();
        };
        const headers = { ...request.headers };
        delete headers["proxy-connection"];
        delete headers["proxy-authorization"];
        const forward = httpRequest({ createConnection: () => upstream, method: request.method, path: `${url.pathname}${url.search}`, headers, setHost: false }, (answer) => {
          // What the other end sends is not trusted to be well formed: a
          // status or a header Node will not write is a bad gateway, not a
          // crash.
          try {
            const status = answer.statusCode ?? 0;
            if (!Number.isInteger(status) || status < 200 || status > 999) throw new Error("bad status");
            response.writeHead(status, answer.headers);
          } catch {
            answer.destroy();
            fail();
            return;
          }
          answer.on("error", () => response.destroy());
          answer.pipe(response);
        });
        forward.on("error", fail);
        request.pipe(forward);
      },
      () => response.destroy(),
    );
  });

  /** Join a client and an upstream socket until either ends. */
  const join = (client: Socket, upstream: Socket) => {
    track(upstream, client);
    client.setTimeout(idleTimeoutMs, () => client.destroy());
    upstream.on("error", () => client.destroy());
    upstream.on("close", () => client.destroy());
    client.on("close", () => upstream.destroy());
  };

  // HTTPS and WebSockets: a tunnel to the checked address.
  server.on("connect", (request: IncomingMessage, client: Socket, head: Buffer) => {
    client.on("error", () => {});
    guarded(
      async () => {
        const to = target(request.url ?? "", 443);
        if (!to) {
          client.end("HTTP/1.1 400 Bad Request\r\n\r\n");
          return;
        }
        const upstream = await dial("CONNECT", to.host, to.port);
        if (!("write" in upstream)) {
          client.end(`HTTP/1.1 ${upstream.status} ${upstream.status === 403 ? "Forbidden" : "Bad Gateway"}\r\nx-a11yblick-egress: blocked\r\ncontent-type: text/plain\r\n\r\na11yblick egress proxy: ${upstream.reason}\n`);
          return;
        }
        if (client.destroyed) {
          upstream.destroy();
          return;
        }
        join(client, upstream);
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      },
      () => client.destroy(),
    );
  });

  // A WebSocket over plain HTTP asks for an upgrade with an absolute URL.
  server.on("upgrade", (request: IncomingMessage, client: Socket, head: Buffer) => {
    client.on("error", () => {});
    guarded(
      async () => {
        let url: URL;
        try {
          url = new URL(request.url ?? "");
          if (url.protocol !== "http:") throw new Error("not http");
        } catch {
          client.end("HTTP/1.1 400 Bad Request\r\n\r\n");
          return;
        }
        const port = url.port ? Number(url.port) : 80;
        const upstream = await dial("UPGRADE", url.hostname, port);
        if (!("write" in upstream)) {
          client.end(`HTTP/1.1 ${upstream.status} Forbidden\r\nx-a11yblick-egress: blocked\r\n\r\n`);
          return;
        }
        if (client.destroyed) {
          upstream.destroy();
          return;
        }
        join(client, upstream);
        const lines = [`${request.method} ${url.pathname}${url.search} HTTP/1.1`];
        for (let i = 0; i < request.rawHeaders.length; i += 2) {
          if (/^proxy-/i.test(request.rawHeaders[i]!)) continue;
          lines.push(`${request.rawHeaders[i]}: ${request.rawHeaders[i + 1]}`);
        }
        upstream.write(lines.join("\r\n") + "\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      },
      () => client.destroy(),
    );
  });

  server.on("clientError", (_error, socket) => socket.destroy());
  await new Promise<void>((resolve) => server.listen(options.port ?? 3128, options.host ?? "0.0.0.0", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : (options.port ?? 3128);
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    connections: () => held,
    close: () =>
      new Promise<void>((resolve) => {
        for (const stream of open) stream.destroy();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
