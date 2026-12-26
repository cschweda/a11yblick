import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanPage } from "../src/scan.ts";

// A failure inside a frame from another site: the page's own script cannot
// reach in, so there is no element to name. Whose frame it is can be said.
let server: Server;
let browser: Browser;
let port = 0;
beforeAll(async () => {
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (request.url!.startsWith("/chart")) response.end('<!doctype html><html lang="en"><head><title>Chart</title></head><body><main><h1>Chart</h1><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40"></main></body></html>');
    else response.end(`<!doctype html><html lang="en"><head><title>Report</title></head><body><main><h1>Report</h1><iframe title="Chart" width="300" height="200" src="http://localhost:${port}/chart?key=secret-token"></iframe></main></body></html>`);
  });
  await new Promise<void>((done) => server.listen(0, done));
  port = (server.address() as AddressInfo).port;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  await new Promise((done) => server.close(done));
});

describe("a failure inside someone else's frame", () => {
  it("names the frame's host, and nothing more of its address", async () => {
    const result = await scanPage(browser, `http://127.0.0.1:${port}/`);
    expect(result.status).toBe("scanned");
    const failed = result.findings.filter((f) => f.outcome === "failed" && f.check === "image-alt");
    expect(failed).toHaveLength(1);
    expect(failed[0]!.nodePath).toBeNull();
    expect(failed[0]!.rules.map((r) => r.frame)).toEqual([`localhost:${port}`]);
    expect(JSON.stringify(failed)).not.toContain("secret-token");
  });

  it("says whose frame is where in the page's picture, by its host alone", async () => {
    const result = await scanPage(browser, `http://127.0.0.1:${port}/`, { screenshot: true });
    expect(result.screenshot!.frames).toHaveLength(1);
    expect(result.screenshot!.frames[0]).toMatchObject({ host: `localhost:${port}`, w: 304, h: 204 });
    expect(JSON.stringify(result.screenshot!.frames)).not.toContain("secret-token");
  });
});
