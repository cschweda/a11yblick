import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { connect } from "node:net";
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
});
