import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { probePage, scanPage } from "../src/scan.ts";
import { ratio } from "../src/score.ts";

// A page that opens with a box in front and the rest switched off (design
// §5.15): what is behind the box is not fully tested, so the result says so, and
// the button the site's settings name is pressed first.

const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const page = (body: string, script = "", style = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Editor</title>
<style>body{margin:0;font:16px/20px Arial,sans-serif;color:#000;background:#fff}${style}</style></head><body>${body}<script>${script}</script></body></html>`;
const MAIN = `<h1>Editor</h1><p>Write here.</p><a href="/help">Help</a><img src="${PIXEL}" width="40" height="40">`;
const BOX = (inside = "", style = "background:#123") => `<div id="box" role="alertdialog" aria-modal="true" aria-label="Welcome" style="position:fixed;left:200px;top:200px;width:400px;height:300px;color:#fff;${style}">
<h2>Welcome</h2>${inside}<button type="button" id="no">No thanks, I’ll explore</button><button type="button">Write to dana@example.org</button></div>`;
const CLOSE = `document.getElementById("no").onclick = () => { document.getElementById("box").remove(); document.querySelector("main").inert = false; };`;
// Red is what may never be seen in a picture.
const FIELD = `<textarea aria-label="Text" style="position:absolute;left:40px;top:100px;width:900px;height:700px;box-sizing:border-box;border:0;background:#f00;color:#f00">secret</textarea>`;

const PAGES: Record<string, string> = {
  "/welcome": page(`<main inert>${MAIN}</main>${BOX()}`, CLOSE),
  "/native": page(`<main>${MAIN}</main><dialog id="box" aria-label="Welcome"><h2>Welcome</h2><button type="button" id="no">Close</button></dialog>`, `const d = document.getElementById("box"); d.showModal(); document.getElementById("no").onclick = () => d.close();`),
  "/hidden": page(`<main aria-hidden="true">${MAIN}</main>${BOX()}`, `document.getElementById("no").onclick = () => { document.getElementById("box").remove(); document.querySelector("main").removeAttribute("aria-hidden"); };`),
  "/away": page(`<main inert>${MAIN}</main>${BOX()}`, `document.getElementById("no").onclick = () => { location.href = "/other"; };`),
  "/again": page(`<main inert>${MAIN}</main>${BOX()}`, `let n = 0; document.getElementById("no").onclick = () => { n++; };`),
  "/other": page(`<main><h1>Another page</h1></main>`),
  // Nothing in front: a slide that is switched off is no pop-up.
  "/slides": page(`<main>${MAIN}<div inert><a href="/two">Slide two</a></div></main>`),
  // A box in front that switches nothing off: the engines read the rest as always.
  "/banner": page(`<main>${MAIN}<span aria-hidden="true">→</span></main>${BOX()}`, CLOSE),
  // A button of the same name, outside any box.
  "/outside": page(`<main>${MAIN}<button type="button" onclick="document.title='Pressed'">Delete everything</button></main>`),
  // A button of the same name in a box that is not the one in front.
  "/two": page(`<div role="dialog" aria-label="Danger" style="position:absolute;top:600px"><button type="button" onclick="document.title='Pressed'">No thanks, I’ll explore</button></div><main inert>${MAIN}</main>${BOX()}`, CLOSE),
  "/field": page(`<main inert><h1>Editor</h1>${FIELD}</main>${BOX()}`, CLOSE),
  "/field-tall": page(`<main inert><h1>Editor</h1>${FIELD}<p style="position:absolute;top:5000px;margin:0">The end.</p></main>${BOX("", "background:#123;left:50%;top:50%;transform:translate(-50%,-50%)")}`, CLOSE),
  "/field-round": page(`<main inert><h1>Editor</h1>${FIELD}</main>${BOX("", "background:linear-gradient(90deg,#123,#124);border-radius:60px")}`, CLOSE),
  // Pages that would lay themselves out anew if the window grew to the size of the picture. The browser takes
  // a picture larger than the window in the window's own layout; these fail if an update of it changes that.
  "/grows-media": page(`<main inert><h1>Editor</h1>${FIELD}<p style="position:absolute;top:5000px;margin:0">The end.</p></main>${BOX()}`, CLOSE, `@media (min-height:1100px){#box{left:900px !important;top:900px !important}}`),
  "/grows-vh": page(`<main inert><h1>Editor</h1>${FIELD}<p style="position:absolute;top:5000px;margin:0">The end.</p></main>${BOX("", "background:#123;top:20vh")}`, CLOSE),
  "/grows-script": page(`<main inert><h1>Editor</h1>${FIELD}<p style="position:absolute;top:5000px;margin:0">The end.</p></main>${BOX()}`, CLOSE + `addEventListener("resize", () => { document.title = "resized"; document.getElementById("box").style.left = "900px"; });`),
  "/grows-wide": page(`<main inert><h1>Editor</h1>${FIELD}<p style="position:absolute;top:5000px;left:1700px;width:200px;margin:0">The end.</p></main>${BOX("", "background:#123;left:50%;top:50%;transform:translate(-50%,-50%)")}`, CLOSE),
  // The box is a frame one can see through, and the card in it is solid.
  "/field-card": page(`<main inert><h1>Editor</h1>${FIELD}</main><div id="box" role="dialog" aria-modal="true" aria-label="Welcome" style="position:fixed;left:200px;top:200px;width:400px"><div style="overflow:hidden;border-radius:8px;height:300px;color:#fff;background:linear-gradient(#123,#124)"><h2>Welcome</h2><button type="button" id="no">Close</button></div></div>`, CLOSE),
  "/text": page(`<main inert><h1>Editor</h1><p style="position:absolute;left:210px;top:440px;width:380px;margin:0;background:#f00;color:#f00">Write to dana.whitfield@example.org or 312-555-0142</p></main>${BOX()}`, CLOSE),
  // A line of an editor that wraps: its rectangle is wider than its words.
  "/wrapped": page(`<main inert><h1>Editor</h1><div contenteditable="true" aria-label="Text" style="position:absolute;left:40px;top:380px;width:440px;margin:0;color:#f00">Some words that come before it, and <span style="background:#f00">then a part that runs on over the end of the line and stops</span></div></main>${BOX()}`, CLOSE),
  // Drawn above the card, and passed over by a pointer, however firmly.
  "/field-unseen": page(`<main inert style="position:relative;z-index:9"><h1>Editor</h1><div contenteditable="true" aria-label="Text" style="position:absolute;left:40px;top:100px;width:900px;height:700px;background:#f00;color:#f00"><span style="display:block;height:20px">secret</span><b style="pointer-events:none !important;position:absolute;inset:0;background:#f00">secret</b></div></main>${BOX()}`, CLOSE),
  // Only the button is raised above the field; the card is under it.
  "/field-between": page(`<main inert style="position:relative;z-index:5"><h1>Editor</h1>${FIELD}</main>${BOX(`<p style="position:absolute;inset:0;margin:0;z-index:9"></p>`).replace("position:fixed", "position:absolute")}`, CLOSE),
  "/field-clear": page(`<main inert><h1>Editor</h1>${FIELD}</main>${BOX("", "background:rgba(17,34,51,.5)")}`, CLOSE),
  "/field-faded": page(`<main inert><h1>Editor</h1>${FIELD}</main><div style="opacity:.6">${BOX()}</div>`, CLOSE),
  "/field-above": page(`<main inert style="position:relative;z-index:9"><h1>Editor</h1>${FIELD}</main>${BOX()}`, CLOSE),
};

let server: Server;
let origin = "";
let browser: Browser;
beforeAll(async () => {
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(PAGES[request.url ?? ""] ?? PAGES["/other"]);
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

const failed = (r: Awaited<ReturnType<typeof scanPage>>, check: string) => r.findings.some((f) => f.check === check && f.outcome === "failed");

describe("a box in front of the page", () => {
  it.each(["/welcome", "/native", "/hidden"])("%s: says that what is behind it was not fully tested, and does not reach 100", async (path) => {
    const r = await scanPage(browser, origin + path);
    expect(r.status).toBe("scanned");
    expect(r.popUp).toMatchObject({ pressed: null });
    expect(r.popUp!.behind).toBeGreaterThan(3);
    // Behind a dialog of the browser's own, Alfa still reads and axe-core does not.
    if (path === "/native") expect(r.findings.find((f) => f.check === "image-alt" && f.outcome === "failed")!.foundBy).toEqual(["alfa"]);
    else {
      expect(r.score).toMatchObject({ failed: 0, score: ratio(r.score!.passed, 0, r.score!.needsReview, true) });
      expect(r.score!.score).toBeLessThan(100);
    }
  }, 60_000);

  it("names the buttons in the box, with no address in them", async () => {
    const r = await scanPage(browser, `${origin}/welcome`);
    expect(r.popUp!.buttons[0]).toBe("No thanks, I’ll explore");
    expect(r.popUp!.buttons).toHaveLength(2);
    expect(JSON.stringify(r)).not.toContain("dana@example.org");
  }, 60_000);

  it.each(["/slides", "/banner", "/other"])("%s: says nothing where nothing is switched off behind a box", async (path) => {
    expect((await scanPage(browser, origin + path)).popUp).toBeUndefined();
  }, 60_000);
});

describe("the button to press first", () => {
  it.each([["/welcome", "No thanks, I’ll explore"], ["/native", "Close"], ["/hidden", "No thanks, I’ll explore"]])("%s: is pressed, and the page behind is tested", async (path, name) => {
    const r = await scanPage(browser, origin + path, { pressFirst: name });
    expect(r.status).toBe("scanned");
    expect(r.popUp).toEqual({ behind: 0, buttons: [], pressed: name });
    expect(failed(r, "image-alt")).toBe(true);
  }, 60_000);

  it.each(["No thanks, I'll explore", "no thanks,  i’ll explore"])("is found however its apostrophe, capitals and spaces are typed: %s", async (name) => {
    expect((await scanPage(browser, `${origin}/welcome`, { pressFirst: name })).popUp).toMatchObject({ behind: 0, pressed: name });
  }, 60_000);

  it("is not found by a part of its name", async () => {
    expect((await scanPage(browser, `${origin}/welcome`, { pressFirst: "No thanks" })).popUp).toMatchObject({ pressed: null });
  }, 60_000);

  it("is pressed when a page is only looked at too, so the two agree", async () => {
    const scanned = await scanPage(browser, `${origin}/welcome`, { pressFirst: "No thanks, I’ll explore" });
    const looked = await probePage(browser, `${origin}/welcome`, { pressFirst: "No thanks, I’ll explore" });
    expect(looked.contentHash).toBe(scanned.contentHash);
  }, 60_000);

  it("is only ever a button inside such a box", async () => {
    const r = await scanPage(browser, `${origin}/outside`, { pressFirst: "Delete everything" });
    expect(r.title).toBe("Editor");
    expect(r.popUp).toBeUndefined();
  }, 60_000);

  it("is the one in the box in front, not one of the same name in another", async () => {
    const r = await scanPage(browser, `${origin}/two`, { pressFirst: "No thanks, I’ll explore" });
    expect(r.title).toBe("Editor");
    expect(r.popUp).toMatchObject({ behind: 0, pressed: "No thanks, I’ll explore" });
  }, 60_000);

  it("that is not there changes nothing, and the box is still reported", async () => {
    const r = await scanPage(browser, `${origin}/welcome`, { pressFirst: "Close" });
    expect(r.popUp).toMatchObject({ pressed: null });
    expect(r.popUp!.behind).toBeGreaterThan(3);
  }, 60_000);

  it("that leaves the box open is said, with what is still behind it", async () => {
    const r = await scanPage(browser, `${origin}/again`, { pressFirst: "No thanks, I’ll explore" });
    expect(r.popUp).toMatchObject({ pressed: "No thanks, I’ll explore" });
    expect(r.popUp!.behind).toBeGreaterThan(3);
  }, 60_000);

  it("that leads to another page gives no result for this one", async () => {
    const r = await scanPage(browser, `${origin}/away`, { pressFirst: "No thanks, I’ll explore" });
    expect(r.status).toBe("failed");
    expect(r.statusReason).toMatch(/another page/);
    expect(r.score).toBeNull();
  }, 60_000);
});

/** Every fifth pixel of the picture around the field: how many are red, and the colour in the middle of the box. */
async function look(jpeg: Buffer, middle: [number, number]): Promise<{ red: number; middle: number[] }> {
  const p = await browser.newPage();
  try {
    return await p.evaluate(async ({ src, middle }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
      let red = 0;
      for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        if (data[i]! > data[i + 1]! + 50 && data[i]! > data[i + 2]! + 50) red++;
      }
      return { red, middle: [...context.getImageData(middle[0], middle[1], 1, 1).data.slice(0, 3)] };
    }, { src: `data:image/jpeg;base64,${jpeg.toString("base64")}`, middle });
  } finally {
    await p.close();
  }
}

describe("the picture of a page with a box in front", () => {
  // The spots are on the box, where no button or heading is.
  it.each([["/field", 400, 450], ["/field-round", 400, 450], ["/field-tall", 640, 600], ["/field-card", 400, 450], ["/text", 400, 450], ["/wrapped", 400, 410]] as [string, number, number][])("%s: the cover over a field behind the box does not hide the box", async (path, x, y) => {
    const r = await scanPage(browser, origin + path, { screenshot: true, cleanPicture: true });
    const seen = await look(r.cleanPicture!, [x, y]);
    expect(seen.red).toBe(0);
    expect(seen.middle[0]).toBeLessThan(60);
  }, 60_000);

  it.each(["/grows-media", "/grows-vh", "/grows-script", "/grows-wide", "/field-tall"])("%s: nothing behind the box is seen in any picture, however the page would fit a larger window", async (path) => {
    const r = await scanPage(browser, origin + path, { screenshot: true, cleanPicture: true, homePicture: true });
    for (const jpeg of [r.cleanPicture, r.homePicture]) if (jpeg) expect((await look(jpeg, [1, 1])).red).toBe(0);
  }, 60_000);

  it.each([["/field-between", 400, 450], ["/field-unseen", 400, 450], ["/field-clear", 400, 450], ["/field-faded", 400, 450], ["/field-above", 400, 450]] as [string, number, number][])("%s: a field that could be seen through the box, or is over it, stays covered whole", async (path, x, y) => {
    const r = await scanPage(browser, origin + path, { screenshot: true, cleanPicture: true });
    const seen = await look(r.cleanPicture!, [x, y]);
    expect(seen.red).toBe(0);
    expect(seen.middle.every((c) => Math.abs(c - 118) < 24)).toBe(true);
  }, 60_000);
});
