import { readFileSync } from "node:fs";
import { ClientRequest, createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { connect } from "node:net";
import { Worker } from "node:worker_threads";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { proxyTransport } from "../src/proxy-transport.ts";

// The worker's network has no name service: the egress proxy is the only
// thing that looks a site up. `site.invalid` can never be resolved (RFC
// 2606), so a request for it succeeds only if every byte went through the
// proxy's tunnel. The first real HTTPS site scanned on a server failed
// exactly here: robots.txt "could not be read (getaddrinfo EAI_AGAIN)".

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
// A certificate for site.invalid, made for this test and trusted nowhere else.
const cert = fixture("tunnel-test-cert.pem");
const key = fixture("tunnel-test-key.pem");

const site = createHttpsServer({ cert, key }, (request, response) => {
  response.writeHead(200, { "content-type": "text/plain" });
  response.end(`path ${request.url} host ${request.headers.host}`);
});
const tunnels: string[] = [];
// The proxy's part: it resolves the name (here: to the test server) and joins the two sockets.
const proxy = createHttpServer();
proxy.on("connect", (request, client) => {
  tunnels.push(request.url ?? "");
  const upstream = connect((site.address() as AddressInfo).port, "127.0.0.1", () => {
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    upstream.pipe(client);
    client.pipe(upstream);
  });
  upstream.on("error", () => client.destroy());
  client.on("error", () => upstream.destroy());
});

beforeAll(async () => {
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  await new Promise<void>((done) => proxy.listen(0, "127.0.0.1", done));
});
afterAll(() => {
  site.close();
  proxy.close();
});

async function body(stream: AsyncIterable<Uint8Array>): Promise<string> {
  let text = "";
  for await (const chunk of stream) text += Buffer.from(chunk).toString();
  return text;
}

describe("the worker's own HTTPS requests", () => {
  it("reach a site through the proxy's tunnel without looking its name up", async () => {
    const transport = proxyTransport(`http://127.0.0.1:${(proxy.address() as AddressInfo).port}`, { ca: cert });
    const answer = await transport("https://site.invalid/robots.txt?x=1", AbortSignal.timeout(5000));
    expect(answer.status).toBe(200);
    expect(await body(answer.body)).toBe("path /robots.txt?x=1 host site.invalid");
    expect(tunnels).toEqual(["site.invalid:443"]);
  });

  // December 26, 2026: Node drops a connection that has something to read
  // before its request is sent. A fast site's answer to the TLS handshake was
  // taken for that in about one request in twelve, and the night's scan of the
  // site visited nothing. Here the site and the proxy run beside this thread,
  // which stands still just after asking, so their answer is always there first.
  describe("to a site that answers faster than this program looks up", () => {
    const beside = (maxVersion: "TLSv1.2" | "TLSv1.3") =>
      new Promise<{ port: number; tunnels: () => number; stop: () => Promise<unknown> }>((resolve, reject) => {
        const opened = new Int32Array(new SharedArrayBuffer(4));
        const worker = new Worker(
          `const { workerData: w, parentPort } = require("node:worker_threads");
           const site = require("node:https").createServer({ cert: w.cert, key: w.key, maxVersion: w.maxVersion }, (q, r) => r.end("read"));
           const proxy = require("node:http").createServer();
           proxy.on("connect", (q, client) => {
             Atomics.add(w.opened, 0, 1);
             const up = require("node:net").connect(site.address().port, "127.0.0.1", () => { client.write("HTTP/1.1 200 Connection Established\\r\\n\\r\\n"); up.pipe(client); client.pipe(up); });
             up.on("error", () => client.destroy()); client.on("error", () => up.destroy());
           });
           site.listen(0, "127.0.0.1", () => proxy.listen(0, "127.0.0.1", () => parentPort.postMessage(proxy.address().port)));`,
          { eval: true, workerData: { cert, key, maxVersion, opened } },
        );
        worker.once("error", reject);
        worker.once("message", (port: number) => resolve({ port, tunnels: () => Atomics.load(opened, 0), stop: () => worker.terminate() }));
      });
    /** Stand still for a moment after each of the first `times` requests is made, while the other side goes on. */
    const slowly = async <T>(times: number, work: () => Promise<T>): Promise<T> => {
      const end = ClientRequest.prototype.end;
      let left = times;
      ClientRequest.prototype.end = function (this: ClientRequest, ...args: unknown[]) {
        const result = Reflect.apply(end, this, args) as ClientRequest;
        if (this.method === "GET" && left-- > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
        return result;
      } as typeof end;
      try {
        return await work();
      } finally {
        ClientRequest.prototype.end = end;
      }
    };
    const read = async (port: number) => body((await proxyTransport(`http://127.0.0.1:${port}`, { ca: cert })("https://site.invalid/robots.txt", AbortSignal.timeout(5000))).body);

    it.each(["TLSv1.2", "TLSv1.3"] as const)("wait for the handshake, so its answer is not taken for something else (%s)", async (version) => {
      const site = await beside(version);
      expect(await slowly(9, () => read(site.port))).toBe("read");
      expect(site.tunnels()).toBe(1);
      await site.stop();
    });
  });

  it("are made again at once when the connection is cut before an answer, three times in all", async () => {
    for (const [cuts, outcome] of [[2, 200], [9, "ECONNRESET"]] as const) {
      let opened = 0;
      const cutting = createHttpServer();
      cutting.on("connect", (_request, client) => {
        client.on("error", () => {});
        if (++opened <= cuts) return void client.write("HTTP/1.1 200 Connection Established\r\n\r\n", () => client.destroy());
        const upstream = connect((site.address() as AddressInfo).port, "127.0.0.1", () => {
          client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          upstream.pipe(client);
          client.pipe(upstream);
        });
      });
      await new Promise<void>((done) => cutting.listen(0, "127.0.0.1", done));
      const transport = proxyTransport(`http://127.0.0.1:${(cutting.address() as AddressInfo).port}`, { ca: cert });
      const got = await transport("https://site.invalid/", AbortSignal.timeout(5000)).then((a) => (a.cancel(), a.status), (e: NodeJS.ErrnoException) => e.code);
      expect([got, opened]).toEqual([outcome, 3]);
      cutting.closeAllConnections();
      cutting.close();
    }
  });

  it("give up when their time is up, even in the middle of the handshake", async () => {
    const silent = createHttpServer();
    silent.on("connect", (_request, client) => void client.write("HTTP/1.1 200 Connection Established\r\n\r\n"));
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    const transport = proxyTransport(`http://127.0.0.1:${(silent.address() as AddressInfo).port}`, { ca: cert });
    await expect(transport("https://site.invalid/", AbortSignal.timeout(100))).rejects.toThrow(/timeout|aborted/);
    silent.closeAllConnections();
    silent.close();
  });
});
