import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { CLOSED_PART_CHECK } from "../src/own.ts";
import { scanPage } from "../src/scan.ts";

// A closed shadow root is a part of a page no engine can enter (design §5.16).
// What is in it is not tested, so a person is asked, and the page is not 100.

const page = (body: string, script = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Office</title></head><body><main><h1>Office</h1><p>Open every day.</p>${body}</main><script>const closed = (el, html) => { const r = el.attachShadow({ mode: "closed" }); r.innerHTML = html; return r; }; const at = (id) => document.getElementById(id);${script}</script></body></html>`;
const PAGES: Record<string, string> = {
  "/button": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<style>b{color:red}</style><button></button>')`),
  "/two": page(`<x-chat id="a"></x-chat><x-map id="b"></x-map>`, `closed(at("a"), "<button>Chat</button>"); closed(at("b"), "Only words")`),
  // One inside another is one question, about the outer one.
  "/nested": page(`<x-chat id="a"></x-chat>`, `const r = closed(at("a"), "<div></div>"); closed(r.firstChild, "<button></button>")`),
  // A closed part inside an open one is found, and named through it.
  "/in-open": page(`<x-chat id="a"></x-chat>`, `const r = at("a").attachShadow({ mode: "open" }); r.innerHTML = "<div></div>"; closed(r.firstChild, "<button>Go</button>")`),
  // The host itself has no box; what is in it has.
  "/contents": page(`<x-chat id="a" style="display:contents"></x-chat>`, `closed(at("a"), "<button>Go</button>")`),
  // Nothing in them that the engines have not read.
  "/none": page(`<x-a id="a"></x-a><x-b id="b"><p>In the page itself.</p></x-b><x-c id="c" style="display:none"></x-c><input aria-label="Name"><video controls width="200" height="100" aria-label="Clip"></video>`, `closed(at("a"), "<style>p{}</style> "); closed(at("b"), "<style>p{}</style><slot></slot>"); closed(at("c"), "<button></button>")`),
  "/open": page(`<x-chat id="a"></x-chat>`, `at("a").attachShadow({ mode: "open" }).innerHTML = "<button>Go</button>"`),
  // The same chat box, with ids made up on each visit; another button in it; and a part of a part.
  "/same": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<style>b{color:red}</style><button id="x' + Math.random() + '"></button>')`),
  "/other": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<style>b{color:red}</style><button></button><a href="/help"></a>')`),
  "/label": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<style>b{color:red}</style><button aria-labelledby="y' + Math.random() + '"></button>')`),
  "/deeper": page(`<x-chat id="a" class="chat"></x-chat>`, `const r = closed(at("a"), '<style>b{color:red}</style><button></button><span></span>'); closed(r.lastChild, "<b>1</b>")`),
  "/deeper-other": page(`<x-chat id="a" class="chat"></x-chat>`, `const r = closed(at("a"), '<style>b{color:red}</style><button></button><span></span>'); closed(r.lastChild, "<u>1</u>")`),
  // The same again but for what it looks like, what its label points at, and the end of a long text.
  "/styled": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<style>b{color:blue}</style><button></button>')`),
  "/faint": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<style>b{color:red}</style><button style="opacity:0"></button>')`),
  "/named": page(`<x-chat id="a" class="chat"></x-chat>`, `const n = "z" + Math.random(); closed(at("a"), '<b id="' + n + '">Chat</b><i>Close</i><button aria-labelledby="' + n + '"></button>')`),
  "/named-other": page(`<x-chat id="a" class="chat"></x-chat>`, `const n = "z" + Math.random(); closed(at("a"), '<b>Chat</b><i id="' + n + '">Close</i><button aria-labelledby="' + n + '"></button>')`),
  "/named-none": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), '<b>Chat</b><i>Close</i><button aria-labelledby="gone"></button>')`),
  "/long": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), "<p>" + "word ".repeat(5000) + "one</p>")`),
  "/long-other": page(`<x-chat id="a" class="chat"></x-chat>`, `closed(at("a"), "<p>" + "word ".repeat(5000) + "two</p>")`),
  "/private": page(`<x-chat id="a" title="dana@example.org"></x-chat>`, `closed(at("a"), "<p>Secret words</p>")`),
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
const scan = async (path: string) => {
  const result = await scanPage(browser, `${origin}${path}`);
  expect(result.status).toBe("scanned");
  return { result, asked: result.findings.filter((f) => f.check === CLOSED_PART_CHECK) };
};

describe("a part of a page that is closed to every engine", () => {
  it("is a question for a person, and keeps the page from 100", async () => {
    const { result, asked } = await scan("/button");
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ outcome: "needsReview", label: "own-review", criteria: ["4.1.2"], scored: true, landmark: "main", foundBy: [] });
    expect(asked[0]!.nodePath).toBe("/html[1]/body[1]/main[1]/x-chat[1]");
    expect(asked[0]!.snippet).toContain('class="chat"');
    expect(result.score!.score).toBeLessThan(100);
    expect(result.score!.failed).toBe(0);
    expect(result.score!.needsReview).toBeGreaterThan(0);
  });
  it("is asked about once for each", async () => {
    expect((await scan("/two")).asked.map((f) => f.nodePath)).toEqual(["/html[1]/body[1]/main[1]/x-chat[1]", "/html[1]/body[1]/main[1]/x-map[1]"]);
    expect((await scan("/nested")).asked.map((f) => f.nodePath)).toEqual(["/html[1]/body[1]/main[1]/x-chat[1]"]);
  });
  it("is found inside an open part, and where the element around it has no box", async () => {
    expect((await scan("/in-open")).asked.map((f) => f.nodePath)).toEqual(["/html[1]/body[1]/main[1]/x-chat[1]/shadow-root()/div[1]"]);
    expect((await scan("/contents")).asked).toHaveLength(1);
  });
  it("is the same issue on the next visit", async () => {
    const [one, two] = [await scan("/button"), await scan("/button")];
    expect(one.asked[0]!.fingerprint).toBeTruthy();
    expect(one.asked[0]!.fingerprint).toBe(two.asked[0]!.fingerprint);
  });
  it("carries a mark of what is in it, which changes when that does", async () => {
    const [one, same, other, deeper, deeperOther, label] = await Promise.all(["/button", "/same", "/other", "/deeper", "/deeper-other", "/label"].map(async (path) => (await scan(path)).asked[0]!));
    expect(one!.evidence).toMatch(/^[0-9a-f]{32}$/);
    expect(same!.evidence).toBe(one!.evidence);
    expect(other!.fingerprint).toBe(one!.fingerprint); // the same question, about something else now
    expect(new Set([one, other, deeper, deeperOther, label].map((f) => f!.evidence)).size).toBe(5);
    expect((await scan("/label")).asked[0]!.evidence).toBe(label!.evidence);
  });
  it("has another mark when its style, the target of a label or the end of a long text changes", async () => {
    const paths = ["/button", "/styled", "/faint", "/named", "/named-other", "/named-none", "/long", "/long-other"];
    const marks = async () => Promise.all(paths.map(async (path) => (await scan(path)).asked[0]!.evidence));
    const first = await marks();
    expect(new Set(first).size).toBe(paths.length);
    expect(await marks()).toEqual(first);
  });
  it("is not asked about when nothing in it is hidden from the engines", async () => {
    expect((await scan("/none")).asked).toEqual([]);
    expect((await scan("/open")).asked).toEqual([]);
  });
  it("keeps nothing of what is inside, nor an address on the element", async () => {
    const said = JSON.stringify((await scan("/private")).asked);
    expect(said).toContain("x-chat");
    expect(said).not.toMatch(/Secret|dana@/);
  });
});

describe("a page too large to be looked through for such parts", () => {
  it("is itself the question: it is not said to have none", async () => {
    const settings = config.scanning.picture as { maxMarkupChars: number };
    const usual = settings.maxMarkupChars;
    settings.maxMarkupChars = 100;
    try {
      const { result, asked } = await scan("/open");
      expect(asked.map((f) => f.nodePath)).toEqual(["/html[1]"]);
      // What is in it could not be seen, so neither could a change of it: a pass covers this visit and no other.
      expect(asked[0]!.evidence).toBeTruthy();
      expect((await scan("/open")).asked[0]!.evidence).not.toBe(asked[0]!.evidence);
      expect(result.score!.score).toBeLessThan(100);
    } finally {
      settings.maxMarkupChars = usual;
    }
  });
});
