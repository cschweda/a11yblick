import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closedParts } from "../src/closed.ts";
import { stopReader } from "../src/image-text.ts";
import { scanPage } from "../src/scan.ts";

// The sixth audit: what a page can do to the scanner, or to its own picture, at the moment it is taken.
const doc = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A page</title></head><body><main><h1>Heading</h1>${body}</main></body></html>`;
const PRIVATE = `<p id="s" style="position:absolute;left:40px;top:300px;width:300px;margin:0;background:#fff;color:#0a0">dana@example.org</p>`;
const box = (style: string) => `<dialog id="b" aria-label="W" style="position:fixed;margin:0;padding:0;border:0;left:20px;top:200px;width:600px;height:300px;background:#123;color:#fff;${style}"><button type="button">Close</button></dialog><script>document.getElementById("b").showModal()</script>`;
/** How many pixels of a picture are green: the address and the name are the only green things there are. */
async function green(jpeg: Buffer): Promise<number> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.naturalWidth, height: image.naturalHeight });
      const on = canvas.getContext("2d")!;
      on.drawImage(image, 0, 0);
      const { data } = on.getImageData(0, 0, canvas.width, canvas.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i]! < 110 && data[i + 1]! > 140 && data[i + 2]! < 110) n++;
      return n;
    }, `data:image/jpeg;base64,${jpeg.toString("base64")}`);
  } finally {
    await page.close();
  }
}
const PAGES: Record<string, string> = {
  // 40 million characters where the page agent cannot look. 700 million ended the scanner's process.
  "/closed": doc(`<div id="h"></div><script>const r=document.getElementById("h").attachShadow({mode:"closed"}),v="x".repeat(1e6);for(let i=0;i<40;i++){const d=document.createElement("i");d.setAttribute("data-x",v);r.append(d)}</script>`),
  "/numbers": doc(Array.from({ length: 3200 }, (_, i) => `<p>217-555-${String(i).padStart(4, "0")}</p>`).join("")),
  "/bare": doc(`<p>dana@example.org</p><script>new MutationObserver(()=>document.getElementById("a11yblick-shot")?.remove()).observe(document.documentElement,{childList:true})</script>`),
  "/moves": doc(`<p id="p">217-555-0142</p><script>let n=0;new MutationObserver(()=>{if(document.getElementById("a11yblick-shot"))document.getElementById("p").style.marginLeft=(++n%2?300:0)+"px"}).observe(document.documentElement,{childList:true})</script>`),
  "/still": doc("<p>217-555-0142</p>"),
  // The seventh audit: what moves, fades or is cut off does not stand in the picture where it stood on the page.
  "/scripted": doc(`${PRIVATE}<script>document.getElementById("s").animate([{transform:"translateY(200px)"},{transform:"translateY(200px)"}],{duration:1000,iterations:Infinity})</script>`),
  "/again": doc(`${PRIVATE}<script>const s=document.getElementById("s"),go=()=>{const a=s.animate([{transform:"translateY(200px)"},{transform:"translateY(200px)"}],{duration:1000,iterations:Infinity});a.oncancel=go};go()</script>`),
  "/ticker": doc(`<x-m></x-m><script>document.querySelector("x-m").attachShadow({mode:"open"}).innerHTML='<style>@keyframes k{from{transform:translateX(600px)}to{transform:none}}p{animation:k 20s linear infinite}</style>${PRIVATE}'</script>`),
  "/field": doc(`<input id="s" aria-label="Name" value="Dana Whitfield" style="position:absolute;left:40px;top:300px;color:#0a0;background:#fff"><script>document.getElementById("s").animate([{transform:"translateY(200px)"},{transform:"translateY(200px)"}],{duration:1000,iterations:Infinity})</script>`),
  "/cut": doc(`${PRIVATE}${box("clip:rect(0px,600px,40px,0px)")}`),
  "/fades": doc(`${PRIVATE}${box("opacity:0")}<script>document.getElementById("b").animate([{opacity:1},{opacity:1}],{duration:1000,iterations:Infinity})</script>`),
  "/behind": doc(`${PRIVATE}${box("")}`),
  "/many": doc(`${Array.from({ length: 1000 }, () => `<p style="position:absolute;left:30px;top:250px;margin:0">312-555-0142</p>`).join("")}${Array.from({ length: 40 }, () => `<div role="dialog" aria-modal="true" aria-label="W" style="position:fixed;left:20px;top:200px;width:600px;height:300px;background:#123"></div>`).join("")}`),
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

describe("while a page is described", () => {
  it.each([
    ["empty pieces of text", 'for(let i=0;i<170000;i++)document.body.append(document.createTextNode(""))'],
    ["comments", 'const v="x".repeat(10000);for(let i=0;i<3300;i++)document.body.append(document.createComment(v))'],
    ["an element with a very long name", 'document.body.append(document.createElement("x".repeat(2e7)))'],
    ["the attributes of a form that hides what it is", 'const v="x".repeat(1e6);for(let i=0;i<40;i++){const f=document.createElement("form");for(const n of ["nodeType","nodeName","nodeValue","attributes","getAttributeNames","getAttribute"]){const e=document.createElement("input");e.name=n;f.append(e)}f.setAttribute("data-x",v);document.body.append(f)}'],
    ["attributes with capitals in their names", 'const v="x".repeat(1e6);for(let i=0;i<40;i++){const e=document.createElement("i");e.setAttributeNS(null,"DATA",v);document.body.append(e)}'],
    ["two attributes of one name", 'const v="x".repeat(1e6);for(let i=0;i<40;i++){const e=document.createElement("i");e.setAttributeNS("a","x","");e.setAttributeNS("b","x",v);document.body.append(e)}'],
    ["the base address of the page", 'const e=document.createElement("base");e.href="http://x.test/"+"y".repeat(17e6);document.head.append(e)'],
    ["the base addresses of its frames", 'for(let i=0;i<4;i++){const f=document.createElement("iframe");document.body.append(f);const e=f.contentDocument.createElement("base");e.href="http://x.test/"+"y".repeat(9e6);f.contentDocument.head.append(e)}'],
    ["the addresses of its frames", 'for(let i=0;i<20;i++){const f=document.createElement("iframe");document.body.append(f);f.contentWindow.location.hash="y".repeat(1.9e6)}'],
    ["the base addresses of frames that run no scripts", 'const b="http://x.test/"+"y".repeat(9e6);for(let i=0;i<4;i++){const f=document.createElement("iframe");f.sandbox="";f.srcdoc="<base href="+b+"><p>x</p>";document.body.append(f)}'],
    ["the style sheets it has adopted", 'document.adoptedStyleSheets=Array(1.5e6).fill(new CSSStyleSheet())'],
    ["those of an open shadow root", 'document.body.attachShadow({mode:"open"}).adoptedStyleSheets=Array(1.5e6).fill(new CSSStyleSheet())'],
  ])("%s count too", async (_what, script) => {
    const page = await browser.newPage();
    await page.setContent(`<p>x</p><script>${script}</script>`);
    await expect(closedParts(page)).rejects.toThrow("too large for a picture");
    // Whatever was refused, its scripts run again.
    expect(await page.evaluate("new Promise((done) => setTimeout(() => done(1), 1))")).toBe(1);
    await page.close();
  });

  it("its scripts stand still, and run again afterwards", async () => {
    const page = await browser.newPage();
    await page.setContent("<p>x</p><script>window.n=0;setInterval(()=>window.n++,1)</script>");
    const session = await page.context().newCDPSession(page);
    const seen: number[] = [];
    const make = page.context().newCDPSession.bind(page.context());
    // The count and the description, with a wait between them that a page would use.
    page.context().newCDPSession = (async (p: never) => {
      const s = await make(p);
      const send = s.send.bind(s) as (m: string, a?: unknown) => Promise<unknown>;
      s.send = (async (m: string, a?: unknown) => {
        if (m === "DOM.describeNode") {
          const n = async () => (await session.send("Runtime.evaluate", { expression: "window.n", returnByValue: true })).result.value as number;
          seen.push(await n());
          await new Promise((done) => setTimeout(done, 100));
          seen.push(await n());
        }
        return send(m, a);
      }) as never;
      return s;
    }) as never;
    await (await closedParts(page)).close();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(seen[0]);
    await page.waitForTimeout(100);
    expect(await page.evaluate("window.n")).toBeGreaterThan(seen[1]!);
    await page.close();
  });
});

describe("the list of a page's frames", () => {
  it("is never asked for in one answer: a page can give each frame a name of any length", async () => {
    const page = await browser.newPage();
    await page.setContent("<p>x</p><iframe srcdoc='<p>y</p>'></iframe>");
    const asked: string[] = [];
    const make = page.context().newCDPSession.bind(page.context());
    page.context().newCDPSession = (async (p: never) => {
      const s = await make(p);
      const send = s.send.bind(s) as (m: string, a?: unknown) => Promise<unknown>;
      s.send = (async (m: string, a?: unknown) => (asked.push(m), send(m, a))) as never;
      return s;
    }) as never;
    await (await closedParts(page)).close();
    expect(asked).not.toContain("Page.getFrameTree");
    // And nothing is counted before the page stands still.
    expect(asked[0]).toBe("Emulation.setScriptExecutionDisabled");
    await page.close();
  });
});

describe("a page that fights its picture", () => {
  it.each(["/closed", "/numbers"])("%s is scanned, and too large to be covered safely has only the uncovered one of its top", async (path) => {
    const page = await scan(path);
    expect(page.status).toBe("scanned");
    expect([page.screenshot, page.cleanPicture]).toEqual([undefined, undefined]);
    expect(page.homePicture).toBeTruthy();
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

describe("what is private stays covered in the pictures of a report", () => {
  it.each(["/scripted", "/again", "/ticker", "/field", "/cut", "/fades", "/behind"])("on %s", async (path) => {
    const r = await scan(path);
    expect(r.status).toBe("scanned");
    // No picture is as good as a covered one; an uncovered one is neither.
    for (const jpeg of [r.screenshot?.jpeg, r.cleanPicture]) if (jpeg) expect(await green(jpeg)).toBe(0);
    if (path !== "/again") expect(r.screenshot).toBeTruthy();
  });

  it("without hours of asking what is in front of what", async () => {
    const from = performance.now();
    const r = await scan("/many");
    expect(r.status).toBe("scanned");
    // Hours without a limit. The shared machines that run this take 20 to 25 seconds.
    expect(performance.now() - from).toBeLessThan(60_000);
  }, 90_000);
});
