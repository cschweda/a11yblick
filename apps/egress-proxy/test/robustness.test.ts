import { createServer as createTcpServer, connect } from "node:net";
import type { AddressInfo, Server as TcpServer } from "node:net";
import { describe, expect, it } from "vitest";
import { startProxy } from "../src/proxy.ts";
import type { LogEntry } from "../src/proxy.ts";

// The proxy faces whatever a scanned page's servers choose to send, and
// whatever a hostile page makes the browser ask for. Neither may stop it.

/** A server that answers every connection with these exact bytes. */
async function rawServer(bytes: string): Promise<{ port: number; server: TcpServer }> {
  const server = createTcpServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", () => socket.end(bytes));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, server };
}

/** Send one request line to the proxy and collect what comes back. */
function ask(proxyPort: number, request: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(proxyPort, "127.0.0.1", () => socket.write(request));
    let data = "";
    socket.on("data", (chunk) => (data += String(chunk)));
    socket.on("close", () => resolve(data));
    socket.on("error", () => resolve(data));
    setTimeout(() => socket.destroy(), 1500);
  });
}

describe("the egress proxy stays up", () => {
  it("answers a malformed upstream response with a bad gateway, and keeps serving", async () => {
    const odd = await rawServer("HTTP/1.1 99 Odd\r\ncontent-length: 0\r\n\r\n");
    const fine = await rawServer("HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok");
    const log: LogEntry[] = [];
    const proxy = await startProxy({ port: 0, host: "127.0.0.1", allow: [`upstream.test:${odd.port}`, `upstream.test:${fine.port}`], resolve: async () => ["127.0.0.1"], log: (e) => log.push(e) });
    try {
      const bad = await ask(proxy.port, `GET http://upstream.test:${odd.port}/ HTTP/1.1\r\nHost: upstream.test:${odd.port}\r\nConnection: close\r\n\r\n`);
      expect(bad.startsWith("HTTP/1.1 502") || bad === "").toBe(true);
      // Garbage that is not HTTP at all.
      const junk = await rawServer("\u0000\u0001 not http \r\n\r\n");
      const proxied = await ask(proxy.port, `GET http://upstream.test:${junk.port}/ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
      expect(proxied).not.toMatch(/^HTTP\/1\.1 200/);
      junk.server.close();
      // Still alive and correct afterwards.
      const good = await ask(proxy.port, `GET http://upstream.test:${fine.port}/ HTTP/1.1\r\nHost: upstream.test:${fine.port}\r\nConnection: close\r\n\r\n`);
      expect(good).toMatch(/^HTTP\/1\.1 200/);
      expect(good.endsWith("ok")).toBe(true);
    } finally {
      await proxy.close();
      odd.server.close();
      fine.server.close();
    }
  });

  it("holds its connection limit while names are still being looked up", async () => {
    let lookups = 0;
    let letGo: () => void = () => {};
    const gate = new Promise<void>((resolve) => (letGo = resolve));
    const log: LogEntry[] = [];
    const proxy = await startProxy({
      port: 0,
      host: "127.0.0.1",
      maxConnections: 5,
      log: (e) => log.push(e),
      resolve: async () => {
        lookups++;
        await gate; // every lookup hangs until released
        return ["10.0.0.1"];
      },
    });
    try {
      const asks = Array.from({ length: 40 }, (_, i) => ask(proxy.port, `CONNECT slow-${i}.test:443 HTTP/1.1\r\nHost: slow-${i}.test:443\r\n\r\n`));
      await new Promise((resolve) => setTimeout(resolve, 400));
      // Only as many lookups as the limit were ever started; the rest were turned away at once.
      expect(lookups).toBe(5);
      expect(proxy.connections()).toBe(5);
      expect(log.filter((e) => e.reason === "too many connections")).toHaveLength(35);
      letGo();
      const answers = await Promise.all(asks);
      expect(answers.filter((a) => a.startsWith("HTTP/1.1 503"))).toHaveLength(35);
      expect(answers.filter((a) => a.startsWith("HTTP/1.1 403"))).toHaveLength(5);
      // Every slot came back.
      expect(proxy.connections()).toBe(0);
    } finally {
      await proxy.close();
    }
  });

  it("gives a slot back when a lookup never ends", async () => {
    const log: LogEntry[] = [];
    const proxy = await startProxy({ port: 0, host: "127.0.0.1", maxConnections: 1, connectTimeoutMs: 200, log: (e) => log.push(e), resolve: () => new Promise(() => {}) });
    try {
      for (const method of ["CONNECT never.test:443", "GET http://never.test/"]) {
        const answer = await ask(proxy.port, `${method} HTTP/1.1\r\nHost: never.test\r\nConnection: close\r\n\r\n`);
        expect(answer).toMatch(/^HTTP\/1\.1 403/);
        expect(proxy.connections()).toBe(0);
      }
      expect(log.map((e) => e.reason).join()).toContain("the name lookup timed out");
    } finally {
      await proxy.close();
    }
  });

  it("gives a slot back when the client leaves before the lookup ends", async () => {
    let letGo: () => void = () => {};
    const gate = new Promise<void>((resolve) => (letGo = resolve));
    const fine = await rawServer("HTTP/1.1 200 OK\r\ncontent-length: 0\r\n\r\n");
    const proxy = await startProxy({ port: 0, host: "127.0.0.1", maxConnections: 2, allow: [`gone.test:${fine.port}`], ports: [fine.port], log: () => {}, resolve: async () => (await gate, ["127.0.0.1"]) });
    try {
      const socket = connect(proxy.port, "127.0.0.1", () => socket.write(`CONNECT gone.test:${fine.port} HTTP/1.1\r\nHost: gone.test\r\n\r\n`));
      socket.on("error", () => {});
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(proxy.connections()).toBe(1);
      socket.destroy();
      await new Promise((resolve) => setTimeout(resolve, 100));
      letGo();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(proxy.connections()).toBe(0);
    } finally {
      await proxy.close();
      fine.server.close();
    }
  });
});
