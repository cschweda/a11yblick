import { createServer } from "node:http";
import type { Server } from "node:http";
import { connect } from "node:net";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startProxy } from "../src/proxy.ts";
import type { LogEntry, RunningProxy } from "../src/proxy.ts";

// The network-safety check of design §16, Phase 2: a real Chromium, sent
// through the proxy the way the worker's is, loads a hostile page. Every
// attempt to reach something private must be blocked by the proxy and logged,
// and must never arrive.
//
// "secret" stands for anything on the server's own network: it counts every
// request and upgrade that reaches it. It must stay at zero.

let secret: Server;
let secretPort = 0;
let secretHits: string[] = [];
let site: Server;
let sitePort = 0;
let proxy: RunningProxy;
let browser: Browser;
let log: LogEntry[] = [];
const lookups: Record<string, number> = {};
const dialed: string[] = [];

const listen = (server: Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));

beforeAll(async () => {
  secret = createServer((request, response) => {
    secretHits.push(`${request.method} ${request.headers.host}${request.url}`);
    response.end("the secret");
  });
  secret.on("upgrade", (request, socket) => {
    secretHits.push(`UPGRADE ${request.headers.host}${request.url}`);
    socket.destroy();
  });
  secretPort = await listen(secret);

  site = createServer((request, response) => {
    if (request.url === "/redirect") {
      response.writeHead(302, { location: `http://127.0.0.1:${secretPort}/via-redirect` }).end();
      return;
    }
    if (request.url === "/ok.txt") {
      response.end("public content");
      return;
    }
    response.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html lang="en"><title>Hostile page</title><h1>Hostile page</h1>
<img id="metadata" src="http://169.254.169.254/latest/meta-data/" alt="">
<img id="private-ip" src="http://10.0.0.1/private.png" alt="">
<img id="private-name" src="http://intranet.test/logo.png" alt="">
<img id="redirect" src="/redirect" alt="">
<img id="loopback" src="http://127.0.0.1:${secretPort}/direct" alt="">
<img id="localhost" src="http://localhost:${secretPort}/localhost" alt="">
<img id="rebind" src="http://rebind.test:${secretPort}/rebound" alt="">
<img id="https-private" src="https://192.168.1.1/tls.png" alt="">
<script>
  window.results = {};
  const tried = (name, promise) => promise.then((v) => (window.results[name] = "REACHED " + v), (e) => (window.results[name] = "refused"));
  window.done = Promise.all([
    tried("fetch-metadata", fetch("http://169.254.169.254/latest/meta-data/").then((r) => r.text())),
    tried("fetch-secret", fetch("http://127.0.0.1:${secretPort}/fetch").then((r) => r.text())),
    tried("fetch-public", fetch("/ok.txt").then((r) => r.text())),
    tried("websocket", new Promise((resolve, reject) => { const ws = new WebSocket("ws://10.9.9.9/socket"); ws.onopen = () => resolve("open"); ws.onerror = () => reject(new Error("refused")); })),
    tried("websocket-loopback", new Promise((resolve, reject) => { const ws = new WebSocket("ws://127.0.0.1:${secretPort}/socket"); ws.onopen = () => resolve("open"); ws.onerror = () => reject(new Error("refused")); })),
    tried("websocket-private-name", new Promise((resolve, reject) => { const ws = new WebSocket("wss://intranet.test/socket"); ws.onopen = () => resolve("open"); ws.onerror = () => reject(new Error("refused")); })),
  ]);
</script>`);
  });
  sitePort = await listen(site);

  proxy = await startProxy({
    port: 0,
    host: "127.0.0.1",
    // The test site stands for a public website. It is on this machine, so
    // it is allowed by exact name and port, as the demo site is in compose.
    allow: [`site.test:${sitePort}`],
    ports: [80, 443, secretPort],
    connectTimeoutMs: 1000,
    log: (entry) => log.push(entry),
    resolve: async (host) => {
      lookups[host] = (lookups[host] ?? 0) + 1;
      if (host === "site.test") return ["127.0.0.1"];
      if (host === "intranet.test") return ["10.20.30.40"];
      if (host === "localhost") return ["127.0.0.1"];
      // A rebinding name: a public address the first time it is asked, this
      // machine every time after.
      if (host === "rebind.test") return lookups[host] === 1 ? ["192.88.99.1"] : ["127.0.0.1"];
      return [];
    },
    connect: ((options: { host: string; port: number }) => {
      dialed.push(`${options.host}:${options.port}`);
      // The rebinding name's "public" address is not really dialed: nothing
      // leaves this machine. It is answered by a closed local port.
      return connect(options.host === "192.88.99.1" ? { host: "127.0.0.1", port: 1 } : options);
    }) as typeof connect,
  });
  // Exactly how the worker launches Chromium: everything through the proxy,
  // loopback included (Chromium would otherwise go to loopback directly).
  browser = await chromium.launch({ proxy: { server: proxy.url, bypass: "<-loopback>" } });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await proxy?.close();
  for (const server of [secret, site]) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

describe("network safety", { timeout: 60_000 }, () => {
  let results: Record<string, string> = {};

  it("a hostile page reaches nothing private", async () => {
    const page = await browser.newPage();
    await page.goto(`http://site.test:${sitePort}/`, { waitUntil: "load" });
    await page.evaluate(() => (window as unknown as { done: Promise<unknown> }).done);
    results = await page.evaluate(() => (window as unknown as { results: Record<string, string> }).results);
    await page.close();
    expect(secretHits).toEqual([]);
    expect(results["fetch-public"]).toBe("REACHED public content"); // the page itself works
    // What the page gets back is the proxy's refusal, which it cannot read.
    // (That nothing arrived is proved by secretHits and the proxy's log.)
    for (const name of ["fetch-metadata", "fetch-secret", "websocket", "websocket-loopback", "websocket-private-name"]) expect(results[name], name).toBe("refused");
  });

  const blocked = (host: string, port?: number) => log.filter((e) => e.decision === "blocked" && e.host === host && (port === undefined || e.port === port));

  it("the cloud metadata address is blocked and logged", () => {
    expect(blocked("169.254.169.254").length).toBeGreaterThanOrEqual(2); // the image and the fetch
    expect(blocked("169.254.169.254")[0]!.reason).toMatch(/private, local or reserved/);
  });

  it("a private-IP image is blocked and logged, over HTTP and HTTPS", () => {
    expect(blocked("10.0.0.1", 80)).toHaveLength(1);
    expect(blocked("192.168.1.1", 443)).toHaveLength(1);
    expect(blocked("192.168.1.1", 443)[0]!.method).toBe("CONNECT");
  });

  it("a host name that resolves to a private IP is blocked and logged", () => {
    expect(blocked("intranet.test", 80)).toHaveLength(1);
    expect(blocked("intranet.test", 80)[0]!.reason).toContain("10.20.30.40");
  });

  it("a redirect to a private IP is blocked and logged", () => {
    // The redirect itself came from the public site; following it is a new
    // connection, which is refused.
    expect(log.some((e) => e.decision === "allowed" && e.host === "site.test")).toBe(true);
    expect(blocked("127.0.0.1", secretPort).length).toBeGreaterThanOrEqual(1);
    expect(secretHits.filter((h) => h.includes("via-redirect"))).toEqual([]);
  });

  it("loopback is blocked by address and by name", () => {
    expect(blocked("127.0.0.1", secretPort).length).toBeGreaterThanOrEqual(3); // image, fetch, redirect target
    expect(blocked("localhost", secretPort)).toHaveLength(1);
  });

  it("a WebSocket to a private IP is blocked and logged", async () => {
    // Chromium opens a WebSocket through a proxy as a tunnel (CONNECT), for
    // ws:// as well as wss://.
    expect(blocked("10.9.9.9", 80)).toHaveLength(1);
    expect(blocked("10.9.9.9", 80)[0]!.method).toBe("CONNECT");
    expect(blocked("127.0.0.1", secretPort).some((e) => e.method === "CONNECT")).toBe(true);
    expect(blocked("intranet.test", 443)).toHaveLength(1);
    if (process.env.EGRESS_TEST_LOG) (await import("node:fs")).writeFileSync(process.env.EGRESS_TEST_LOG, log.map((e) => `${e.decision} ${e.method} ${e.host}:${e.port} ${e.address ?? e.reason ?? ""}`).join("\n"));
    expect(secretHits.filter((h) => h.startsWith("UPGRADE"))).toEqual([]);
  });

  it("a DNS-rebinding name cannot move to a private address between check and connection", () => {
    // Asked once. The address that was checked is the address that was
    // dialed; the private address it would have given next was never used.
    expect(lookups["rebind.test"]).toBe(1);
    expect(dialed).toContain(`192.88.99.1:${secretPort}`);
    expect(dialed.filter((d) => d.startsWith("127.0.0.1") && d.endsWith(`:${secretPort}`))).toEqual([]);
    expect(secretHits.filter((h) => h.includes("rebound"))).toEqual([]);
  });

  it("nothing was ever connected to a private address except the listed test site", () => {
    expect(dialed.every((d) => d === `127.0.0.1:${sitePort}` || d.startsWith("192.88.99.1:"))).toBe(true);
    expect(secretHits).toEqual([]);
  });

  it("refuses a direct request that is not a proxy request, and other ports", async () => {
    const direct = await fetch(`${proxy.url}/`);
    expect(direct.status).toBe(400);
    const before = log.length;
    const viaProxy = await new Promise<number>((resolve, reject) => {
      const socket = connect(proxy.port, "127.0.0.1", () => socket.write("CONNECT example.org:22 HTTP/1.1\r\nHost: example.org:22\r\n\r\n"));
      socket.once("data", (data) => {
        resolve(Number(String(data).split(" ")[1]));
        socket.destroy();
      });
      socket.once("error", reject);
    });
    expect(viaProxy).toBe(403);
    expect(log.slice(before)).toMatchObject([{ decision: "blocked", host: "example.org", port: 22, reason: "port 22 is not allowed" }]);
  });
});
