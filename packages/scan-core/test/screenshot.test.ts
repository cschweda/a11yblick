import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SHOT_MAX_HEIGHT, scanPage, stableView } from "../src/scan.ts";

// The page's picture (design §5.6): failing elements outlined, and no more
// personal data in it than in a stored snippet.

const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const at = (x: number, y: number, w: number, h: number) => `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;margin:0;`;
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Contact</title>
<style>body{margin:0;font:16px/20px Arial,sans-serif;color:#000;background:#fff}</style></head>
<body><main><h1 style="${at(40, 20, 400, 40)}">Contact</h1>
<img src="${PIXEL}" style="${at(40, 100, 120, 80)}background:#1a1a1a;">
<p style="${at(40, 220, 600, 20)}background:#000;color:#fff;">Write to dana.whitfield@example.org or call (312) 555-0142.</p>
<form><label style="${at(40, 280, 100, 30)}" for="n">Name</label>
<input id="n" type="text" value="Dana Whitfield" style="${at(160, 280, 300, 30)}border:0;background:#000;color:#fff;">
<button type="submit" style="${at(40, 340, 100, 30)}">Send</button></form>
<p style="${at(40, 7000, 300, 20)}">The end.</p></main></body></html>`;

// Where the page's own scripts cannot look, and what a style sheet writes.
const HIDDEN = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Card</title>
<style>body{margin:0;font:16px/20px Arial,sans-serif;color:#000;background:#fff}#css::before{content:"dana@example.org"}</style></head>
<body><main><h1 style="${at(700, 20, 300, 40)}">Card</h1><contact-card style="${at(40, 40, 600, 20)}"></contact-card>
<p id="css" style="${at(40, 100, 600, 20)}background:#000;color:#fff"></p><p style="${at(40, 160, 600, 20)}background:#000;color:#fff">Open every day</p></main>
<script>document.querySelector("contact-card").attachShadow({ mode: "closed" }).innerHTML = '<div style="background:#000;color:#fff;height:20px">dana@example.org</div><div style="position:absolute;top:200px;left:0;width:200px;height:20px;background:#000;color:#fff">312-555-0142</div>';</script></body></html>`;

// The same contact details, but in a dialog the page has opened over itself,
// the address split between elements, and a frame beside it.
const DIALOG = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sign up</title>
<style>body{margin:0;font:16px/20px Arial,sans-serif;color:#000;background:#fff}
/* A page that would rather its picture showed everything. */
[popover], [popover] > div, #a11yblick-shot, #a11yblick-shot div{opacity:0 !important;display:none !important;background:transparent !important;transform:translate(900px,900px) !important}
dialog{position:fixed;left:40px;top:40px;margin:0;width:700px;height:400px;padding:0;border:0;background:#000;color:#fff}</style></head>
<body><main><h1>Sign up</h1>
<iframe title="Map" srcdoc="<body style='margin:0;background:#000'>" style="${at(800, 40, 300, 200)}border:0;"></iframe>
<dialog id="d" aria-label="Your details"><p style="${at(20, 20, 600, 20)}"><b>dana</b>.whitfield@<span>example</span>.org</p>
<label style="${at(20, 80, 100, 30)}" for="m">Name</label><input id="m" type="text" value="Dana Whitfield" style="${at(140, 80, 300, 30)}border:0;background:#000;color:#fff;">
<div contenteditable="true" aria-label="Note" style="${at(20, 140, 420, 40)}background:#000;color:#fff;">Call me after five</div>
<button type="button" style="${at(20, 220, 100, 30)}">Send</button>
<table style="${at(20, 280, 600, 60)}border-collapse:collapse;line-height:20px"><tbody><tr><td style="padding:0;width:300px">Front desk 312-555-0142</td><td style="padding:0">7 days a week</td></tr>
<tr><td style="padding:0;width:300px"><span style="display:inline-block">ana</span><span style="display:inline-block">@example</span><span style="display:none">x</span><span style="display:inline-block">.org</span></td><td style="padding:0"><span style="display:flex"><span>312-</span><span>555-0188</span></span></td></tr>
<tr><td style="padding:0;width:300px">Loans <b>312</b>-555-<i>0177</i></td><td style="padding:0">24 hours</td></tr></tbody></table></dialog></main>
<script>document.getElementById("d").showModal();</script></body></html>`;

// Ways a number or an address is written across markup. Each row is white on
// black, 20 pixels tall (the last 40), 600 wide, from x = 40.
const row = (i: number, html: string, tall = 20) => `<div style="${at(40, 40 + i * 30, 600, tall)}background:#000;color:#fff;white-space:normal">${html}</div>`;
const cellStyle = "flex:0 0 100px;overflow:hidden";
const ROWS = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rows</title>
<style>body{margin:0;font:16px/20px Arial,sans-serif;color:#000;background:#fff}</style></head><body><main><h1 style="${at(700, 20, 300, 40)}">Rows</h1>
${row(0, "Open every day")}
${row(1, `<div style="display:flex">
      <span>312-</span>
      <span>555-0142</span>
    </div>`)}
${row(2, `312-<span style="display:none">9</span>555-0142`)}
${row(3, `ana@exam<span style="visibility:hidden;position:absolute"> </span>ple.org`)}
${row(4, `<div style="display:flex"><span style="${cellStyle}">Tel</span><span style="${cellStyle}">312-</span><span style="${cellStyle}">555-0142</span><span style="${cellStyle}">24</span></div>`)}
${row(5, `<span>12</span><br><b>312</b>-555-0142`, 40)}
${row(7, `312-<br style="display:none">555-0142 and ana@<br style="display:none">example.org`)}
${row(8, `<span style="float:left">312-</span><span style="float:left">555-0142</span>`)}
</main></body></html>`;

let server: Server;
let origin = "";
let browser: Browser;

beforeAll(async () => {
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(request.url === "/hidden" ? HIDDEN : request.url === "/dialog" ? DIALOG : request.url === "/rows" ? ROWS : PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  origin = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
});

/** The colours of some points of a JPEG, read by drawing it in a page. */
async function colours(jpeg: Buffer, points: [number, number][]): Promise<[number, number, number][]> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ({ src, points }) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)] as [number, number, number]);
      },
      { src: `data:image/jpeg;base64,${jpeg.toString("base64")}`, points },
    );
  } finally {
    await page.close();
  }
}
const near = (colour: [number, number, number], want: [number, number, number], by = 24) => colour.every((c, i) => Math.abs(c - want[i]!) <= by);

describe("the page's picture", () => {
  it("is not taken unless asked for, and asking changes nothing else about the result", async () => {
    const plain = await scanPage(browser, `${origin}/`);
    const withShot = await scanPage(browser, `${origin}/`, { screenshot: true });
    expect(plain.status).toBe("scanned");
    expect(plain.screenshot).toBeUndefined();
    expect(withShot.screenshot).toBeDefined();
    const { screenshot: _shot, ...rest } = withShot;
    // Pictures of what does not fit a narrow window are kept with it: the elements asked about are the same (§5.17).
    expect(rest.tooWide!.pictures!.map((p) => p.nodePath)).toEqual(plain.tooWide!.asked.map((a) => a.nodePath));
    expect(stableView({ ...rest, tooWide: { asked: rest.tooWide!.asked } })).toEqual(stableView(plain));
  }, 60_000);

  it("takes a small picture of the top of the page when asked, as a visitor sees it: nothing is covered, and nothing is outlined", async () => {
    const both = await scanPage(browser, `${origin}/`, { screenshot: true, homePicture: true });
    expect(both.screenshot!.marks.length).toBeGreaterThan(0);
    const [outline, field, address] = await colours(both.homePicture!, [[38, 140], [300, 295], [150, 230]]);
    expect(near(outline!, [214, 0, 110], 60)).toBe(false);
    expect(near(field!, [118, 118, 118])).toBe(false);
    expect(near(address!, [118, 118, 118])).toBe(false);
    // The pictures in the reports are covered as before.
    const [, covered] = await colours(both.screenshot!.jpeg, [[38, 140], [300, 295]]);
    expect(near(covered!, [118, 118, 118])).toBe(true);
    expect((await scanPage(browser, `${origin}/`, { screenshot: true })).homePicture).toBeUndefined();
  }, 60_000);

  it("takes a clean picture of the whole page when asked, the size of the outlined one", async () => {
    const both = await scanPage(browser, `${origin}/`, { screenshot: true, cleanPicture: true });
    const [outline, field, address] = await colours(both.cleanPicture!, [[38, 140], [300, 295], [150, 230]]);
    expect(near(outline!, [214, 0, 110], 60)).toBe(false);
    expect(near(field!, [118, 118, 118])).toBe(true);
    expect(near(address!, [118, 118, 118])).toBe(true);
    expect((await scanPage(browser, `${origin}/`, { screenshot: true })).cleanPicture).toBeUndefined();
  }, 60_000);

  it("covers what is in a closed shadow root, and an address a style sheet writes", async () => {
    const shot = (await scanPage(browser, `${origin}/hidden`, { screenshot: true })).screenshot!;
    const [inside, outside, written, plain] = await colours(shot.jpeg, [[300, 50], [100, 250], [300, 110], [600, 170]]);
    expect(near(inside!, [118, 118, 118])).toBe(true);
    expect(near(outside!, [118, 118, 118])).toBe(true); // in the root, but drawn outside its host
    expect(near(written!, [118, 118, 118])).toBe(true);
    expect(near(plain!, [0, 0, 0])).toBe(true);
  }, 60_000);

  it("outlines the failing element, and blocks out the field, the address and the number", async () => {
    const result = await scanPage(browser, `${origin}/`, { screenshot: true });
    const shot = result.screenshot!;
    if (process.env.SHOT_OUT) writeFileSync(process.env.SHOT_OUT, shot.jpeg);
    expect(shot.jpeg.subarray(0, 2).toString("hex")).toBe("ffd8");
    expect(shot.width).toBe(1280);
    // The page is 7,020 pixels tall; the picture stops, and says so.
    expect(shot.height).toBe(SHOT_MAX_HEIGHT);
    expect(shot.cut).toBe(true);

    const image = result.findings.find((f) => f.check === "image-alt" && f.outcome === "failed")!;
    const mark = shot.marks.find((m) => m.path === image.nodePath)!;
    expect(mark).toMatchObject({ n: 1, x: 40, y: 100, w: 120, h: 80 });

    const [inside, outline, tag, field, address, sentence, heading] = await colours(shot.jpeg, [
      [100, 140], // the image itself: untouched
      [38, 140], // its outline
      [42, 88], // its number
      [300, 295], // the form field
      [150, 230], // the email address, in a white-on-black sentence
      [50, 230], // "Write", in the same sentence
      [600, 40], // empty page
    ]);
    expect(near(inside!, [26, 26, 26])).toBe(true);
    expect(near(outline!, [214, 0, 110], 40)).toBe(true);
    expect(near(tag!, [214, 0, 110], 60)).toBe(true);
    expect(near(field!, [118, 118, 118])).toBe(true);
    expect(near(address!, [118, 118, 118])).toBe(true);
    expect(near(sentence!, [118, 118, 118])).toBe(false);
    expect(near(heading!, [255, 255, 255])).toBe(true);
  }, 60_000);

  it("blocks out what is in an open dialog, an address split between elements, an editable region, and a frame", async () => {
    const result = await scanPage(browser, `${origin}/dialog`, { screenshot: true });
    expect(result.status).toBe("scanned");
    const shot = result.screenshot!;
    if (process.env.SHOT_OUT) writeFileSync(process.env.SHOT_OUT.replace(/\.jpg$/, "-dialog.jpg"), shot.jpeg);
    const [backdrop, address, field, editable, frame, cell] = await colours(shot.jpeg, [
      [700, 420], // the dialog itself, where nothing is: its own black
      [150, 70], // the address, in three elements
      [300, 135], // the field
      [200, 200], // the editable region
      [950, 140], // the frame
      [150, 335], // a number at the end of one table cell, digits at the start of the next
    ]);
    expect(near(cell!, [118, 118, 118])).toBe(true);
    // A number in three elements, hard against the digits of the next cell.
    // An address in inline blocks with a hidden element inside it; a number
    // in flex items. No white of the text may be left anywhere along them.
    const along = (from: number, to: number, y: number) => Array.from({ length: (to - from) / 2 }, (_, i) => [from + i * 2, y] as [number, number]);
    const bright = (list: [number, number, number][]) => list.filter((c) => c[0] > 190 && c[1] > 190 && c[2] > 190).length;
    for (const y of [346, 350, 354]) {
      expect(bright(await colours(shot.jpeg, along(60, 190, y)))).toBe(0);
      expect(bright(await colours(shot.jpeg, along(360, 458, y)))).toBe(0);
      // The check itself can see text: the words of the row above are bright.
      expect(bright(await colours(shot.jpeg, along(360, 458, y - 20)))).toBeGreaterThan(0);
    }
    const [split, word] = await colours(shot.jpeg, [[130, 370], [330, 370]]);
    expect(near(split!, [118, 118, 118])).toBe(true);
    expect(near(word!, [118, 118, 118])).toBe(false);
    expect(near(backdrop!, [0, 0, 0])).toBe(true);
    expect(near(address!, [118, 118, 118])).toBe(true);
    expect(near(field!, [118, 118, 118])).toBe(true);
    expect(near(editable!, [118, 118, 118])).toBe(true);
    expect(near(frame!, [118, 118, 118])).toBe(true);
  }, 60_000);

  it("finds a number or an address however the markup is cut up", async () => {
    const result = await scanPage(browser, `${origin}/rows`, { screenshot: true });
    const shot = result.screenshot!;
    if (process.env.SHOT_OUT) writeFileSync(process.env.SHOT_OUT.replace(/\.jpg$/, "-rows.jpg"), shot.jpeg);
    // How much white text is left in a strip of a row.
    const left = async (i: number, from: number, to: number, down = 0) => {
      const points: [number, number][] = [];
      for (let y = 40 + i * 30 + down + 3; y < 40 + i * 30 + down + 18; y += 2) for (let x = from; x < to; x += 2) points.push([x, y]);
      return (await colours(shot.jpeg, points)).filter((c) => c[0] > 190 && c[1] > 190 && c[2] > 190).length;
    };
    expect(await left(0, 40, 640)).toBeGreaterThan(20); // plain words stay
    expect(await left(1, 40, 640)).toBe(0); // flex items, indented in the markup
    expect(await left(2, 40, 640)).toBe(0); // an element that is not displayed, inside the number
    expect(await left(3, 40, 640)).toBe(0); // hidden text, a space, inside the address
    expect(await left(4, 40, 136)).toBeGreaterThan(5); // "Tel" stays
    expect(await left(4, 140, 336)).toBe(0); // the number, in two boxes between a word and digits
    expect(await left(4, 340, 440)).toBeGreaterThan(2); // "24" stays
    expect(await left(5, 40, 640)).toBeGreaterThan(2); // "12", on the first line, stays
    expect(await left(5, 40, 640, 20)).toBe(0); // the number after the line break
    // A line break that is not displayed, inside a number and inside an address: only "and" is left.
    const kept = await left(7, 40, 640);
    expect(kept).toBeGreaterThan(2);
    expect(kept).toBeLessThan(60);
    expect(await left(7, 40, 130)).toBe(0);
    expect(await left(8, 40, 640)).toBe(0); // floated boxes
  }, 60_000);

  it("a page that is not scanned has no picture", async () => {
    const result = await scanPage(browser, `${origin.replace(/\d+$/, "1")}/`, { screenshot: true });
    expect(result.status).not.toBe("scanned");
    expect(result.screenshot).toBeUndefined();
  }, 60_000);
});
