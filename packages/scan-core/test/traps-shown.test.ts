import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadTraps } from "../src/index.ts";

type Tally = { score: number | null; passed: number; failed: number; /** tests that wait for a person: the combined score counts them as not yet passed; an engine alone has none */ waiting?: number };
type Trio = Record<"combined" | "alfa" | "axe", Tally>;
const root = new URL("../../../", import.meta.url);
const data = loadTraps() as unknown as { traps: { trap: string; page: string; status: string; scores: Trio | null; repaired: Trio; fails: unknown[]; found: { by: string[] }[] }[]; composite: { pages: number; broken: Trio; repaired: Trio } };

describe("what the Proof page shows", () => {
  it("is every flawed trap page, with a picture of each", () => {
    const wanted = readdirSync(new URL("corpus/traps/pages/", root), { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
      const truth = JSON.parse(readFileSync(new URL(`corpus/traps/pages/${d.name}/truth.json`, root), "utf8")) as { pages: Record<string, unknown> };
      return Object.keys(truth.pages).filter((p) => p !== "twin").map((p) => `${d.name}/${p}`);
    });
    expect(data.traps.map((t) => `${t.trap}/${t.page}`).sort()).toEqual(wanted.sort());
    for (const t of data.traps) expect(existsSync(new URL(`apps/web/public/trap-pages/${t.trap}-${t.page}.png`, root)), t.trap).toBe(true);
  });

  it("each engine alone catches every planted A or AA fault but the two only our own checks see, and passes every repaired copy", () => {
    const faulty = data.traps.filter((t) => t.fails.length > 0);
    expect(faulty.length).toBe(data.composite.pages);
    for (const t of faulty) {
      expect(t.scores!.combined.score, t.trap).toBeLessThan(100);
      for (const who of ["alfa", "axe"] as const) {
        const score = expect(t.scores![who].score, `${t.trap} ${who}`);
        if (["25-file-name-alt", "40-one-color"].includes(t.trap)) score.toBe(100);
        else score.toBeLessThan(100);
      }
    }
    for (const t of data.traps) for (const who of ["combined", "alfa", "axe"] as const) expect(t.repaired[who].score, `${t.trap} repaired ${who}`).toBe(100);
  });

  it("the composite is the pages' tests added up", () => {
    const faulty = data.traps.filter((t) => t.fails.length > 0);
    for (const who of ["combined", "alfa", "axe"] as const) {
      const passed = faulty.reduce((n, t) => n + t.scores![who].passed, 0);
      const failed = faulty.reduce((n, t) => n + t.scores![who].failed, 0);
      const waiting = who === "combined" ? faulty.reduce((n, t) => n + t.scores![who].waiting!, 0) : undefined;
      expect(data.composite.broken[who]).toEqual({ score: Math.round((passed / (passed + failed + (waiting ?? 0))) * 1000) / 10, passed, failed, waiting });
    }
  });

  it("a test that waits for a person lowers a page with no failure, and counts as not yet passed", () => {
    const at = (trap: string) => data.traps.find((t) => t.trap === trap)!.scores!.combined;
    expect(at("22-needs-review")).toEqual({ score: 83.3, passed: 5, failed: 0, waiting: 1 });
    expect(at("26-image-of-text")).toEqual({ score: 85.7, passed: 6, failed: 0, waiting: 1 });
  });

  it("a page that could not be read has no score", () => {
    for (const t of data.traps) expect(t.scores === null, t.trap).toBe(t.status !== "scanned");
  });
});
