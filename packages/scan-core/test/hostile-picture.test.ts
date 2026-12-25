import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stopReader } from "../src/image-text.ts";
import { scanPage } from "../src/scan.ts";

// The sixth audit: what a page can do to the scanner, or to its own picture, at the moment it is taken.
const doc = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A page</title></head><body><main><h1>Heading</h1>${body}</main></body></html>`;
const PAGES: Record<string, string> = {
  // 40 million characters where the page agent cannot look. 700 million ended the scanner's process.
  "/closed": doc(`<div id="h"></div><script>const r=document.getElementById("h").attachShadow({mode:"closed"}),v="x".repeat(1e6);for(let i=0;i<40;i++){const d=document.createElement("i");d.setAttribute("data-x",v);r.append(d)}</script>`),
  "/numbers": doc(Array.from({ length: 3200 }, (_, i) => `<p>217-555-${String(i).padStart(4, "0")}</p>`).join("")),
  "/bare": doc(`<p>dana@example.org</p><script>new MutationObserver(()=>document.getElementById("a11yblick-shot")?.remove()).observe(document.documentElement,{childList:true})</script>`),
  "/moves": doc(`<p id="p">217-555-0142</p><script>let n=0;new MutationObserver(()=>{if(document.getElementById("a11yblick-shot"))document.getElementById("p").style.marginLeft=(++n%2?300:0)+"px"}).observe(document.documentElement,{childList:true})</script>`),
  "/still": doc("<p>217-555-0142</p>"),
  "/nested": doc(`<div id="o"></div><script>const o=document.getElementById("o").attachShadow({mode:"open"});o.innerHTML="<b></b>";o.firstChild.attachShadow;const s=document.createElement("section");o.append(s);s.attachShadow({mode:"closed"}).innerHTML="<p style='height:40px'>dana@example.org</p>"</script>`),
};
let browser: Browser;
let server: Server;
let origin: string;
beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((req, res) => void res.writeHead(200, { "content-type": "text/html" }).end(PAGES[req.url!] ?? ""));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await stopReader();
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});
const scan = (path: string) => scanPage(browser, origin + path, { screenshot: true, homePicture: true, cleanPicture: true });

describe("a page that fights its picture", () => {
  it.each(["/closed", "/numbers"])("%s is scanned, and too large to be covered safely has no picture", async (path) => {
    const page = await scan(path);
    expect(page.status).toBe("scanned");
    expect([page.screenshot, page.cleanPicture, page.homePicture]).toEqual([undefined, undefined, undefined]);
  }, 60_000);

  it.each(["/bare", "/moves"])("%s takes the cover away while the picture is taken: no picture is kept", async (path) => {
    const page = await scan(path);
    expect(page.status).toBe("scanned");
    expect([page.screenshot, page.cleanPicture]).toEqual([undefined, undefined]);
  }, 30_000);

  it.each(["/still", "/nested"])("%s has all three", async (path) => {
    const page = await scan(path);
    expect(page.screenshot && page.cleanPicture && page.homePicture).toBeTruthy();
  }, 30_000);
});
