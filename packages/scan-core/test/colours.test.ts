import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLOUR_PAIR_CHECK, LINK_TYPEFACE_CHECK } from "../src/own.ts";
import { agent, installAgent } from "../src/render.ts";
import { scanPage } from "../src/scan.ts";

// Design §5.18: what neither engine asks about colour.
const page = (css: string, body = "<p>Open every day.</p>", head = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Office</title>${head}<style>${css}</style></head><body><main><h1>Office</h1>${body}</main></body></html>`;
const BOTH = "body{color:#000;background:#fff}";
const link = (style: string, text = "") => page(`body{color:#1a1a1a;background:#fff;font-family:Arial}a{color:#1a1a80;text-decoration:none;${style}}`, `<p${text}>Before you apply, please read <a href="/rules">the program rules</a> with care.</p>`);

/** A colour without the other: W3C failure F24. */
const ONE_SIDED: Record<string, string> = {
  "only a text color": page("body{color:#333}"),
  "only a background": page("body{background:#fff}"),
  "black, set by the page, and no background": page("body{color:#000}"),
  "a background, and a transition on the text": page("body{background:#fff}h1,p{transition:color 2s}"),
  "one heading without a color": page("body{background:#fff}p{color:#333}"),
  "only a background, on a page that asks for dark": page("body{background:#fff}", undefined, '<meta name="color-scheme" content="light dark">'),
};
const SOUND: Record<string, string> = {
  "both on the body": page(BOTH),
  "neither": page(""),
  "both on html": page("html{color:#111;background:#fefefe}"),
  "the text's color on the elements, the background on the body": page("body{background:#fff}h1,p{color:#222}"),
  "a link in the browser's own blue": page(BOTH, '<p>Read <a href="/a">the rules</a> first.</p>'),
  "a background picture": page("body{color:#333;background-image:linear-gradient(#fff,#eee)}"),
  "a see-through stripe on a plain page": page("p{background:rgba(0,0,0,.05)}"),
  "the browser's own button and field": page("", '<p><button>Go</button> <label>Name <input value="x"></label> <label>Note <textarea>Hi</textarea></label></p>'),
  "light-dark() for both": page("html{color-scheme:light dark}body{color:light-dark(#111,#eee);background:light-dark(#fff,#111)}"),
  "the browser's names for both": page("body{color:CanvasText;background:Canvas}"),
  "text nobody sees": page("body{background:#fff}h1,p{color:#222}", '<p>Hi</p><div style="display:none">Hidden</div><div style="visibility:hidden">Hidden</div>'),
};
const ASKED: Record<string, string> = { "another typeface and a close color": link("font-family:Helvetica,Verdana"), "typewriter letters": link("font-family:monospace,monospace"), "a small box with space around it, which no engine takes for a link in a sentence": link("display:inline-flex;align-items:center;vertical-align:middle;padding:4px 8px;min-height:44px"), "a typeface on the words, not the link": link("", ' style="font-family:Verdana"').replace("text-decoration:none;", "text-decoration:none;font-family:Arial;") };
const NOT_ASKED: Record<string, string> = {
  underlined: link("font-family:Verdana;text-decoration:underline"),
  bold: link("font-family:Verdana;font-weight:700"),
  "a border below": link("font-family:Verdana;border-bottom:1px solid"),
  "a color 3 to 1 away": link("font-family:Verdana;color:#6a6aff"),
  "the same color as the text": link("font-family:Verdana;color:#1a1a1a"),
  "raised, as a footnote is": link("font-family:Verdana;vertical-align:super"),
  "a mark in front": link("font-family:Verdana").replace("</style>", 'a::before{content:"→"}</style>'),
  "a menu, not a sentence": page(BOTH + "a{color:#1a1a80;text-decoration:none;font-family:Verdana}", '<ul><li><a href="/a">Grants</a></li><li><a href="/b">News</a></li></ul>'),
};
const all = Object.values({ ...ONE_SIDED, ...SOUND, ...ASKED, ...NOT_ASKED, plain: link("") });

let browser: Browser;
let server: Server;
let origin = "";
beforeAll(async () => {
  server = createServer((q, r) => void r.setHeader("content-type", "text/html").end(all[Number(q.url!.slice(1))] ?? page(BOTH)));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  server?.close();
});
const scan = async (html: string) => {
  const result = await scanPage(browser, `${origin}/${all.indexOf(html)}`);
  expect(result.status).toBe("scanned");
  return { result, sided: result.findings.filter((f) => f.check === COLOUR_PAIR_CHECK), links: result.findings.filter((f) => f.check === LINK_TYPEFACE_CHECK) };
};

describe("one of two colors", () => {
  it.each(Object.entries(ONE_SIDED))("fails 1.4.3 once: %s", { timeout: 30_000 }, async (_name, html) => {
    const { result, sided } = await scan(html);
    expect(sided).toMatchObject([{ outcome: "failed", label: "own-check", scored: true, criteria: ["1.4.3"], foundBy: [] }]);
    expect(result.score!.criteria.find((c) => c.criterion === "1.4.3")?.outcome).toBe("failed");
  });
  it.each(Object.entries(SOUND))("is no failure: %s", { timeout: 30_000 }, async (_name, html) => {
    expect((await scan(html)).sided).toEqual([]);
  });
  it("is one issue, whichever text comes first", { timeout: 30_000 }, async () => {
    const prints = await Promise.all([ONE_SIDED["only a background"]!, ONE_SIDED["only a text color"]!].map(async (html) => (await scan(html)).sided[0]!.fingerprint));
    expect(new Set(prints).size).toBe(1);
  });
});

describe("a link that only its color and typeface tell apart", () => {
  it.each(Object.entries(ASKED))("is put to a person: %s", { timeout: 30_000 }, async (_name, html) => {
    const { result, links } = await scan(html);
    expect(links).toMatchObject([{ outcome: "needsReview", label: "own-review", scored: true, criteria: ["1.4.1"] }]);
    expect(result.findings.filter((f) => f.outcome === "failed" && f.scored)).toEqual([]);
    expect(result.score!.score).not.toBe(100);
  });
  it.each(Object.entries(NOT_ASKED))("is not asked about: %s", { timeout: 30_000 }, async (_name, html) => {
    expect((await scan(html)).links).toEqual([]);
  });
  it("is left to the engines when they fail it", { timeout: 30_000 }, async () => {
    const { result, links } = await scan(link(""));
    expect(result.findings.some((f) => f.outcome === "failed" && f.criteria.includes("1.4.1"))).toBe(true);
    expect(links).toEqual([]);
  });
});

describe("the page, once its colors were looked at", () => {
  it.each(["", ' style="color-scheme: light; margin: 0px"'])("is as it was before: <html%s>", { timeout: 30_000 }, async (root) => {
    const tab = await browser.newPage();
    await tab.setContent(page("body{background:#fff}p{transition:color 1s}").replace("<html", `<html${root}`));
    await tab.evaluate(`{ const own = new CSSStyleSheet(); own.replaceSync("p { margin: 3px }"); document.adoptedStyleSheets = [own]; globalThis.own = own; }`);
    const state = `[document.documentElement.outerHTML, document.adoptedStyleSheets.length, document.adoptedStyleSheets[0] === own, getComputedStyle(document.querySelector("p")).transitionDuration]`;
    const before = await tab.evaluate(state);
    await installAgent(tab);
    expect(await agent(tab, "colours", 10, "")).toMatchObject({ sided: { ground: true } });
    expect(await tab.evaluate(state)).toEqual(before);
    await tab.close();
  });
});
