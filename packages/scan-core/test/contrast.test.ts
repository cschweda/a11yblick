import { createServer } from "node:http";
import type { Server } from "node:http";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLarge, measureContrast, measureOnPhone, ratioOf, required, suggest } from "../src/contrast.ts";
import { decodePng } from "../src/png.ts";
import { scanPage } from "../src/scan.ts";

// Contrast measured where the engines could not decide (design §5.9): text
// over a gradient. The measurement is evidence; the result stays "needs
// review" and the score is what it was.

const box = (id: string, style: string, text: string) => `<p id="${id}" style="margin:0 0 20px;padding:10px;width:600px;${style}">${text}</p>`;
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Contrast</title>
<style>body{margin:20px;font:16px/24px Arial,sans-serif;color:#000;background:#fff} .menu{display:none} @media (max-width:600px){.menu{display:block} .wide{display:none}}</style></head><body><main><h1>Contrast</h1>
<div style="background:linear-gradient(90deg,#ffffff,#fafafa)"><button type="button" class="menu" style="background:none;border:0;font:16px Arial"><span id="phone" style="color:#767676">Menu</span></button></div>
${box("dark", "color:#ffffff;background:linear-gradient(90deg,#000000,#707070)", "White on a dark gradient: plainly readable.")}
${box("pale", "color:#ffffff;background:linear-gradient(90deg,#dddddd,#f4f4f4)", "White on a pale gradient: plainly not.")}
${box("big", "color:#8a8a8a;font-size:32px;line-height:40px;background:linear-gradient(90deg,#ffffff,#fafafa)", "Large grey text.")}
<svg width="620" height="60" role="img" aria-label="Chart"><image href="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="620" height="60" preserveAspectRatio="none"/><rect width="620" height="60" fill="#102040"/><text id="svg" x="10" y="35" fill="#ffffff" font-size="16">White chart label on navy, painted with fill</text></svg>
${box("plain", "color:#111111;background:#ffffff", "Black on white, which an engine can settle by itself.")}
</main></body></html>`;

let server: Server;
let origin = "";
let browser: Browser;

beforeAll(async () => {
  server = createServer((_, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(PAGE);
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

describe("a page with a great many of them", () => {
  it("is measured to the end, as a long article's footnote arrows are, unless the time is up", async () => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<main style="background:#fff">${Array.from({ length: 131 }, (_, i) => `<p><a href="#r${i}" id="a${i}" style="color:#1565c0">↩︎</a></p>`).join("")}</main>`);
      const targets = Array.from({ length: 131 }, (_, i) => ({ nodePath: `a${i}`, selector: `#a${i}` }));
      const measured = await measureContrast(page, targets, 60_000);
      expect(measured).toHaveLength(131);
      expect(measured.every((m) => m.meets && m.uniform && m.background === "#ffffff")).toBe(true);
      expect(await measureContrast(page, targets, -1)).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60_000);
});

describe("a menu or a field with an icon drawn in it", () => {
  const icon = (fill: string) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='44'%3E%3Crect width='40' height='44' fill='${fill}'/%3E%3C/svg%3E")`;
  const measure = async (style: string) => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<style>#it{appearance:none;box-sizing:border-box;width:200px;height:44px;border:0;font:16px Arial;color:#fff;background-color:#0a0a0a}</style><select id="it"><option>Original order</option></select>`);
      await page.locator("#it").evaluate((el, css) => el.setAttribute("style", css), style);
      return (await measureContrast(page, [{ nodePath: "it", selector: "#it" }]))[0]!;
    } finally {
      await page.close();
    }
  };

  it("is measured where its words are, not on the icon beside them", async () => {
    expect(await measure(`padding:0 48px 0 12px;background-image:${icon("white")};background-repeat:no-repeat;background-position:right center`)).toMatchObject({ background: "#0a0a0a", ratio: 19.79, meets: true, uniform: true });
  });

  it("is still measured on a picture that lies behind its words", async () => {
    expect(await measure(`padding:0 48px 0 12px;background-image:${icon("%23dddddd")};background-repeat:repeat`)).toMatchObject({ background: "#dddddd", meets: false });
  });
});

describe("the arithmetic", () => {
  it("is WCAG's: black on white is 21, and the thresholds are 4.5 and 3", () => {
    expect(ratioOf([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(ratioOf([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 2);
    expect(required(false)).toBe(4.5);
    expect(required(true)).toBe(3);
    expect(isLarge(24, 400)).toBe(true);
    expect(isLarge(18.66, 700)).toBe(true);
    expect(isLarge(18.66, 400)).toBe(false);
  });

  it("suggests the nearest colour that meets the ratio, or none when none can", () => {
    const fixed = suggest([119, 119, 119], [255, 255, 255], 4.5)!;
    const rgb = [1, 3, 5].map((i) => parseInt(fixed.slice(i, i + 2), 16)) as [number, number, number];
    expect(ratioOf(rgb, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(rgb[0]).toBeGreaterThan(100); // moved a little, not to black
    expect(suggest([200, 200, 200], [128, 128, 128], 7)).toBeNull();
  });

  it("reads a PNG's pixels, whatever filter each row uses", () => {
    const row = (filter: number, bytes: number[]) => [filter, ...bytes];
    // 2 x 2, RGB: red, green / blue, white; the second row stored as differences from the first ("up").
    const raw = Buffer.from([...row(0, [255, 0, 0, 0, 255, 0]), ...row(2, [(0 - 255) & 255, 0, 255, (255 - 0) & 255, 0, 255])]);
    const chunk = (type: string, body: Buffer) => {
      const head = Buffer.alloc(8);
      head.writeUInt32BE(body.length, 0);
      head.write(type, 4, "latin1");
      return Buffer.concat([head, body, Buffer.alloc(4)]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(2, 0);
    header.writeUInt32BE(2, 4);
    header.set([8, 2, 0, 0, 0], 8);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
    const pixels = decodePng(png);
    expect([pixels.at(0, 0), pixels.at(1, 0), pixels.at(0, 1), pixels.at(1, 1)]).toEqual([[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]]);
    expect(() => decodePng(Buffer.from("not a picture"))).toThrow();
  });
});

describe("contrast the engines could not decide", () => {
  it("is measured from the page as drawn, and changes neither the result nor the score", async () => {
    const page = await scanPage(browser, `${origin}/`);
    expect(page.status).toBe("scanned");
    const unsure = page.results.filter((r) => r.engine === "axe" && r.ruleId === "color-contrast" && r.outcome === "cantTell");
    expect(unsure.length).toBeGreaterThanOrEqual(3);
    const measured = new Map((page.contrast ?? []).map((m) => [unsure.find((r) => r.nodePath === m.nodePath)?.snippet?.match(/id="(\w+)"/)?.[1], m]));

    const dark = measured.get("dark")!;
    expect(dark.meets).toBe(true);
    expect(dark.text).toBe("#ffffff");
    expect(dark.uniform).toBe(false);
    expect(dark.ratio).toBeGreaterThan(10);
    expect(dark.suggestion).toBeNull();

    const pale = measured.get("pale")!;
    expect(pale.meets).toBe(false);
    expect(pale.ratio).toBeLessThan(1.5);
    expect(pale.required).toBe(4.5);
    expect(pale.suggestion).toMatch(/^#[0-9a-f]{6}$/);

    const big = measured.get("big")!;
    expect(big.large).toBe(true);
    expect(big.required).toBe(3);
    expect(big.meets).toBe(true); // 3.4:1, enough for large text and not for small

    // Text in an SVG is painted with `fill`: that is the colour measured, and the glyphs are not taken for background.
    const svg = (page.contrast ?? []).find((m) => m.nodePath.includes("svg"));
    if (svg) expect(svg).toMatchObject({ text: "#ffffff", background: "#102040", meets: true });

    // Every contrast item left to a person is measured, whichever engine left it there.
    const review = page.findings.filter((f) => f.check === "color-contrast" && f.outcome === "needsReview");
    expect((page.contrast ?? []).map((m) => m.nodePath).sort()).toEqual(review.map((f) => f.nodePath).sort());

    // Only what an engine left undecided is measured.
    expect(measured.has("plain")).toBe(false);
    // The undecided results are still undecided, and nothing failed because of a measurement.
    const paths = new Set((page.contrast ?? []).map((m) => m.nodePath));
    expect(page.findings.filter((f) => f.check === "color-contrast" && paths.has(f.nodePath ?? "")).every((f) => f.outcome === "needsReview")).toBe(true);
    expect(page.score!.failed).toBe(0);
    // The page is as it was: the text has its colour back.
    const again = await scanPage(browser, `${origin}/`);
    expect(again.contrast).toEqual(page.contrast);
  }, 60_000);
});

describe("text that is only on a phone's screen", () => {
  it("is measured at a phone's width, says so, and is not measured at the scan's own", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1024 } });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    const targets = [{ nodePath: "/phone", selector: "#phone" }, { nodePath: "/dark", selector: "#dark" }, { nodePath: "/none", selector: "#not-there" }];
    const began = performance.now();
    expect((await measureContrast(page, targets)).map((m) => m.nodePath)).toEqual(["/dark"]);
    expect(performance.now() - began).toBeLessThan(1500); // what is not displayed is not waited for
    // Only what has no place on the wide page; what does was measured there.
    const measured = await measureOnPhone(page, targets);
    expect(measured).toHaveLength(1);
    expect(measured[0]).toMatchObject({ nodePath: "/phone", text: "#767676", phoneWidth: 375, required: 4.5 });
    expect(measured[0]!.ratio).toBeGreaterThan(4.2);
    await context.close();
  });
});
