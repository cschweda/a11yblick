import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordPage, scanPage, stableView } from "../src/scan.ts";
import { LIMITS } from "../src/status.ts";

// A single-page app in miniature: an empty shell whose content comes from an
// API that is slow to answer, and whose request body carries the current time.
const SHELL = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shell</title></head><body>
<div id="app"></div>
<script>
fetch("/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "people", now: new Date().toISOString() }) })
  .then((r) => r.json())
  .then((data) => {
    const main = document.createElement("main");
    main.innerHTML = "<h1>" + data.title + "</h1>" + '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40">';
    document.getElementById("app").appendChild(main);
  })
  .catch((error) => { document.getElementById("app").innerHTML = "<main><h1>Failed</h1><p>" + error.message + "</p></main>"; });
</script></body></html>`;

// What real pages do that a recording has to survive: a script the recording
// never got an answer for, and a statistics call with a random visitor number.
const REAL = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Real</title></head><body>
<main><h1>Real</h1><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40"></main>
<script src="/refused.js"></script>
<script>fetch("/collect?visitor=" + Math.random() + "#" + Math.random()).catch(() => {});</script>
</body></html>`;

// Never lets go once it has loaded.
const LOOP = `<!doctype html><html lang="en"><head><title>Loop</title></head><body><h1>Loop</h1><script>addEventListener("load", () => setTimeout(() => { for (;;); }, 50));</script></body></html>`;
const TRAP = `<!doctype html><html lang="en"><head><title>Trap</title></head><body><h1>Trap</h1><script>document.querySelectorAll = () => { for (;;); };</script></body></html>`;

let server: Server;
let origin = "";
let browser: Browser;
let dir = "";

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === "/api") {
      setTimeout(() => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ title: "Staff directory" }));
      }, 1200);
      return;
    }
    if (request.url === "/refused.js") return void request.socket.destroy();
    if (request.url?.startsWith("/collect")) return void response.writeHead(204).end();
    if (request.url === "/loop" || request.url === "/trap") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return void response.end(request.url === "/loop" ? LOOP : TRAP);
    }
    if (request.url === "/real") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return void response.end(REAL);
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(SHELL);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  origin = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  browser = await chromium.launch();
  dir = mkdtempSync(join(tmpdir(), "a11yblick-spa-"));
});

afterAll(async () => {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

const missingAlt = (page: Awaited<ReturnType<typeof scanPage>>) => page.findings.filter((f) => f.check === "image-alt" && f.outcome === "failed").length;

describe("a page that never yields", () => {
  // One stops answering before the scanner has read anything; the other lies
  // in wait for the scanner's own first question.
  for (const path of ["/loop", "/trap"]) {
    it(`is given up as failed when its time is over (${path})`, async () => {
      const page = await scanPage(browser, origin + path, { limits: { ...LIMITS, pageMs: 4_000 } });
      expect(page.status).toBe("failed");
      expect(page.statusReason).toBe("timed out: the page was still not tested after 4 seconds");
      expect(page.findings).toEqual([]);
      // The browser is still good for the next page.
      expect((await scanPage(browser, `${origin}/`)).status).toBe("scanned");
    }, 25_000);
  }
});

describe("a page that is a great deal of work to test", () => {
  it("is given up when its time is over, and holds up nothing else meanwhile", async () => {
    const links = Array.from({ length: 8_000 }, (_, i) => `<a href="/p${i}">x${i}</a>`).join(" ");
    const heavy = createServer((_, response) => response.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html lang="en"><title>t</title><style>a{display:inline-block;width:20px;height:20px}</style><main><h1>h</h1>${links}</main></html>`));
    await new Promise<void>((resolve) => heavy.listen(0, "127.0.0.1", resolve));
    const { port } = heavy.address() as { port: number };
    // How long this process went without being able to do anything else.
    let last = performance.now();
    let held = 0;
    const beat = setInterval(() => {
      held = Math.max(held, performance.now() - last);
      last = performance.now();
    }, 50);
    try {
      const page = await scanPage(browser, `http://127.0.0.1:${port}/`, { limits: { ...LIMITS, pageMs: 12_000 } });
      held = Math.max(held, performance.now() - last);
      expect(page.status).toBe("failed");
      expect(page.statusReason).toBe("timed out: the page was still not tested after 12 seconds");
      expect(held).toBeLessThan(4_000);
      expect((await scanPage(browser, `${origin}/`)).status).toBe("scanned");
    } finally {
      clearInterval(beat);
      heavy.closeAllConnections();
      await new Promise((resolve) => heavy.close(resolve));
    }
  }, 90_000);
});

describe("single-page apps", () => {
  it("waits for the page's own API call, though the DOM is quiet meanwhile", async () => {
    const page = await scanPage(browser, `${origin}/`);
    expect(page.status).toBe("scanned");
    expect(page.attempts).toBe(1); // hydrated before the engines ran, not caught by a re-run
    expect(page.network.pendingRequests).toBe(0);
    expect(missingAlt(page)).toBe(1);
  }, 30_000);

  it("replays a recorded API call whose body carries a timestamp", async () => {
    const har = join(dir, "shell.har");
    await recordPage(browser, `${origin}/`, har);
    const first = await scanPage(browser, `${origin}/`, { har });
    const second = await scanPage(browser, `${origin}/`, { har });
    // The body differs from the recorded one (another `now`), so Playwright's
    // own replay would refuse it and the page would render "Failed".
    expect(first.network).toEqual({ pendingRequests: 0, replayUnmatched: [], replayApproximate: 1 });
    expect(missingAlt(first)).toBe(1);
    expect(JSON.stringify(stableView(second))).toBe(JSON.stringify(stableView(first)));
  }, 60_000);

  it("does not call two replays different because a late beacon was or was not caught", async () => {
    const har = join(dir, "shell.har");
    const one = await scanPage(browser, `${origin}/`, { har });
    // The same result, but the capture happened to see one more request the recording does not hold.
    const other = { ...one, network: { ...one.network, replayUnmatched: ["GET https://analytics.example/a"] } };
    expect(JSON.stringify(stableView(other))).toBe(JSON.stringify(stableView(one)));
    // Anything else about the network still counts.
    expect(JSON.stringify(stableView({ ...one, network: { ...one.network, pendingRequests: 1 } }))).not.toBe(JSON.stringify(stableView(one)));
  }, 60_000);

  it("replays a page whose recording holds a request that was never answered", async () => {
    const har = join(dir, "real.har");
    await recordPage(browser, `${origin}/real`, har);
    const page = await scanPage(browser, `${origin}/real`, { har, limits: { ...LIMITS, loadMs: 8_000 } });
    // Playwright's own replay leaves such a request open for good, and the page never finishes loading.
    expect(page.status).toBe("scanned");
    expect(missingAlt(page)).toBe(1);
    // It failed when the page was recorded too: nothing the recording lacks.
    expect(page.network.replayUnmatched.join(" ")).not.toContain("refused.js");
  }, 60_000);

  it("lists a request the recording cannot answer by its address, without the part that changes every load", async () => {
    const har = join(dir, "real.har");
    const first = await scanPage(browser, `${origin}/real`, { har });
    const second = await scanPage(browser, `${origin}/real`, { har });
    expect(first.network.replayUnmatched).toEqual([`GET ${origin}/collect`]);
    expect(JSON.stringify(stableView(second))).toBe(JSON.stringify(stableView(first)));
  }, 60_000);
});
