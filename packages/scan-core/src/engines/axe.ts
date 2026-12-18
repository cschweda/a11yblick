import { createRequire } from "node:module";
import type { Page } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import type { EngineResult, EngineRun, Outcome } from "../types.ts";
import type { Engine, EngineRuleMeta } from "./engine.ts";

// axe-core is CommonJS; its metadata API (getRules) only needs a require.
const require = createRequire(import.meta.url);
const axe = require("axe-core") as {
  version: string;
  getRules(): { ruleId: string; help: string; tags: string[]; actIds?: string[] }[];
};

/** "wcag111" -> "1.1.1", "wcag1410" -> "1.4.10". Level tags return null. */
export function criterionFromAxeTag(tag: string): string | null {
  const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}

interface AxeNode {
  target: (string | string[])[];
  impact?: string | null;
  failureSummary?: string;
}
interface AxeRuleResult {
  id: string;
  help: string;
  impact?: string | null;
  nodes: AxeNode[];
}

function collect(out: EngineResult[], list: AxeRuleResult[], outcome: Outcome): void {
  for (const rule of list) {
    if (outcome === "inapplicable" || rule.nodes.length === 0) {
      out.push({ engine: "axe", ruleId: rule.id, outcome, target: null, message: rule.help });
      continue;
    }
    for (const node of rule.nodes) {
      const result: EngineResult = {
        engine: "axe",
        ruleId: rule.id,
        outcome,
        target: { kind: "axe", selector: node.target },
        message: outcome === "passed" ? rule.help : (node.failureSummary ?? rule.help),
      };
      const impact = node.impact ?? rule.impact;
      if (impact && outcome !== "passed") result.impact = impact;
      out.push(result);
    }
  }
}

export const axeEngine: Engine = {
  id: "axe",
  version: axe.version,

  rules(): EngineRuleMeta[] {
    return axe.getRules().map((rule) => ({
      engine: "axe",
      ruleId: rule.ruleId,
      title: rule.help,
      criteria: rule.tags.map(criterionFromAxeTag).filter((c): c is string => c !== null),
      act: rule.actIds ?? [],
      tags: rule.tags,
    }));
  },

  async run(page: Page): Promise<EngineRun> {
    const started = performance.now();
    // Default rule set: every enabled axe rule, best practices included. What
    // may move the score is decided by the rule map, not by filtering here.
    const raw = (await new AxeBuilder({ page }).analyze()) as unknown as {
      violations: AxeRuleResult[];
      passes: AxeRuleResult[];
      incomplete: AxeRuleResult[];
      inapplicable: AxeRuleResult[];
    };
    const results: EngineResult[] = [];
    collect(results, raw.violations, "failed");
    collect(results, raw.incomplete, "cantTell");
    collect(results, raw.passes, "passed");
    collect(results, raw.inapplicable, "inapplicable");
    return { engine: "axe", version: axe.version, durationMs: Math.round(performance.now() - started), results };
  },
};
