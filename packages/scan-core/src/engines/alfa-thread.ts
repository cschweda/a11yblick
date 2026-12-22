import { getHeapStatistics } from "node:v8";
import { parentPort } from "node:worker_threads";
import { Audit } from "@siteimprove/alfa-act";
import { Node } from "@siteimprove/alfa-dom";
import { Playwright } from "@siteimprove/alfa-playwright";
import rules from "@siteimprove/alfa-rules";
import type { EngineResult, Outcome } from "../types.ts";
import { ruleIdOf } from "./alfa-rule-id.ts";

// Alfa's audit, on a thread of its own (alfa.ts starts it). It is one long
// calculation that grows faster than the page does: on the scanner's own
// thread a large page would hold up every other page, the heartbeat, and the
// very timer that is to end it. Here it can be ended.

/** What the browser handed over: the page as Alfa's own code serialized it. */
export interface Snapshot {
  node: unknown;
  device: unknown;
  href: string;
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

/**
 * Alfa's own `toPage` builds the page from the three things it asks a browser
 * for: the document, the device and the address, answered here from the snapshot.
 */
function pageOf(snapshot: Snapshot) {
  const answers = [snapshot.node, snapshot.href];
  const handle = { evaluate: async () => answers.shift(), evaluateHandle: async () => ({ evaluate: async () => snapshot.device }) };
  return Playwright.toPage(handle as unknown as Parameters<typeof Playwright.toPage>[0]);
}

async function audit(snapshot: Snapshot): Promise<EngineResult[]> {
  const alfaPage = await pageOf(snapshot);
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
  return results;
}

parentPort!.on("message", (snapshot: Snapshot) => {
  audit(snapshot).then(
    (results) => parentPort!.postMessage({ results, heapMb: getHeapStatistics().total_heap_size / 1_048_576 }),
    (error: unknown) => parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error) }),
  );
});
