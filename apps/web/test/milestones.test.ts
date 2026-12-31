import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { FORMULAS } from "../app/utils/formulas.ts";
import { lineAt, lineLabels, lineNames, milestones, SCANNER } from "../app/utils/milestones.ts";

describe("what a dotted line on a score chart means", () => {
  it("names each formula that came into use, also when one was passed over", () => {
    expect(milestones("score formula: 5 → 6").map((m) => m.formula)).toEqual([6]);
    const two = milestones("score formula: 3 → 5");
    expect(two.map((m) => m.formula)).toEqual([4, 5]);
    expect(two[1]).toMatchObject({ what: FORMULAS[4]!.what, why: FORMULAS[4]!.why });
  });
  it("tells the parts of the rule map apart", () => {
    const map = "0.1.0 / trust 0.1.0";
    expect(milestones(`rule map: ${map} → ${map} / exceptions 1`).map((m) => m.title)).toEqual(["The list of exceptions came into use"]);
    expect(milestones(`rule map: ${map} / exceptions 1 → ${map} / exceptions 1 / scanning 3`).map((m) => m.what)).toEqual([SCANNER[2]!.what, SCANNER[3]!.what]);
    expect(milestones(`rule map: ${map} / exceptions 1 / scanning 2 → ${map} / exceptions 1 / scanning 3`).map((m) => m.what)).toEqual([SCANNER[3]!.what]);
    expect(milestones(`rule map: ${map} → 0.2.0 / trust 0.1.1`)).toHaveLength(2);
  });
  it("says something for every change, several at once and unknown ones included", () => {
    expect(milestones("engines: alfa 1 / axe 2 → alfa 1 / axe 3; score formula: 5 → 6")).toHaveLength(2);
    for (const odd of ["score formula: ? → 99", "score formula: 6 → 5", "rule map: ? → 0.1.0", "something else"]) expect(milestones(odd).length, odd).toBeGreaterThan(0);
  });
  it("knows the scanner in use", () => {
    if (config.scanning.revision > 1) expect(Object.keys(SCANNER).map(Number)).toContain(config.scanning.revision);
  });
  it("joins numbers that would stand on each other", () => {
    expect(lineLabels([10, 20, 21, 22, 60])).toEqual([{ left: 10, text: "1", from: 0, to: 0 }, { left: 21, text: "2–4", from: 1, to: 3 }, { left: 60, text: "5", from: 4, to: 4 }]);
    expect(lineLabels([])).toEqual([]);
  });
  it("finds the line the pointer is on, and none where it is on none", () => {
    expect(lineAt([10, 100, 108], 97, 7)).toBe(1);
    expect(lineAt([10, 100, 108], 105, 7)).toBe(2);
    expect(lineAt([10, 100, 108], 50, 7)).toBeNull();
    expect(lineAt([], 5, 7)).toBeNull();
  });
  it("names the lines in the order in which they are numbered", () => {
    expect(lineNames([null, "score formula: 5 → 6", null, "score formula: 3 → 5"])).toEqual(["Formula 6 came into use", "Formula 4 came into use; Formula 5 came into use"]);
  });
});
