import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyExceptions, loadExceptions } from "../src/exceptions.ts";
import { loadRuleMap } from "../src/rule-map.ts";
import { scanPage } from "../src/scan.ts";

// Where an engine fails what the W3C's own rule passes (rule-map/exceptions.json, design §5.8).

let browser: Browser;
beforeAll(async () => void (browser = await chromium.launch()));
afterAll(() => browser.close());

const CHECK = "aria-required-children";
async function scan(body: string) {
  const context = await browser.newContext();
  const server = (await import("node:http")).createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html lang="en"><head><title>A page</title></head><body><main><h1>Heading</h1>${body}</main></body></html>`));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const result = await scanPage(browser, `http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    expect(result.status).toBe("scanned");
    return { result, found: result.findings.filter((f) => f.check === CHECK) };
  } finally {
    await context.close();
    server.close();
  }
}

describe("an exception by the W3C's rule", () => {
  it("passes an empty list that Alfa fails, and says so", async () => {
    const { result, found } = await scan('<ol class="later"></ol>');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ outcome: "passed", exception: "bc4a75" });
    expect(result.score!.score).toBe(100);
    // What the engine said is kept as it said it, and its own figure is its own.
    expect(result.results.find((r) => r.ruleId === "sia-r68")!.outcome).toBe("failed");
    const row = result.engineComparison.find((c) => c.criterion === "1.3.1")!;
    expect(row.alfa.outcome).toBe("failed");
    expect(row.differences.find((d) => d.check === CHECK)).toMatchObject({ kind: "w3c-exception", count: 1 });
  }, 30_000);

  it("does not pass a list with anything in it that is not an item", async () => {
    for (const inside of ["<div>Words</div>", "Words", '<span id="x"></span>']) {
      const { found } = await scan(`<ol>${inside}</ol>`);
      expect(found.some((f) => f.outcome === "failed" && !f.exception), inside).toBe(true);
    }
    const owned = await scan('<div role="list" aria-owns="x"></div><p id="x">Not an item</p>');
    expect(owned.found.every((f) => !f.exception)).toBe(true);
  }, 60_000);

  it("never overrules the other engine", () => {
    const base = { check: CHECK, criteria: ["1.3.1"], level: "A", nodePath: "/ol[1]", hasTarget: true, snippet: null, snippetTree: null, landmark: null, inContent: null, message: "", empty: true } as const;
    const out = applyExceptions([{ ...base, criteria: ["1.3.1"], engine: "alfa", ruleId: "sia-r68", outcome: "failed" }, { ...base, criteria: ["1.3.1"], engine: "axe", ruleId: "aria-required-children", outcome: "failed" }]);
    expect(out.map((r) => r.outcome)).toEqual(["failed", "failed"]);
  });

  it("takes no time on a page made of empty lists", () => {
    const many = Array.from({ length: 40_000 }, (_, i) => ({ engine: "alfa", ruleId: "sia-r68", outcome: "failed", check: CHECK, criteria: ["1.3.1"], level: "A", nodePath: `/ol[${i}]`, hasTarget: true, snippet: null, snippetTree: null, landmark: null, inContent: null, message: "", empty: true }) as const).map((r) => ({ ...r, criteria: [...r.criteria] }));
    const at = performance.now();
    expect(applyExceptions(many).every((r) => r.outcome === "passed")).toBe(true);
    expect(performance.now() - at).toBeLessThan(1_000);
  }, 60_000);

  it("names a rule that exists, for the same W3C rule, with its reason in words", () => {
    const map = loadRuleMap();
    const { version, exceptions } = loadExceptions();
    expect(version).toMatch(/^\d+$/);
    for (const e of exceptions) {
      expect(map.rules[e.rule]!.act).toContain(e.act);
      expect(e.link).toContain(e.act);
      for (const words of [e.title, e.engineSays, e.w3cSays, e.example]) expect(words.length).toBeGreaterThan(10);
    }
  });
});
