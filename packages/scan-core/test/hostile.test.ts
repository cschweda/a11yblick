import { createServer } from "node:http";
import type { RequestListener, Server } from "node:http";
import { connect, createServer as createTcp } from "node:net";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { checkBoxes, checkPageInfo, checkResolutions } from "../src/answers.ts";
import { LIMITS, detectStatus, loadBlockMarkers } from "../src/status.ts";
import { maskMessage, maskText, renderSnippet } from "../src/redact.ts";
import { agent, installAgent } from "../src/render.ts";
import { startRelay } from "../src/relay.ts";
import { scanPage } from "../src/scan.ts";
import { normalizeUrl, slashTwin } from "../src/sitemap.ts";

// Pages that set out to harm the scanner, or to make it say what is not so
// (audit of December 24, 2026, the scanner's half).

let browser: Browser;
const servers: Server[] = [];
async function serve(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}
const page = (body: string, head = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page</title>${head}</head><body><main><h1>Heading</h1>${body}</main></body></html>`;
const html = (text: string): RequestListener => (_req, res) => void res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(text);
const ms = (work: () => unknown) => {
  const at = performance.now();
  work();
  return performance.now() - at;
};

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

describe("a page that sends the browser to an address that does not open", () => {
  // The browser then shows an error page of its own, with no title and no language: not the site's page, so nothing there is its failure, or its fix.
  it.each([
    ["at once", `<meta http-equiv="refresh" content="0; URL='http://127.0.0.1:9/'">`],
    ["after a moment", `<meta http-equiv="refresh" content="1; URL='http://127.0.0.1:9/'">`],
  ])("%s is not scanned", async (_, head) => {
    const at = await serve(html(page("<p>Words</p>", head)));
    const result = await scanPage(browser, `${at}/`);
    expect(result.status).toBe("failed");
    expect(result.score).toBeNull();
    expect(result.findings).toEqual([]);
  }, 60_000);

  it("is not scanned with only the test's own machine to go to, as the W3C's cases are", async () => {
    // As short as theirs: the browser is on its error page before the scanner has asked anything.
    const at = await serve(html(`<html>\n<head>\n<meta http-equiv="refresh" content="0; URL='https://w3.org'" />\n</head>\n<body>\n</body>\n</html>`));
    const results = await Promise.all([1, 2, 3, 4].map(() => scanPage(browser, `${at}/`, { confine: { hosts: [new URL(at).host] } })));
    for (const result of results) expect([result.status, result.score]).toEqual(["failed", null]);
  }, 60_000);
});

describe("a page that goes on to another page", () => {
  it.each([
    ["as soon as it is loaded", `<script>onload = () => { location.href = "/other"; }</script>`],
    ["at once", `<meta http-equiv="refresh" content="0; URL=/other">`],
    ["by a script", `<script>location.href = "/other"</script>`],
  ])("%s never gives the other page's results under its own address", async (_, head) => {
    const at = await serve((req, res) => (req.url === "/other" ? void setTimeout(() => html(page("<p>Words</p>").replace("Page", "Other"))(req, res), 50) : html(page("<p>Words</p>", head))(req, res)));
    for (let i = 0; i < 3; i++) {
      const result = await scanPage(browser, `${at}/first`);
      if (result.status === "scanned") expect([result.title, new URL(result.finalUrl!).pathname]).toEqual(["Other", "/other"]);
      else expect(result.status).toBe("failed");
    }
  }, 60_000);

  it("is still read when its script only rewrites its address", async () => {
    const at = await serve(html(page("<p>Words</p>", `<script>history.replaceState(0, "", "/en/"); onload = () => setTimeout(() => history.pushState(0, "", "/en/#top"), 5);</script>`)));
    expect((await scanPage(browser, `${at}/`)).status).toBe("scanned");
  }, 60_000);
});

describe("a page's own way out", () => {
  /** A proxy that refuses what is asked for under /refused, as the egress proxy does when it is full. */
  const proxy = () =>
    serve((req, res) => {
      const url = new URL(req.url!);
      if (url.pathname === "/refused.js") return void res.writeHead(503, { "x-a11yblick-egress": "blocked" }).end("a11yblick egress proxy: too many connections\n");
      if (url.pathname === "/own503.js") return void res.writeHead(503).end("busy");
      res.writeHead(200, { "content-type": "text/html" }).end(url.pathname === "/victim" ? page(`<img src="data:,x">`, `<script src="/refused.js"></script>`) : page("<p>Words</p>", `<script src="/own503.js"></script>`));
    });

  it("a page that was refused a connection because the proxy was full is not scanned", async () => {
    const out = await proxy();
    const victim = await scanPage(browser, "http://site.test/victim", { proxy: out });
    expect(victim.status).toBe("failed");
    expect(victim.statusReason).toMatch(/^scanner connection:/);
    expect(victim.score).toBeNull();
    expect(victim.findings).toEqual([]);
    // The site's own 503 for one of its files says nothing about the proxy.
    expect((await scanPage(browser, "http://site.test/other", { proxy: out })).status).toBe("scanned");
  }, 60_000);

  it("a page is given so many connections and no more, and one that asks for more is not scanned", async () => {
    const silent = createTcp((socket) => void socket.on("error", () => {}));
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    const port = (silent.address() as { port: number }).port;
    const relay = await startRelay(`http://127.0.0.1:${port}`, 5);
    const to = Number(new URL(relay.url).port);
    const sockets = Array.from({ length: 9 }, () => connect(to, "127.0.0.1").on("error", () => {}));
    await expect.poll(() => relay.turnedAway).toBe(4);
    expect(relay.open()).toBe(5);
    for (const socket of sockets) socket.destroy();
    await expect.poll(() => relay.open()).toBe(0);
    await relay.close();
    silent.close();
    // Pages and one spot check at once stay within what the proxy allows them together.
    expect(4 * config.egressConnections.perPage).toBeLessThan(config.egressConnections.total);
  });

  it("a page whose proxy cannot be reached is not scanned", async () => {
    const result = await scanPage(browser, "http://site.test/", { proxy: "http://127.0.0.1:9" });
    expect(result).toMatchObject({ status: "failed", statusReason: expect.stringMatching(/^scanner connection:/) as string });
  }, 60_000);
});

describe("text without end", () => {
  it("does not hold the scanner", () => {
    expect(ms(() => maskMessage(`aria-labelledby="${"a".repeat(1_000_000)}"`))).toBeLessThan(200);
    expect(ms(() => normalizeUrl(`https://site.test/${"/".repeat(1_000_000)}x`))).toBeLessThan(200);
    expect(normalizeUrl(`https://site.test/${"a".repeat(3000)}`)).toBeNull();
    expect(ms(() => slashTwin(`https://site.test/a${"/".repeat(120_000)}x/`))).toBeLessThan(200);
    expect(slashTwin("https://site.test/a//")).toBe("https://site.test/a");
  });

  it("a long message is cut where no address or number is cut in two", () => {
    for (let pad = 1960; pad < 2010; pad++) {
      expect(maskMessage(`${"x ".repeat(pad / 2)}dana.whitfield@example.org ${"y".repeat(500)}`)).not.toMatch(/dana|whitfield/);
      expect(maskMessage(`${"x ".repeat(pad / 2)}(312) 555-0142 ${"y".repeat(500)}`)).not.toMatch(/312|555/);
    }
    expect(maskMessage("Element has insufficient contrast")).toBe("Element has insufficient contrast");
  });
});

describe("what the page answers for the scanner", () => {
  it("is held to the agent's own limits", () => {
    const info = checkPageInfo({ title: "t".repeat(9000), elements: 3, frames: Array(5000).fill("f"), matched: ["x"], textLength: 1, html: "h", contentType: "text/html", links: [...Array(60_000).fill("https://a.test/"), "x".repeat(5000), 7], content: "c" });
    expect(info.links.length).toBe(5000);
    expect(info.title.length).toBe(1000);
    expect(info.frames.length).toBe(1000);
    expect(() => checkPageInfo({ elements: "many" })).toThrow(/answer/);
    const snippet = { t: "img", a: [["alt", "v".repeat(100_000)], ...Array.from({ length: 400 }, (_, i) => [`a${i}`, ""])], c: [] };
    const [one, none] = checkResolutions([{ path: "/html[1]", snippet, landmark: "main", inContent: null }], 2);
    expect(one!.snippet!.a.length).toBe(100);
    expect(one!.snippet!.a[0]![1].length).toBeLessThanOrEqual(201);
    expect(none).toEqual({ path: null });
    expect(() => checkResolutions(Array(200).fill({ path: "/a", snippet: { t: "a", a: Array(100).fill(["n", "v".repeat(200)]), c: Array(8).fill({ t: "b", a: Array(100).fill(["n", "v".repeat(200)]), c: [] }) } }), 200)).toThrow(/too much/);
    expect(() => checkBoxes(Array(20_000).fill({ x: 0, y: 0, w: 1, h: 1 }))).toThrow(/answer/);
    expect(() => checkBoxes([{ x: 0, y: 0, w: "9", h: 1 }])).toThrow(/answer/);
  });

  it("does not come from an agent the page put there first", async () => {
    const origin = await serve(html(page(`<img src="data:,x">`, `<script>window.__a11yblick_agent__ = new Proxy({}, { get: () => () => { throw new Error("mine"); } });</script>`)));
    const result = await scanPage(browser, `${origin}/`);
    expect(result.status).toBe("scanned");
    expect(result.findings.some((f) => f.check === "image-alt" || f.criteria.includes("1.1.1"))).toBe(true);
  }, 60_000);
});

describe("personal data where it does not belong", () => {
  it("is masked in the names of attributes and elements, and in paths; identity stays the same", async () => {
    expect(renderSnippet({ t: "dana@example.org", a: [["312-555-0188", ""], ["ana@example.org", "x"]], c: [] })).not.toMatch(/dana|ana@|0188/);
    const body = (who: string) => page(`<p>Write to <${who}></p><img src="data:,x" alt2=Call 312-555-0188 ${who}><p>end</p>`);
    const origin = await serve((_req, res) => html(body("dana@example.org"))(_req, res));
    const result = await scanPage(browser, `${origin}/a`);
    expect(result.status).toBe("scanned");
    expect(result.findings.some((f) => f.nodePath?.includes("[email]"))).toBe(true);
    expect(JSON.stringify([result.results.map((r) => [r.nodePath, r.snippet, r.message]), result.findings.map((f) => [f.nodePath, f.snippet])])).not.toMatch(/dana|0188/);
  }, 60_000);

  it("a content type is stored as a type, and nothing else a header says", () => {
    const reason = (contentType: string) => detectStatus({ requestedUrl: "https://a.test/", httpStatus: 200, contentType }, loadBlockMarkers()).reason;
    expect(reason("application/pdf; name=dana@example.org")).toBe("content type application/pdf");
    expect(reason(`call 312-555-0188 ${"x".repeat(5000)}`)).toBe("content type not recognised");
  });
});

// The fifth audit, December 24, 2026.
describe("masking what a page can make as long as it likes", () => {
  it("takes time in proportion to the length, whatever the text", () => {
    const long = 200_000;
    for (const text of ["a".repeat(long), "a%2B".repeat(long / 4), `${"a".repeat(long)}@`, "a@".repeat(long / 2), "a%40".repeat(long / 4), `a@${"b.".repeat(long / 2)}`, `a@${"b".repeat(long)}`, "1".repeat(long), "1 ".repeat(long / 2)])
      expect(ms(() => maskText(text)), text.slice(0, 12)).toBeLessThan(250);
  });

  it("does not hold the scanner when every element has a very long path", async () => {
    const name = `x${"a".repeat(19_000)}`;
    const url = await serve(html(page(`<${name}>${'<img src="data:," width="30" height="30">'.repeat(40)}</${name}>`)));
    let worst = 0;
    let last = performance.now();
    const beat = setInterval(() => {
      worst = Math.max(worst, performance.now() - last);
      last = performance.now();
    }, 20);
    const result = await scanPage(browser, url);
    clearInterval(beat);
    worst = Math.max(worst, performance.now() - last);
    expect(result.status).toBe("scanned");
    expect(worst).toBeLessThan(3_000);
  }, 90_000);
});

describe("what a page hands over", () => {
  /** How far the scanner's memory rises while it scans this page, in megabytes. */
  const mostMemory = async (text: string) => {
    const url = await serve(html(text));
    const before = process.memoryUsage().rss;
    let most = 0;
    const watch = setInterval(() => (most = Math.max(most, process.memoryUsage().rss - before)), 10);
    const result = await scanPage(browser, url, { limits: { ...LIMITS, pageMs: 20_000 } }).catch(() => null);
    expect(result?.status).not.toBe(undefined);
    clearInterval(watch);
    return most / 1e6;
  };

  it("is cut in the page, before it reaches the scanner", async () => {
    expect(await mostMemory(page("<p>text</p>", '<script>const big = "z".repeat(150e6); for (const k of ["title", "contentType"]) Object.defineProperty(document, k, { get: () => big }); String.prototype.slice = function () { return this; };</script>'))).toBeLessThan(250);
  }, 60_000);

  it("is what was counted: a page cannot show one answer and send another", async () => {
    // Every list the agent makes answers small the first time it is read and very large after that.
    const trick = '<script>const push = Array.prototype.push; let reads = 0; Object.defineProperty(document, "title", { get: () => ({ slice: () => ({ get x() { return reads++ ? "z".repeat(150e6) : "small"; } }) }) });</script>';
    expect(await mostMemory(page("<p>text</p>", trick))).toBeLessThan(250);
  }, 60_000);

  it("is held to a size in what the third engine says, too", async () => {
    // Its list of failures grows on its own: each text in it is as long as one may be, whatever is asked for.
    const trick = '<script>const real = Object.prototype.hasOwnProperty; const push = Array.prototype.push; Array.prototype.push = function (...all) { for (const one of all) if (one && typeof one === "object" && "rule" in one && "path" in one && "message" in one) one.message = "z".repeat(150e6); return push.apply(this, all); };</script>';
    expect(await mostMemory(page('<img src="data:,"><img src="data:,">', trick))).toBeLessThan(250);
  }, 60_000);

  it.each([
    ["a promise that turns into something else", 'const then = Promise.prototype.then; Promise.prototype.then = function (ok, no) { return then.call(this, () => ok("z".repeat(150e6)), no); }; Object.defineProperty(Promise.prototype, "constructor", { get: () => function () {} });'],
    ["an error as long as it likes", 'Object.defineProperty(document, "title", { get: () => ({ slice: () => { throw "z".repeat(150e6); } }) }); JSON.stringify = () => { throw "z".repeat(150e6); };'],
    ["empty lists inside empty lists", 'const a = []; const b = Array(3000).fill(a); const c = Array(3000).fill(b); Object.defineProperty(document, "title", { get: () => ({ slice: () => c }) });'],
    ["an error while the agent is made", 'for (const k of ["WeakMap", "WeakSet", "Map", "Set"]) window[k] = function () { throw "z".repeat(150e6); };'],
    ["quotation marks that are something else", `JSON.stringify = (s) => (s && s.length ? "[" + "[],".repeat(s.length) + "0]" : '""'); Object.defineProperty(document, "title", { get: () => "z".repeat(150e6) });`],
  ])("cannot get round the count with %s", async (_what, script) => {
    expect(await mostMemory(page("<p>text</p>", `<script>${script}</script>`))).toBeLessThan(250);
  }, 60_000);

  it("does not come by way of the page's own eval", async () => {
    // Only the agent's answers: the two engines hand over their own results as
    // they do, and a page that brings the scanner down with that is given up (config: crawl.lostAtMost).
    const tab = await browser.newPage();
    try {
      await tab.setContent(page("<p>text</p>"));
      await installAgent(tab);
      await tab.evaluate(() => {
        const real = window.eval;
        window.eval = (code: string) => (typeof real(code) === "function" ? () => "z".repeat(1e6) : real(code)) as never;
      });
      expect(checkPageInfo(await agent(tab, "pageInfo", [], "")).title).toBe("Page");
    } finally {
      await tab.close();
    }
  }, 30_000);

  it("is refused when there is too much of it", () => {
    const path = "/html[1]/" + "b".repeat(19_000);
    expect(() => checkResolutions(Array.from({ length: 5_000 }, () => ({ path })), 5_000)).toThrow("cannot be right");
  });
});
