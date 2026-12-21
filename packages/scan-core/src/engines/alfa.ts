import type { Page } from "playwright";
import { Audit } from "@siteimprove/alfa-act";
import { Node } from "@siteimprove/alfa-dom";
import { Playwright } from "@siteimprove/alfa-playwright";
import rules, { alfaVersion } from "@siteimprove/alfa-rules";
import type { EngineResult, EngineRun, Outcome } from "../types.ts";
import type { Engine, EngineRuleMeta } from "./engine.ts";

/** "https://alfa.siteimprove.com/rules/sia-r2" -> "sia-r2" */
function ruleIdOf(uri: string): string {
  return uri.slice(uri.lastIndexOf("/") + 1);
}

interface PathLike {
  path(options?: unknown): string;
}

function isPathLike(value: unknown): value is PathLike {
  return typeof value === "object" && value !== null && typeof (value as PathLike).path === "function";
}

/**
 * Alfa targets are elements, text nodes, attributes, the document, or a group
 * of those. Each becomes one path; a group becomes one result per member.
 */
function pathsOf(target: unknown): string[] {
  if (isPathLike(target)) return [target.path(Node.composedNested)];
  if (typeof target === "object" && target !== null && Symbol.iterator in target) {
    const out: string[] = [];
    for (const member of target as Iterable<unknown>) out.push(...pathsOf(member));
    return out;
  }
  return [];
}

interface ResultLike {
  isErr(): boolean;
  getErr(): { message: string };
}

function messageOf(outcome: any): string {
  if (outcome.outcome === "cantTell") return String(outcome.diagnostic?.message ?? "");
  if (outcome.outcome !== "failed" && outcome.outcome !== "passed") return "";
  const messages: string[] = [];
  for (const [, result] of outcome.expectations.toArray() as [string, ResultLike & { getUnsafe?(): any }][]) {
    if (outcome.outcome === "failed" && result.isErr()) messages.push(result.getErr().message);
  }
  return messages.join(" ").replace(/\s+/g, " ").trim();
}

export const alfaEngine: Engine = {
  id: "alfa",
  version: alfaVersion,

  rules(): EngineRuleMeta[] {
    return [...rules].map((rule) => {
      const criteria: string[] = [];
      const tags: string[] = [];
      for (const requirement of rule.requirements) {
        const json = requirement.toJSON() as { type: string; chapter?: string; name?: string };
        if (json.type === "criterion" && json.chapter) criteria.push(json.chapter);
        else if (json.type === "technique" && json.name) tags.push(`technique:${json.name}`);
        else tags.push(json.type);
      }
      for (const tag of rule.tags) {
        const json = tag.toJSON() as Record<string, unknown>;
        tags.push(`${json.type}:${json[String(json.type)] ?? ""}`);
      }
      return { engine: "alfa", ruleId: ruleIdOf(rule.uri), title: ruleIdOf(rule.uri), criteria, act: [], tags };
    });
  },

  async run(page: Page): Promise<EngineRun> {
    const started = performance.now();
    // Alfa works on a snapshot: the page is serialized once, then audited in
    // Node. No oracle is supplied, so questions come back as cantTell.
    const handle = await page.evaluateHandle(() => window.document);
    const alfaPage = await Playwright.toPage(handle);
    await handle.dispose();
    const outcomes = await Audit.of(alfaPage, rules).evaluate();
    const results: EngineResult[] = [];
    for (const outcome of outcomes as Iterable<any>) {
      const ruleId = ruleIdOf(outcome.rule.uri);
      const value = outcome.outcome as Outcome;
      if (value === "inapplicable") {
        results.push({ engine: "alfa", ruleId, outcome: value, target: null, message: "" });
        continue;
      }
      const message = messageOf(outcome);
      const paths = pathsOf(outcome.target);
      if (paths.length === 0) {
        results.push({ engine: "alfa", ruleId, outcome: value, target: null, message });
        continue;
      }
      for (const path of paths) {
        results.push({ engine: "alfa", ruleId, outcome: value, target: { kind: "alfa", path }, message });
      }
    }
    return { engine: "alfa", version: alfaVersion, durationMs: Math.round(performance.now() - started), results };
  },
};
