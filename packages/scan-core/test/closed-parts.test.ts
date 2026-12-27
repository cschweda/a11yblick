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
      expect(result.score!.score).toBeLessThan(100);
    } finally {
      settings.maxMarkupChars = usual;
    }
  });
});
