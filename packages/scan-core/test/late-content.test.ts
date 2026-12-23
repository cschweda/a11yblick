import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanning } from "../../../a11yblick.config.ts";
import { scanPage } from "../src/scan.ts";

// Cards far down the page, each a placeholder until it comes into view, as
// Vuetify's images are. `late` is how long after load the page waits before it
// adds them: nothing is in flight meanwhile, so the page looks finished.
const page = (late: number, forever = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Late</title></head><body><main><h1>Late</h1><div style="height:3000px"></div><div id="cards"></div></main><script>
const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.innerHTML = '<p>Loaded</p>'; ${forever ? "add();" : ""} } }));
function add() { const card = document.createElement("div"); card.style.minHeight = "50px"; card.innerHTML = '<button class="placeholder"></button>'; document.getElementById("cards").append(card); seen.observe(card); }
addEventListener("load", () => setTimeout(() => { for (let i = 0; i < 3; i++) add(); }, ${late}));
</script></body></html>`;

let server: Server;
let origin = "";
let browser: Browser;
beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url!, "http://x");
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(Number(url.searchParams.get("late")), url.searchParams.has("forever")));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  await new Promise((done) => server.close(done));
});

describe("content that arrives after the page was scrolled through", () => {
  // Before the scroll, during the wait after it, and only once the clock is moved forward.
  it.each([0, 250, 400, 3000])("is scrolled to as well: %i ms late", async (late) => {
    const result = await scanPage(browser, `${origin}/?late=${late}`);
    expect(result.status).toBe("scanned");
    expect(result.findings.filter((f) => f.outcome === "failed" && f.snippet?.includes("placeholder"))).toEqual([]);
  });

  it("does not hold a page that never stops adding some", async () => {
    const result = await scanPage(browser, `${origin}/?late=0&forever`);
    expect(["scanned", "unstable"]).toContain(result.status);
    expect(result.timing.stabilizeMs).toBeLessThan((scanning.scrollPasses + 1) * (scanning.stabilizeCapMs + 2000));
  });
});
