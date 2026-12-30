import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CROSS_CHECK_VERSION, crossCheck, crossRules, notYetAsked, readCrossCheck } from "../src/cross-check.ts";
import { agent, installAgent } from "../src/render.ts";
import { loadRuleMap } from "../src/rule-map.ts";
import type { Finding } from "../src/types.ts";

// IBM's Equal Access engine beside the two that make the score. What it says
// is compared and asked about; it never decides anything (design §5.14).

const map = loadRuleMap();
let browser: Browser;
beforeAll(async () => void (browser = await chromium.launch()));
afterAll(() => browser.close());

async function check(body: string, findings: Partial<Finding>[] = [], options: { head?: string; capMs?: number } = {}) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!doctype html><html lang="en"><head><title>A page</title>${options.head ?? ""}</head><body><main><h1>Heading</h1>${body}</main></body></html>`);
    await installAgent(page);
    await agent(page, "begin");
    return { got: await crossCheck(page, findings as Finding[], map, options.capMs), html: await page.content(), left: await page.evaluate("typeof ace") };
  } finally {
    await page.close();
  }
}

const IMG = "/html[1]/body[1]/main[1]/img[1]";

describe("the cross-check by a third engine", () => {
  it("fails what is wrong and passes what is right, by success criterion", async () => {
    const { got } = await check('<img src="data:," width="50" height="50"><a href="/x">Read more about parks</a>');
    expect(got.version).toBe(CROSS_CHECK_VERSION);
    expect(got.criteria["1.1.1"]).toBe("failed");
    expect(got.criteria["3.1.1"]).toBe("passed");
    expect(Object.keys(got.criteria).every((id) => map.criteria.find((c) => c.id === id)?.level !== "AAA")).toBe(true);
  });

  it("asks a person once about a failure whose element cannot be found again", () => {
    const failed = ["/a[1]", "/a[2]"].map((path) => ({ rule: "img_alt_valid", path, message: "The image has no alternative" }));
    const got = notYetAsked(failed, [{ path: null }, { path: null }], [], map);
    expect(got.unplaced).toBe(2);
    expect(got.alone).toHaveLength(1);
    expect(got.alone[0]).toMatchObject({ check: "ibm-img_alt_valid", nodePath: null, snippet: null, outcome: "needsReview", label: "ibm-only", criteria: ["1.1.1"], scored: true });
    expect(got.alone[0]!.fingerprint).toBeTruthy();
    // One fewer, or another one, is another question to whoever passed it; the same ones are not.
    const evidence = (list: typeof failed) => notYetAsked(list, list.map(() => ({ path: null })), [], map).alone[0]!.evidence;
    expect(evidence([...failed].reverse())).toBe(got.alone[0]!.evidence);
    expect(evidence(failed.slice(0, 1))).not.toBe(got.alone[0]!.evidence);
  });

  it("asks a person about a failure only it reports, with the element", async () => {
    const { got } = await check('<img src="data:," width="50" height="50">');
    const asked = got.alone.find((f) => f.nodePath === IMG)!;
    expect(asked).toMatchObject({ outcome: "needsReview", label: "ibm-only", foundBy: [], criteria: ["1.1.1"], scored: true });
    expect(asked.check).toMatch(/^ibm-/);
    expect(asked.snippet).toContain("<img");
    expect(asked.fingerprint).toBeTruthy();
    expect(asked.message.length).toBeGreaterThan(5);
  });

  it("finds an element inside a frame or a shadow tree", async () => {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html lang="en"><head><title>t</title></head><body><main><h1>H</h1><div id="h"></div><iframe title="A frame" srcdoc="<html lang=en><img src=x></html>"></iframe></main><script>document.getElementById("h").attachShadow({ mode: "open" }).innerHTML = "<img src=x>"</script></body></html>`);
    await page.waitForFunction(() => document.querySelector("iframe")?.contentDocument?.querySelector("img"));
    await installAgent(page);
    await agent(page, "begin");
    const got = await crossCheck(page, [], map);
    expect(got.unplaced).toBe(0);
    expect(got.alone.filter((f) => f.check === "ibm-img_alt_valid").map((f) => f.nodePath).sort()).toEqual([expect.stringContaining("div[1]/shadow-root()"), expect.stringContaining("iframe[1]/document-node()")]);
    await page.close();
  });

  it("does not ask about one the score already counts, or that a person is already asked about", async () => {
    for (const outcome of ["failed", "needsReview"] as const) {
      const { got } = await check('<img src="data:," width="50" height="50">', [{ nodePath: IMG, outcome, criteria: ["1.1.1"] }]);
      expect(got.alone.filter((f) => f.nodePath === IMG)).toEqual([]);
      expect(got.criteria["1.1.1"]).toBe("failed");
    }
    // Passed by the two that score: a disagreement, so a person is asked.
    const { got } = await check('<img src="data:," width="50" height="50">', [{ nodePath: IMG, outcome: "passed", criteria: ["1.1.1"] }]);
    expect(got.alone.some((f) => f.nodePath === IMG)).toBe(true);
  });

  it("leaves the page as it was, and nothing of its own on it", async () => {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html lang="en"><title>t</title><body><img src="data:,"><button></button></body></html>');
    await installAgent(page);
    const before = await page.content();
    await crossCheck(page, [], map);
    expect(await page.content()).toBe(before);
    expect(await page.evaluate("typeof ace")).toBe("undefined");
    await page.close();
  });

  it("leaves out the one rule that takes the time and can never fail a page, and runs every other", async () => {
    // As the sites it is for have: IBM's rule for a visible focus compared each element with each style rule, and took
    // the whole time limit on the server. It can only pass or ask, never fail (config: scanning.crossCheck.leaveOut).
    const styles = Array.from({ length: 10_000 }, (_, i) => `.a${i} > .b${i}:hover, .c${i} .d${i}:focus { color: #${String(i).padStart(6, "0")} }`).join("\n");
    const body = `<img src="data:," width="50" height="50"><button></button>${"<p>Words <a href='/x'>about parks</a></p>".repeat(150)}`;
    const { got } = await check(body, [], { head: `<style>${styles}</style>` });
    expect(got.answers.some((a) => a.rule === "style_focus_visible")).toBe(false);
    expect(crossRules().has("style_focus_visible")).toBe(false);
    expect(got.criteria).toMatchObject({ "1.1.1": "failed", "4.1.2": "failed", "3.1.1": "passed" });
    // Beside the package as it comes, on the same page.
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html lang="en"><head><title>A page</title><style>${styles}</style></head><body><main><h1>Heading</h1>${body}</main></body></html>`);
    const source = readFileSync(createRequire(import.meta.url).resolve("accessibility-checker-engine/ace.js"), "utf8");
    const all = (await page.evaluate(`(async () => { ${source}\n; const r = await new ace.Checker().check(document, ["WCAG_2_1"]); return r.results.filter((x) => x.value[0] === "VIOLATION").map((x) => x.ruleId); })()`)) as string[];
    await page.close();
    expect(all).toContain("style_focus_visible");
    expect([...new Set(got.answers.map((a) => a.rule))].sort()).toEqual([...new Set(all)].filter((id) => id !== "style_focus_visible").sort());
  }, 60_000);

  it("gives up in time, and says so by throwing", async () => {
    await expect(check(`${"<p><a href='#'>x</a></p>".repeat(3000)}`, [], { capMs: 1 })).rejects.toThrow(/too long/);
  });

  it("believes nothing the page makes up", () => {
    expect(() => readCrossCheck(null)).toThrow();
    expect(() => readCrossCheck({ passed: {}, unsure: {}, failed: "all" })).toThrow();
    const got = readCrossCheck({ passed: { "not-a-rule": 5, img_alt_valid: 1 }, unsure: {}, failed: [{ rule: "not-a-rule", path: "/html[1]", message: "x" }, { rule: "img_alt_valid", path: "/html[1]", message: "call 312-555-0199" }] });
    expect(got.passed).toEqual(["img_alt_valid"]);
    expect(got.failed).toHaveLength(1);
    expect(got.failed[0]!.message).toContain("[phone]");
  });
});

describe("a scan with the third engine", () => {
  it("has the same score, findings and results as one without it", async () => {
    const { scanPage } = await import("../src/scan.ts");
    const { createServer } = await import("node:http");
    const server = createServer((_req, res) => void res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><html lang="en"><head><title>Page</title></head><body><main><h1>Heading</h1><img src="data:," width="50" height="50"><p style="color:#999">Faint words</p></main></body></html>'));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    const config = (await import("../../../a11yblick.config.ts")).scanning as { crossCheck: { run: boolean } };
    try {
      const withIt = await scanPage(browser, url);
      config.crossCheck.run = false;
      const without = await scanPage(browser, url);
      expect(withIt.crossCheck?.criteria["1.1.1"]).toBe("failed");
      expect(without.crossCheck).toBeUndefined();
      for (const part of ["findings", "results", "status"] as const) expect(withIt[part], part).toEqual(without[part]);
      // It fails nothing. A check leaves the passed ones only while a question of its own about it is open.
      const asked = new Set(withIt.crossCheck!.alone.flatMap((f) => f.criteria));
      expect(withIt.score!.failed).toBe(without.score!.failed);
      withIt.score!.criteria.forEach((c, i) => {
        const was = without.score!.criteria[i]!;
        expect(c.outcome, c.criterion).toBe(was.outcome === "passed" && asked.has(c.criterion) ? "needsReview" : was.outcome);
      });
    } finally {
      config.crossCheck.run = true;
      server.close();
    }
  }, 60_000);
});

describe("a page it cannot finish", () => {
  it("is let go at the limit, so the steps after it do not wait", async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      // A page whose own script never gives the engine an answer.
      await page.setContent('<!doctype html><html lang="en"><title>x</title><p>text</p>');
      await page.evaluate(() => void Object.defineProperty(document, "documentElement", { configurable: true, get() { const end = Date.now() + 15_000; while (Date.now() < end); return null; } }));
      await expect(crossCheck(page, [], loadRuleMap(), 500)).rejects.toThrow("too long");
      const from = Date.now();
      expect(await page.evaluate(() => 1 + 1)).toBe(2);
      expect(Date.now() - from).toBeLessThan(2_000);
    } finally {
      await context.close();
    }
  }, 40_000);
});
