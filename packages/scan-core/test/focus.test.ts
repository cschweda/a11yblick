import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seeFocus } from "../src/focus.ts";
import type { Box } from "../src/focus.ts";
import { decodePng, encodePng } from "../src/png.ts";
import { agent, installAgent } from "../src/render.ts";
import { scanPage } from "../src/scan.ts";
import type { FocusEvidence, PageResult } from "../src/types.ts";

// Keyboard focus, seen (design §5.10): two pictures of each element the
// engines leave to a person, and whether anything changed between them.

const at = (y: number) => `position:absolute;left:40px;top:${y}px;`;
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Focus</title>
<style>body{margin:0;font:16px/20px Arial,sans-serif;color:#000;background:#fff;height:4400px}a,button{color:#000}
.quiet:focus{outline:none} #faint:focus{outline:none;background:#e0e0e0 !important} #tall:focus{outline:1px solid #000} #tall-faint:focus{box-shadow:0 0 0 2px #ddd} #ring:focus{outline:3px solid #000}
#tabbed:focus{outline:none} .using-keyboard #tabbed:focus{outline:3px solid #000}
#mail:focus{outline:none;text-decoration:none} #menu{border:0} #menu:focus{outline:none} #menu:focus + p{display:block !important}
#card:focus-within,#two:focus-within{outline:3px solid #000} .box{width:600px;height:120px;border:1px solid #ccc} .box button{position:absolute;left:250px;top:45px}
.box #cover{position:static;margin:45px 0 0 250px} #cover::after{content:"";position:absolute;inset:0} #cover:focus-visible::after{box-shadow:inset 0 0 0 3px #000}
input{border:2px solid #777;background:#000;color:#fff} input:focus{outline:none;border-color:#00f}</style></head>
<body><main><h1 style="${at(10)}">Focus</h1>
<button type="button" id="none" class="quiet" style="${at(80)}">Nothing shows</button>
<button type="button" id="ring" style="${at(150)}">A ring shows</button>
<button type="button" id="faint" class="quiet" style="${at(220)}background:#efefef">Hardly shows</button>
<button type="button" id="tabbed" style="${at(290)}">After Tab only</button>
<button type="button" id="moving" class="quiet" style="${at(360)}">By a clock <span id="clock">0</span></button>
<a href="/x" id="mail" style="${at(430)}">dana.whitfield@example.org</a>
<label for="name" style="${at(500)}">Name</label><input id="name" type="text" value="Dana Whitfield" style="${at(530)}width:200px;height:30px">
<button type="button" id="menu" style="${at(600)}">Contact</button><p style="${at(625)}display:none;margin:0;background:#000;color:#fff">312-555-0142</p>
<div style="${at(700)}transform:scale(2);transform-origin:0 0"><input id="big" aria-label="Scaled" type="text" value="Dana Whitfield, 12 Elm Street" style="width:200px;height:20px"></div>
<div style="${at(800)}zoom:1.7"><input id="zoomed" aria-label="Zoomed" type="text" value="Dana Whitfield, 12 Elm Street" style="width:200px;height:20px"></div>
<div style="${at(900)}transform:rotate(6deg)"><input id="turned" aria-label="Turned" type="text" value="Dana Whitfield, 12 Elm Street" style="width:200px;height:20px"></div>
<div id="card" class="box" style="${at(1100)}"><button type="button" id="in-card" class="quiet">Its card shows it</button></div>
<div id="two" class="box" style="${at(1300)}"><button type="button" id="in-two" class="quiet">One of two</button><button type="button" class="quiet" style="left:420px">The other</button></div>
<div class="box" style="${at(1500)}position:absolute"><button type="button" id="cover" class="quiet">Its cover shows it</button></div>
<div id="tall" tabindex="0" role="group" aria-label="Tall" style="${at(2400)}width:1100px;height:900px">Larger than the picture</div>
<div id="tall-faint" class="quiet" tabindex="0" role="group" aria-label="Tall, hardly shown" style="${at(3400)}width:1100px;height:900px">Larger than the picture</div>
<button type="button" id="far" class="quiet" style="${at(2200)}">Far down</button>
<script>addEventListener("keydown",(e)=>{if(e.key==="Tab")document.body.classList.add("using-keyboard")});
const c=document.getElementById("clock");let n=0;const tick=()=>{if(document.body.classList.contains("using-keyboard")){c.style.color=(n++%2)?"#f00":"#00f"}setTimeout(tick,40)};tick();</script>
</main></body></html>`;

const IDS = ["none", "ring", "faint", "tabbed", "moving", "mail", "name", "menu", "far", "big", "zoomed", "turned", "in-card", "in-two", "cover", "tall", "tall-faint"];
const pathOf = (id: string) => `//*[@id="${id}"]`;

let server: Server;
let origin = "";
let browser: Browser;
let page: PageResult;
let plain: PageResult;
let direct: FocusEvidence[] = [];
beforeAll(async () => {
  server = createServer((_, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = await chromium.launch();
  // Every element, also those the engines settle by themselves.
  const tab = await (await browser.newContext({ viewport: { width: 1280, height: 1024 } })).newPage();
  await tab.goto(`${origin}/`);
  await installAgent(tab);
  direct = await seeFocus(tab, IDS.map(pathOf), () => agent<Box[]>(tab, "privateOnScreen"));
  await tab.context().close();
  [page, plain] = await Promise.all([scanPage(browser, `${origin}/`, { screenshot: true }), scanPage(browser, `${origin}/`)]);
}, 90_000);
afterAll(async () => {
  await browser?.close();
  server?.close();
});

const of = (id: string) => direct.find((f) => f.nodePath === pathOf(id))!;
/** the share of a picture's pixels that satisfy `is` */
const share = (png: Buffer, is: (rgb: [number, number, number]) => boolean) => {
  const p = decodePng(png);
  let n = 0;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (is(p.at(x, y))) n++;
  return n / (p.width * p.height);
};

describe("keyboard focus, seen", () => {
  it("changes neither what was found nor the score, and is not done when no pictures are kept", () => {
    expect(page.status).toBe("scanned");
    expect(plain.focus).toBeUndefined();
    expect(page.score).toEqual(plain.score);
    expect(page.findings).toEqual(plain.findings);
    expect(page.focus!.length).toBeGreaterThan(0);
  });

  it("tells nothing, a faint change and a clear one apart, also far down the page", () => {
    expect(of("none")).toMatchObject({ seen: "none", pixels: 0, cursor: false });
    expect(of("far")).toMatchObject({ seen: "none" });
    expect(of("ring")).toMatchObject({ seen: "clear", hidden: false });
    expect(of("faint")).toMatchObject({ seen: "faint", strong: 0 });
    expect(decodePng(of("ring")!.after).width).toBe(of("ring")!.width);
  });

  it("uses the Tab key first, for a page that shows focus only then", () => {
    expect(of("tabbed")).toMatchObject({ seen: "clear" });
  });

  it("sees an outline drawn around the card a button sits in, not on the button itself", () => {
    expect(of("in-card")).toMatchObject({ seen: "clear", hidden: false });
    expect(of("cover")).toMatchObject({ seen: "clear", hidden: false });
    // The picture shows the whole card, so that a person can see it too.
    expect(of("in-card").width).toBeGreaterThan(600);
    expect(of("in-card").height).toBeGreaterThan(120);
  });

  it("does not take an outline around several controls for a sign of which one has focus", () => {
    expect(of("in-two")).toMatchObject({ seen: "none" });
  });

  it("knows an outline around something larger than the picture, whose far edges are not in it", () => {
    expect(of("tall")).toMatchObject({ seen: "clear", hidden: false });
    expect(of("tall-faint")).toMatchObject({ seen: "faint" });
  });

  it("does not take what moves by itself for a sign of focus", () => {
    expect(of("moving")).toBeDefined();
    expect(of("moving").seen).not.toBe("clear");
  });

  it("keeps no address, number or form content, also when focus is what brings it up", () => {
    // The text and what is behind it are black on white or white on black; what is painted over is grey.
    const dark = ([r, g, b]: [number, number, number]) => r < 60 && g < 60 && b < 60;
    const grey = ([r, g, b]: [number, number, number]) => r === 118 && g === 118 && b === 118;
    const [mail, menu, name] = [of("mail"), of("menu"), of("name")];
    for (const png of [mail.before, mail.after]) expect(share(png, grey)).toBeGreaterThan(0.2);
    expect(share(mail.before, dark)).toBeLessThan(0.01);
    expect(share(menu.before, grey)).toBeLessThan(0.01);
    expect(share(menu.after, grey)).toBeGreaterThan(0.05);
    for (const png of [name.before, name.after]) {
      expect(share(png, dark)).toBeLessThan(0.01);
      expect(share(png, grey)).toBeGreaterThan(0.2);
    }
    // Also in a field that is scaled, zoomed or turned: its content is white on black.
    for (const id of ["big", "zoomed", "turned"]) for (const png of [of(id).before, of(id).after]) {
      expect(share(png, dark)).toBeLessThan(0.01);
      expect(share(png, grey)).toBeGreaterThan(0.2);
    }
    // The field's border turns blue: that is seen, and is still in the picture.
    expect(name).toMatchObject({ cursor: true, hidden: false });
    expect(share(name.after, ([r, g, b]) => r < 20 && g < 20 && b > 200)).toBeGreaterThan(0.02);
  });
});

it("a PNG written here reads back as it was", () => {
  const rgb = Uint8Array.from({ length: 7 * 5 * 3 }, (_, i) => (i * 37) % 256);
  const read = decodePng(encodePng(7, 5, rgb));
  expect([read.width, read.height]).toEqual([7, 5]);
  for (let i = 0; i < 35; i++) expect(read.at(i % 7, Math.floor(i / 7))).toEqual([...rgb.slice(i * 3, i * 3 + 3)]);
});
