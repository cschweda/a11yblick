import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { checkHelp } from "../src/help.ts";

describe("fix instructions", () => {
  it("every check in the rule map says what is wrong and what to change, in its own words", () => {
    const missing = Object.entries(loadRuleMap().checks).filter(([id, check]) => {
      const help = checkHelp(id, check.title);
      return /rule's documentation|fails this check/.test(help.wrong + help.fix) || help.fix.length < 20;
    });
    expect(missing.map(([id]) => id)).toEqual([]);
  });
});
