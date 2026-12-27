import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { loadRuleMap, loadTrust } from "@a11yblick/scan-core";
import { getSpotCheck, openDb, pageList, requestSpotCheck, updateSite, upsertSite } from "@a11yblick/db";
import { scanSite } from "../../../packages/cli/src/scan-site.ts";
import { runSpotCheck } from "../src/spot-check.ts";
import type { SpotResult } from "../src/spot-check.ts";

// The button a site's settings name (design §5.15) reaches the scanner, in a
// check of one page and in a scan; and a check of one page shows 99.9, not
// 100, while something is left to do.
const HTML = `<!doctype html><html lang="en"><head><title>Editor</title></head><body><main inert><h1>Editor</h1><a href="/">Start</a><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40"></main>
<div id="box" role="dialog" aria-modal="true" aria-label="Welcome" style="position:fixed;left:200px;top:200px;background:#fff"><button type="button" id="no">Not now</button></div>
<script>document.getElementById("no").onclick = () => { document.getElementById("box").remove(); document.querySelector("main").inert = false; }</script></body></html>`;
let server: Server;
let browser: Browser;
let origin = "";
beforeAll(async () => {
  server = createServer((request, response) => {
    response.writeHead(request.url === "/" ? 200 : 404, { "content-type": "text/html" });
    response.end(request.url === "/" ? HTML : "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
});

it("a check of one page: held below 100 behind the box, and the page itself once the button is named", async () => {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "Editor", baseUrl: origin });
  const check = async () => {
    const { id } = requestSpotCheck(db, { siteId: site.id, url: origin, by: "ada@example.org" });
    await runSpotCheck({ db, browsers: { use: (work: (b: Browser) => unknown) => work(browser) } as never, map: loadRuleMap(), trust: loadTrust(), net: { allowPrivateHosts: true }, log: () => {} });
    return getSpotCheck(db, id)!.result as SpotResult;
  };
  const before = await check();
  expect(before.score).toMatchObject({ failed: 0 });
  expect(before.score!.value).toBeLessThan(100);
  expect(before.popUp).toMatchObject({ buttons: ["Not now"], pressed: null });
  updateSite(db, site.id, { pressFirst: "Not now" });
  const after = await check();
  expect(after.popUp).toMatchObject({ behind: 0, pressed: "Not now" });
  expect(after.score!.failed).toBe(1);
}, 60_000);

it("a scan lists the page as one with a box in front, until the button is named", async () => {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "Editor", baseUrl: origin });
  const scan = () => scanSite(db, browser, { baseUrl: origin, urls: [origin] });
  await scan();
  expect(pageList(db, site.id, { status: "covered" }).rows.map((r) => r.url)).toEqual([origin]);
  updateSite(db, site.id, { pressFirst: "Not now" });
  await scan();
  expect(pageList(db, site.id, { status: "covered" }).total).toBe(0);
  expect(pageList(db, site.id).rows[0]!.failedCriteria).toBe(1);
}, 60_000);
