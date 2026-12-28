import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadRuleMap, notTestable, scoredCriteria } from "../src/rule-map.ts";
import { TOO_WIDE_CHECK } from "../src/own.ts";
import { scanPage } from "../src/scan.ts";
import { decodePng } from "../src/png.ts";

// WCAG 1.4.10, Reflow (design §5.17): in a window 320 pixels wide, a page can
// be read without scrolling sideways. No engine tests it, so a person is asked
// about each element that is wider, and nothing here can fail a page.

const page = (body: string, css = "", root = "") => `<!doctype html><html lang="en"${root}><head><meta charset="utf-8"><title>Office</title><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}main{padding:20px}${css}</style></head><body><main><h1>Office</h1><p>Open every day.</p>${body}</main></body></html>`;
const TABLE = `<table><caption>Hours</caption><tr><th scope="col" style="min-width:300px">Day</th><th scope="col" style="min-width:300px">Hours</th></tr><tr><td>Monday</td><td>9 to 5</td></tr></table>`;
const PAGES: Record<string, string> = {
  "/fits": page(`<p>${"word ".repeat(80)}</p>`),
  "/box": page(`<div id="a" style="width:600px"><p>One</p><p>${"word ".repeat(80)}</p></div>`),
  "/word": page(`<h2 style="font-size:40px">Multijurisdictional services</h2>`),
  "/table": page(TABLE),
  "/two": page(`<div style="width:500px">${"word ".repeat(60)}</div><p>Between.</p><div style="width:700px">${"word ".repeat(90)}</div>`),
  // Cut off, and nobody can scroll to it.
  "/cut": page(`<div style="width:600px">${"word ".repeat(80)}</div>`, "html{overflow-x:hidden}"),
  "/cut-body": page(`<div style="width:600px">${"word ".repeat(80)}</div>`, "body{overflow-x:hidden}"),
  "/cut-twice": page(`<div style="width:600px">${"word ".repeat(80)}</div>`, "html,body{overflow-x:hidden}"),
  "/clip-twice": page(`<div style="width:600px">${"word ".repeat(80)}</div>`, "html,body{overflow-x:clip}"),
  "/clip": page(`<div style="width:600px">${"word ".repeat(80)}</div>`, "body{overflow-x:clip}"),
  "/clip-fits": page(`<p>${"word ".repeat(80)}</p>`, "html,body{overflow-x:clip}"),
  "/private": page(`<div title="dana@example.org" style="width:600px;background:#fff"><p style="font-size:30px">dana@example.org</p>${"word ".repeat(60)}</div>`),
  // Nothing to ask: each of these is no trouble to a reader.
  "/scrolls-itself": page(`<div style="overflow-x:auto" tabindex="0" role="group" aria-label="Hours">${TABLE}</div>`),
  "/parked": page(`<nav aria-label="Menu" style="position:absolute;top:0;left:320px;width:280px"><a href="/a">A</a></nav>`, "body{overflow-x:hidden;position:relative}"),
  "/tooltip": page(`<p style="position:relative">Tip<span style="visibility:hidden;position:absolute;left:100px;white-space:nowrap">${"word ".repeat(20)}</span></p>`),
  "/empty": page(`<div style="width:600px;height:10px"></div>`),
  "/ornament": page(`<img alt="" width="600" height="20" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`),
  "/wide-only": page(`<div class="w">${"word ".repeat(80)}</div>`, ".w{width:900px}@media(max-width:600px){.w{width:auto}}"),
};

let browser: Browser;
let server: Server;
let origin = "";
beforeAll(async () => {
  server = createServer((q, r) => {
    r.setHeader("content-type", "text/html");
    r.end(PAGES[q.url!] ?? "");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  server?.close();
});
const scan = async (path: string, options = {}) => {
  const result = await scanPage(browser, `${origin}${path}`, options);
  expect(result.status).toBe("scanned");
  return { result, asked: result.findings.filter((f) => f.check === TOO_WIDE_CHECK) };
};

describe("a page in a window 320 pixels wide", () => {
  it("asks a person about each element that is wider, once, and fails nothing", async () => {
    const { result, asked } = await scan("/box");
    expect(asked).toMatchObject([{ outcome: "needsReview", label: "own-review", criteria: ["1.4.10"], scored: true, nodePath: "/html[1]/body[1]/main[1]/div[1]", evidence: "scroll" }]);
    expect(result.tooWide).toMatchObject({ asked: [{ nodePath: "/html[1]/body[1]/main[1]/div[1]", cut: false }] });
    // How far the text in it reaches, which is at most the box.
    expect(result.tooWide!.asked[0]!.right).toBeGreaterThan(540);
    expect(result.tooWide!.asked[0]!.right).toBeLessThanOrEqual(620);
    expect(result.score).toMatchObject({ failed: 0, needsReview: 1 });
    expect(result.score!.score).toBeLessThan(100);
    expect(result.score!.criteria.find((c) => c.criterion === "1.4.10")!.outcome).toBe("needsReview");
    expect((await scan("/two")).asked.map((f) => f.nodePath)).toEqual(["/html[1]/body[1]/main[1]/div[1]", "/html[1]/body[1]/main[1]/div[2]"]);
  });

  it("finds a word that sticks out of a box that fits, and a table", async () => {
    expect((await scan("/word")).asked.map((f) => f.nodePath)).toEqual(["/html[1]/body[1]/main[1]/h2[1]"]);
    expect((await scan("/table")).asked.map((f) => f.nodePath)).toEqual(["/html[1]/body[1]/main[1]/table[1]"]);
  });

  it("says when the rest is cut off and cannot be scrolled to", async () => {
    for (const path of ["/cut", "/cut-body", "/cut-twice", "/clip-twice", "/clip"]) {
      const { result, asked } = await scan(path);
      expect(asked).toMatchObject([{ evidence: "cut" }]);
      expect(result.tooWide!.asked).toMatchObject([{ cut: true }]);
    }
  });

  it.concurrent.each(["/fits", "/clip-fits", "/scrolls-itself", "/parked", "/tooltip", "/empty", "/ornament", "/wide-only"])("asks nothing about %s", async (path) => {
    const { result, asked } = await scan(path);
    expect(asked).toEqual([]);
    expect(result.tooWide).toEqual({ asked: [] });
    expect(result.score!.criteria.find((c) => c.criterion === "1.4.10")!.outcome).toBe("notApplicable");
  });

  it("gives the same answer each time, and leaves the engines' results and the page's picture as they were", async () => {
    const [a, b] = await Promise.all([scan("/box", { screenshot: true }), scan("/box", { screenshot: true })]);
    expect(a.result.tooWide!.asked).toEqual(b.result.tooWide!.asked);
    expect(a.result.screenshot!.width).toBeGreaterThanOrEqual(1280);
    expect(a.result.findings.map((f) => f.fingerprint)).toEqual(b.result.findings.map((f) => f.fingerprint));
  });

  it("keeps a picture of it as it looks there, with personal data covered", async () => {
    const { result, asked } = await scan("/private", { screenshot: true });
    expect(asked[0]!.snippet).not.toContain("dana@");
    const [picture] = result.tooWide!.pictures!;
    expect(picture).toMatchObject({ nodePath: asked[0]!.nodePath });
    // The whole width of the window, whatever part of it the element takes.
    expect(picture!.width).toBe(320);
    // The address was drawn in black on white: where it stood is one grey.
    const pixels = decodePng(picture!.png);
    const grey = Array.from({ length: pixels.width }, (_, x) => pixels.at(x, 35)).filter(([r, g, b]) => r === 118 && g === 118 && b === 118).length;
    expect(grey).toBeGreaterThan(150);
    expect((await scan("/box")).result.tooWide!.pictures).toBeUndefined();
  });
});

describe("what the automated tests are said to cover", () => {
  it("does not count a requirement that a person is only asked about", () => {
    const map = loadRuleMap();
    expect(scoredCriteria(map).map((c) => c.id)).toContain("1.4.10");
    expect(notTestable(map)).toContain("1.4.10");
  });
});
