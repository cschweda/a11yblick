import type { PageResult } from "@a11yblick/scan-core";
import { afterEach, describe, expect, it } from "vitest";
import { dummyModule, invalidFindings, invalidModule, runModules } from "../src/index.ts";
import type { Module } from "../src/index.ts";

const page = { url: "https://example.org/", status: "scanned", elements: 12, findings: [{ outcome: "needsReview" }, { outcome: "failed" }], score: { score: 90 } } as unknown as PageResult;
const site = { id: 1, name: "Example", baseUrl: "https://example.org/" };
const make = (run: Module["run"], id = "test"): Module => ({ id, version: "1.0.0", api: 1, run });

afterEach(() => {
  delete process.env.A11YBLICK_DUMMY_MODULE;
});

describe("runModules", () => {
  it("returns the dummy module's findings", async () => {
    const [run] = await runModules([dummyModule], { site, page });
    expect(run).toMatchObject({ moduleId: "dummy", status: "ok", error: null });
    expect(run!.findings.map((f) => f.code)).toEqual(["dummy.elements", "dummy.review"]);
    expect(run!.findings[0]!.data).toEqual({ elements: 12 });
  });

  it("records a module that throws and carries on with the next", async () => {
    const runs = await runModules([make(() => { throw new Error("boom"); }, "bad"), make(() => [{ code: "ok.one", message: "fine" }], "good")], { site, page });
    expect(runs.map((r) => [r.moduleId, r.status, r.error])).toEqual([["bad", "error", "boom"], ["good", "ok", null]]);
  });

  it("stops waiting for a module that hangs, and tells it so", async () => {
    let aborted = false;
    const [run] = await runModules([make(({ signal }) => new Promise(() => signal.addEventListener("abort", () => (aborted = true))))], { site, page }, { timeoutMs: 50 });
    expect(run).toMatchObject({ status: "timeout", findings: [] });
    expect(aborted).toBe(true);
  });

  it("gives the module a frozen copy: it cannot change the result", async () => {
    const original = structuredClone(page);
    const [run] = await runModules(
      [make(({ page: p }) => {
        (p as { score: { score: number } }).score.score = 100;
        return [];
      })],
      { site, page },
    );
    expect(run!.status).toBe("error"); // assigning to a frozen object throws
    expect(page).toEqual(original);
    const [quiet] = await runModules([make(({ page: p }) => { try { (p.findings as unknown[]).length = 0; } catch { /* frozen */ } return []; })], { site, page });
    expect(quiet!.status).toBe("ok");
    expect(page).toEqual(original);
  });

  it("rejects findings that are malformed or that try to speak about scoring", async () => {
    const cases: [unknown, RegExp][] = [
      ["nope", /array/],
      [[{ message: "no code" }], /no code/],
      [[{ code: "x", message: 1 }], /no message/],
      [[{ code: "x", message: "m", score: 100 }], /not part of a module finding/],
      [[{ code: "x", message: "m", criteria: ["1.1.1"] }], /not part of a module finding/],
      [[{ code: "x", message: "m", data: [] }], /data must be an object/],
    ];
    for (const [value, why] of cases) {
      expect(invalidFindings(value)).toMatch(why);
      const [run] = await runModules([make(() => value as never)], { site, page });
      expect(run).toMatchObject({ status: "invalid", findings: [] });
    }
    expect(invalidFindings([{ code: "x", message: "m", nodePath: "/html[1]", data: { a: 1 } }])).toBeNull();
  });

  it("refuses something that is not a module, without throwing", async () => {
    expect(invalidModule(dummyModule)).toBeNull();
    expect(invalidModule({ id: "Bad Id", version: "1", api: 1, run() { return []; } })).toMatch(/id/);
    expect(invalidModule({ id: "ok", version: "1", api: 2, run() { return []; } })).toMatch(/api/);
    const runs = await runModules([{ id: "ok", version: "1", api: 1 } as unknown as Module, null as unknown as Module], { site, page });
    expect(runs.map((r) => r.status)).toEqual(["invalid", "invalid"]);
  });

  it("the dummy module can be told to throw or to hang", async () => {
    process.env.A11YBLICK_DUMMY_MODULE = "throw";
    expect((await runModules([dummyModule], { site, page }))[0]).toMatchObject({ status: "error", error: "the dummy module was told to throw" });
    process.env.A11YBLICK_DUMMY_MODULE = "hang";
    expect((await runModules([dummyModule], { site, page }, { timeoutMs: 50 }))[0]!.status).toBe("timeout");
  });
});
