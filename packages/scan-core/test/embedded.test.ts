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
    response.setHeader("content-type", "text/html; charset=utf-8");
    // The site's own page, in a frame that lets nothing in, and in it somebody else's chart.
    if (request.url === "/down") return void response.writeHead(500).end("<!doctype html><html lang=en><title>Down</title><p>Down</p>");
    if (request.url === "/gone") return void response.writeHead(404).end("<!doctype html><html lang=en><title>Gone</title><p>Gone</p>");
    if (request.url === "/reset") return void request.socket.destroy();
    const holds = /^\/holds-(\w+?)(-unseen)?$/.exec(request.url!);
    if (holds) return void response.end(`<!doctype html><html lang="en"><head><title>Holds</title></head><body><main><h1>Holds</h1><iframe title="Chart" ${holds[2] ? "hidden" : ""} width="300" height="200" src="http://localhost:${port}/${holds[1]}"></iframe></main></body></html>`);
    if (request.url === "/nested") response.end(`<!doctype html><html lang="en"><head><title>Nested</title></head><body><main><h1>Nested</h1><iframe title="Wrap" sandbox="allow-scripts allow-same-origin" width="400" height="300" src="/wrap"></iframe></main></body></html>`);
    else if (request.url === "/wrap") response.end(`<!doctype html><html lang="en"><head><title>Wrap</title></head><body><main><h2>Wrap</h2><iframe title="Chart" width="300" height="200" src="http://localhost:${port}/chart"></iframe></main></body></html>`);
    else if (request.url!.startsWith("/chart")) response.end('<!doctype html><html lang="en"><head><title>Chart</title></head><body><main><h1>Chart</h1><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40"></main></body></html>');
    // A story: what is further down it comes when its reader gets there, and one part is a frame of its own.
    else if (request.url === "/tells") response.end(`<!doctype html><html lang="en"><head><title>Tells</title></head><body><main><h1>Tells</h1><iframe title="Story" width="600" height="400" src="http://localhost:${port}/story"></iframe></main></body></html>`);
    else if (request.url === "/story") response.end(`<!doctype html><html lang="en"><head><title>Story</title></head><body><main><h1>Story</h1><div style="height:3000px"></div><div id="map" style="height:300px"></div></main><script>
      new IntersectionObserver((seen, o) => { if (!seen.some((s) => s.isIntersecting)) return; o.disconnect(); setTimeout(() => { document.getElementById("map").innerHTML = '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40"><iframe title="Map" width="300" height="200" src="http://localhost:${port}/map"></iframe>'; }, 200); }).observe(document.getElementById("map"));
    </script></body></html>`);
    else if (request.url === "/map") response.end('<!doctype html><html lang="en"><head><title>Map</title></head><body><main><h1>Map</h1><div style="height:900px"></div><div id="more" style="height:50px"></div></main><script>new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) document.getElementById("more").innerHTML = "<input>"; }).observe(document.getElementById("more"));</script></body></html>');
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

  it("names the innermost frame's host when one frame is inside another: that is whose content it is", async () => {
    const result = await scanPage(browser, `http://127.0.0.1:${port}/nested`);
    const failed = result.findings.filter((f) => f.outcome === "failed" && f.check === "image-alt");
    expect(failed.flatMap((f) => f.rules.map((r) => r.frame))).toEqual([`localhost:${port}`]);
  });

  it("reaches what loads only when the frame, or a frame inside it, is scrolled", async () => {
    const result = await scanPage(browser, `http://127.0.0.1:${port}/tells`);
    const failed = result.findings.filter((f) => f.outcome === "failed" && f.scored).map((f) => f.check);
    expect(failed).toContain("image-alt");
    expect(failed).toContain("form-label");
  });

  it("says whose frame is where in the page's picture, by its host alone", async () => {
    const result = await scanPage(browser, `http://127.0.0.1:${port}/`, { screenshot: true });
    expect(result.screenshot!.frames).toHaveLength(1);
    expect(result.screenshot!.frames[0]).toMatchObject({ host: `localhost:${port}`, w: 304, h: 204 });
    expect(JSON.stringify(result.screenshot!.frames)).not.toContain("secret-token");
  });

  it("says which frames gave no answer, so that what they held is not taken for fixed", async () => {
    const unread = async (path: string) => (await scanPage(browser, `http://127.0.0.1:${port}/${path}`)).framesUnread;
    expect(await unread("holds-down")).toEqual([`localhost:${port}`]);
    expect(await unread("holds-reset")).toEqual([`localhost:${port}`]);
    // One that answers is read, one whose content is gone is empty for every visitor, and one nobody can see holds nothing for them.
    expect(await unread("holds-chart")).toBeUndefined();
    expect(await unread("holds-gone")).toBeUndefined();
    expect(await unread("holds-down-unseen")).toBeUndefined();
  }, 60_000);
});
