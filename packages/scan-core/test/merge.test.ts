import { describe, expect, it } from "vitest";
import { merge, reconcile } from "../src/merge.ts";
import type { TrustTable } from "../src/rule-map.ts";
import type { EngineView } from "../src/types.ts";
import { map, noTrust, result } from "./helpers.ts";

describe("reconcile: the design §5.8 table, row by row", () => {
  const quiet: EngineView[] = ["passed", "inapplicable", "none"];

  it("fail + fail = fail, both engines agree", () => {
    expect(reconcile("failed", "failed")).toEqual({ outcome: "failed", label: "both-agree" });
  });

  it.each(quiet)("Alfa fail + axe %s = fail, found by Alfa only", (axe) => {
    expect(reconcile("failed", axe)).toEqual({ outcome: "failed", label: "alfa-only" });
  });

  it.each(quiet)("Alfa %s + axe fail = fail, found by axe only", (alfa) => {
    expect(reconcile(alfa, "failed")).toEqual({ outcome: "failed", label: "axe-only" });
  });

  it("fail + can't tell = fail, the other engine unsure", () => {
    expect(reconcile("failed", "cantTell")).toEqual({ outcome: "failed", label: "alfa-failed-axe-unsure" });
    expect(reconcile("cantTell", "failed")).toEqual({ outcome: "failed", label: "axe-failed-alfa-unsure" });
  });

  it.each(["cantTell", ...quiet] as EngineView[])("Alfa can't tell + axe %s = needs review", (axe) => {
    expect(reconcile("cantTell", axe)?.outcome).toBe("needsReview");
  });

  it.each(["cantTell", ...quiet] as EngineView[])("Alfa %s + axe can't tell = needs review", (alfa) => {
    expect(reconcile(alfa, "cantTell")?.outcome).toBe("needsReview");
  });

  it("pass + pass = pass, both engines agree", () => {
    expect(reconcile("passed", "passed")).toEqual({ outcome: "passed", label: "both-agree" });
  });

  it("a pass from one engine alone is a pass, labeled with that engine", () => {
    expect(reconcile("passed", "none")).toEqual({ outcome: "passed", label: "alfa-only" });
    expect(reconcile("inapplicable", "passed")).toEqual({ outcome: "passed", label: "axe-only" });
  });

  it("nothing applicable from either engine is not a finding", () => {
    expect(reconcile("none", "inapplicable")).toBeNull();
  });
});

describe("merge", () => {
  it("joins both engines' results for the same element and check", () => {
    const { findings } = merge([result("alfa", "sia-r2", "failed"), result("axe", "image-alt", "failed")], map, noTrust);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ check: "image-alt", outcome: "failed", label: "both-agree", foundBy: ["alfa", "axe"] });
    expect(findings[0]!.rules.map((r) => r.ruleId)).toEqual(["sia-r2", "image-alt"]);
  });

  it("keeps different elements apart", () => {
    const a = "/html[1]/body[1]/img[1]";
    const b = "/html[1]/body[1]/img[2]";
    const { findings } = merge([result("alfa", "sia-r2", "failed", a), result("axe", "image-alt", "failed", b)], map, noTrust);
    expect(findings.map((f) => [f.nodePath, f.label])).toEqual([
      [a, "alfa-only"],
      [b, "axe-only"],
    ]);
  });

  it("keeps different checks on the same element apart", () => {
    const { findings } = merge([result("alfa", "sia-r2", "failed"), result("axe", "color-contrast", "failed")], map, noTrust);
    expect(findings.map((f) => f.check)).toEqual(["color-contrast", "image-alt"]);
  });

  it("a failure outweighs the other engine's pass (union policy)", () => {
    const { findings } = merge([result("alfa", "sia-r2", "passed"), result("axe", "image-alt", "failed")], map, noTrust);
    expect(findings[0]).toMatchObject({ outcome: "failed", label: "axe-only", foundBy: ["axe"] });
  });

  it("charges a failure only to criteria the failing rule declares", () => {
    // The check lists 1.3.1 (Alfa) and 4.1.2 (axe); only axe failed.
    const { findings } = merge([result("alfa", "sia-r110", "passed"), result("axe", "aria-roles", "failed")], map, noTrust);
    expect(findings[0]!.criteria).toEqual(["4.1.2"]);
  });

  it("a AAA-only failure is a finding that is not scored", () => {
    const { findings } = merge([result("alfa", "sia-r66", "failed")], map, noTrust);
    expect(findings[0]).toMatchObject({ outcome: "failed", criteria: ["1.4.6"], scored: false });
  });

  it("reconciles an unresolved target at (page, check) level and counts it", () => {
    const merged = merge([result("alfa", "sia-r2", "failed", null), result("axe", "image-alt", "failed", null)], map, noTrust);
    expect(merged.pageLevel).toBe(2);
    expect(merged.findings).toHaveLength(2);
    expect(merged.findings.map((f) => f.label).sort()).toEqual(["alfa-only", "axe-only"]);
    expect(merged.findings.every((f) => f.outcome === "failed" && f.nodePath === null)).toBe(true);
  });

  it("drops nothing silently: an unmapped rule produces no finding but stays in the results", () => {
    const unmapped = result("axe", "brand-new-rule", "failed");
    expect(unmapped.check).toBeNull();
    expect(merge([unmapped], map, noTrust).findings).toHaveLength(0);
  });

  describe("rule trust", () => {
    const trust: TrustTable = {
      version: "test",
      source: "test",
      rules: { "axe:image-alt": { trust: "low", reason: "fails ACT passed case abc", cases: ["abc"] } },
    };

    it("moves a single-engine failure from a low-trust rule to review", () => {
      const { findings } = merge([result("axe", "image-alt", "failed")], map, trust);
      expect(findings[0]).toMatchObject({ outcome: "needsReview", label: "low-trust-review", foundBy: ["axe"] });
      expect(findings[0]!.lowTrust?.rules).toEqual(["axe:image-alt"]);
    });

    it("still counts a failure both engines agree on", () => {
      const { findings } = merge([result("alfa", "sia-r2", "failed"), result("axe", "image-alt", "failed")], map, trust);
      expect(findings[0]).toMatchObject({ outcome: "failed", label: "both-agree" });
    });

    it("leaves a trusted rule's single-engine failure in the score", () => {
      const { findings } = merge([result("alfa", "sia-r2", "failed")], map, trust);
      expect(findings[0]).toMatchObject({ outcome: "failed", label: "alfa-only" });
    });
  });

  it("is order-independent", () => {
    const list = [
      result("alfa", "sia-r2", "failed"),
      result("axe", "image-alt", "passed"),
      result("axe", "color-contrast", "cantTell", "/html[1]/body[1]/p[1]"),
      result("alfa", "sia-r69", "passed", "/html[1]/body[1]/p[1]"),
    ];
    expect(merge([...list].reverse(), map, noTrust)).toEqual(merge(list, map, noTrust));
  });
});
