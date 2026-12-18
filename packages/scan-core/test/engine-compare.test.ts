import { describe, expect, it } from "vitest";
import { compareEngines } from "../src/engine-compare.ts";
import { merge } from "../src/merge.ts";
import type { TrustTable } from "../src/rule-map.ts";
import { scorePage } from "../src/score.ts";
import type { NormalizedResult } from "../src/types.ts";
import { map, noTrust, result } from "./helpers.ts";

function compare(results: NormalizedResult[], trust: TrustTable = noTrust) {
  const { findings } = merge(results, map, trust);
  return compareEngines(results, findings, scorePage(findings, map).criteria, map);
}
const row = (rows: ReturnType<typeof compare>, criterion: string) => rows.find((r) => r.criterion === criterion)!;

describe("compareEngines", () => {
  it("says identical when both engines fail the same element under the same criterion", () => {
    const r = row(compare([result("alfa", "sia-r2", "failed"), result("axe", "image-alt", "failed")]), "1.1.1");
    expect(r).toMatchObject({ identical: true, reconciled: "failed", differences: [] });
    expect([r.alfa.outcome, r.alfa.failed, r.axe.outcome, r.axe.failed]).toEqual(["failed", 1, "failed", 1]);
  });

  it("says identical when both pass", () => {
    expect(row(compare([result("alfa", "sia-r2", "passed"), result("axe", "image-alt", "passed")]), "1.1.1").identical).toBe(true);
  });

  it("leaves out criteria neither engine had anything to check", () => {
    expect(compare([result("alfa", "sia-r2", "passed")]).map((r) => r.criterion)).toEqual(["1.1.1"]);
  });

  it("explains a direct disagreement: one fails what the other passed", () => {
    const r = row(compare([result("alfa", "sia-r2", "passed"), result("axe", "image-alt", "failed")]), "1.1.1");
    expect(r.identical).toBe(false);
    expect([r.alfa.outcome, r.axe.outcome, r.reconciled]).toEqual(["passed", "failed", "failed"]);
    expect(r.differences).toHaveLength(1);
    expect(r.differences[0]).toMatchObject({ kind: "other-passed", check: "image-alt", count: 1 });
    expect(r.differences[0]!.explanation).toContain("axe-core fails");
    expect(r.differences[0]!.suggestion).toContain("person has to judge");
  });

  it("explains a failure the other engine has a rule for but did not apply", () => {
    const r = row(compare([result("alfa", "sia-r2", "failed")]), "1.1.1");
    expect(r.differences[0]).toMatchObject({ kind: "out-of-scope-for-other", rules: ["alfa:sia-r2", "axe:image-alt"] });
  });

  it("explains a failure the other engine could not decide", () => {
    const r = row(compare([result("alfa", "sia-r2", "failed"), result("axe", "image-alt", "cantTell")]), "1.1.1");
    expect(r.differences[0]!.kind).toBe("other-unsure");
    expect(r.reconciled).toBe("failed");
  });

  it("explains a can't-tell from one engine as needs review, not scored", () => {
    const r = row(compare([result("axe", "color-contrast", "cantTell"), result("alfa", "sia-r69", "passed")]), "1.4.3");
    expect(r.differences[0]!.kind).toBe("unsure");
    expect(r.differences[0]!.suggestion).toContain("Needs review");
  });

  it("does not call two can't-tells a difference", () => {
    const r = row(compare([result("axe", "color-contrast", "cantTell"), result("alfa", "sia-r69", "cantTell")]), "1.4.3");
    expect(r.identical).toBe(true);
  });

  it("explains agreement on the element but not on the criterion, and proposes an override", () => {
    // Both fail the same role attribute; Alfa names 1.3.1, axe names 4.1.2.
    const rows = compare([result("alfa", "sia-r110", "failed"), result("axe", "aria-roles", "failed")]);
    for (const criterion of ["1.3.1", "4.1.2"]) {
      const r = row(rows, criterion);
      expect(r.identical).toBe(false);
      expect(r.differences[0]!.kind).toBe("criteria-differ");
      expect(r.differences[0]!.suggestion).toContain("rule-map/overrides.json");
    }
    expect(row(rows, "1.3.1").alfa.outcome).toBe("failed");
    expect(row(rows, "1.3.1").axe.outcome).toBe("noRule");
  });

  it("does not describe a failure as counting under a criterion its rule does not name", () => {
    // Alfa's rule for this check names 1.3.1; axe's names 4.1.2 and could not decide.
    const r = row(compare([result("alfa", "sia-r110", "failed"), result("axe", "aria-roles", "cantTell")]), "4.1.2");
    expect(r.alfa.outcome).not.toBe("failed");
    expect(r.differences[0]!.kind).toBe("criteria-differ");
    expect(r.differences[0]!.explanation).toContain("not charged here");
  });

  it("explains a finding moved to review by rule trust", () => {
    const trust: TrustTable = { version: "t", source: "t", rules: { "axe:image-alt": { trust: "low", reason: "r", cases: ["c"] } } };
    const r = row(compare([result("axe", "image-alt", "failed")], trust), "1.1.1");
    expect(r.reconciled).toBe("needsReview");
    expect(r.differences[0]).toMatchObject({ kind: "low-trust", rules: ["axe:image-alt"] });
  });

  it("counts elements, grouping the same kind of difference under one check", () => {
    const r = row(
      compare([
        result("axe", "image-alt", "failed", "/html[1]/body[1]/img[1]"),
        result("axe", "image-alt", "failed", "/html[1]/body[1]/img[2]"),
        result("axe", "image-alt", "failed", "/html[1]/body[1]/img[3]"),
      ]),
      "1.1.1",
    );
    expect(r.differences).toHaveLength(1);
    expect(r.differences[0]!.count).toBe(3);
    expect(r.axe.failed).toBe(3);
  });

  it("notes when only one engine tested a criterion and no failure is involved", () => {
    const r = row(compare([result("alfa", "sia-r2", "passed")]), "1.1.1");
    expect(r.identical).toBe(false);
    expect(r.differences[0]).toMatchObject({ kind: "coverage" });
    expect(r.differences[0]!.suggestion).toContain("Nothing to reconcile");
  });

  it("carries no score of any kind", () => {
    const rows = compare([result("alfa", "sia-r2", "failed"), result("axe", "image-alt", "passed")]);
    expect(JSON.stringify(rows)).not.toMatch(/score/i);
  });
});
