import { describe, expect, it } from "vitest";
import { FORMULA_VERSION, ratio } from "@a11yblick/scan-core/light";
import { CURRENT_FORMULA, FORMULAS, FORMULA_EXAMPLES } from "../app/utils/formulas.ts";

// "Formula 6" beside a score opens onto this list, so it must be the rule in use.
const tallies = [0, 1, 30, 999].flatMap((passed) => [0, 1, 7].flatMap((passedAndAsked) => [0, 1, 40].flatMap((asked) => [0, 1, 20].map((failed) => ({ passed, passedAndAsked, asked, failed }))))).filter((t) => t.passed + t.failed > 0);

describe("the list of formulas", () => {
  it("ends with the one the scanner uses, and leaves none out", () => {
    expect(String(CURRENT_FORMULA.id)).toBe(FORMULA_VERSION);
    expect(FORMULAS.map((f) => f.id)).toEqual(FORMULAS.map((_, i) => i + 1));
    expect(FORMULAS.map((f) => f.since)).toEqual(FORMULAS.map((f) => f.since).sort());
  });
  it("calculates as the scanner does", () => {
    for (const t of tallies) expect(CURRENT_FORMULA.score(t)).toBe(ratio(t.passed, t.failed, t.passedAndAsked + t.asked));
  });
  it("gives no higher score than the version before, as the page says", () => {
    for (const t of [...tallies, ...FORMULA_EXAMPLES.map((e) => e.tally)]) FORMULAS.slice(1).forEach((f, i) => expect(f.score(t), `formula ${f.id}: ${JSON.stringify(t)}`).toBeLessThanOrEqual(FORMULAS[i]!.score(t)));
  });
  it("has examples whose names say what is in them", () => {
    for (const { name, tally: t } of FORMULA_EXAMPLES) {
      expect(name).toContain(`${(t.passed + t.passedAndAsked + t.asked + t.failed).toLocaleString("en-US")} checks: ${t.passed.toLocaleString("en-US")} passed`);
      if (t.passedAndAsked) expect([t.passedAndAsked, t.passedAndAsked + t.asked]).toEqual([30, 40]);
    }
  });
});
