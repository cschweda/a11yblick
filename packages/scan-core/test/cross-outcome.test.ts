import { describe, expect, it } from "vitest";
import { crossOutcome, crossRules } from "../src/index.ts";

// One IBM rule's answer to one W3C ACT rule, by the package's own table.
const [rule, act] = [...crossRules()].flatMap(([id, r]) => r.act.filter((a) => typeof a !== "string").map((a) => [id, a] as const))[0]!;
const actRule = Object.keys(act)[0]!;
const table = (act as Record<string, Record<string, string>>)[actRule]!;

describe("an outcome for the W3C's test cases", () => {
  it("follows the package's table, the worst answer winning", () => {
    const word = { pass: "passed", fail: "failed", cantTell: "cantTell", inapplicable: "inapplicable" } as Record<string, string>;
    for (const [reason, says] of Object.entries(table)) expect(crossOutcome(rule, actRule, [{ rule, reason, outcome: "failed" }]), reason).toBe(word[says]);
  });
  it("is inapplicable when the rule had nothing to say, and nothing for a rule it does not implement", () => {
    expect(crossOutcome(rule, actRule, [])).toBe("inapplicable");
    expect(crossOutcome(rule, "nosuch", [])).toBeNull();
  });
});
