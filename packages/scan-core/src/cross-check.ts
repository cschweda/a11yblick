import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { HAND_OVER, begin, handedOver } from "./hand-over.ts";
import type { Page } from "playwright";
import { scanning } from "../../../a11yblick.config.ts";
import { checkResolutions } from "./answers.ts";
import { fingerprint } from "./fingerprint.ts";
import { maskMessage, renderSnippet, shorten } from "./redact.ts";
import { agent } from "./render.ts";
import { levelOf, scoredCriteria } from "./rule-map.ts";
import type { RuleMap } from "./rule-map.ts";
import type { CrossCheck, CrossFinding, Finding, Outcome, SnippetNode } from "./types.ts";

// A third engine, IBM's Equal Access Checker, run on the same page after the
// score is settled (design §5.14). It is a second opinion, not a vote: it
// never adds to a score or takes from one, and a page where it could not be
// run is still a scanned page. What only it reports is a question for a person.

const require = createRequire(import.meta.url);
const PACKAGE = "accessibility-checker-engine";
export const CROSS_CHECK_VERSION = (JSON.parse(readFileSync(require.resolve(`${PACKAGE}/package.json`), "utf8")) as { version: string }).version;

const RULESET = "WCAG_2_1";
const LEFT_OUT: readonly string[] = scanning.crossCheck.leaveOut;
export interface CrossRule {
  title: string;
  /** WCAG 2.1 criteria the rule says a page breaks by failing it */
  criteria: string[];
  /** W3C ACT rules it says it implements: the rule's id, and what each of its reasons means there */
  act: (string | Record<string, Record<string, string>>)[];
}

interface IbmRule {
  id: string;
  rulesets: { id: string | string[]; num: string | string[]; level: string }[];
  messages?: Record<string, Record<string, string>>;
  act?: string | CrossRule["act"];
}

/**
 * One rule's outcome for one W3C ACT rule, by the package's own table of what
 * each of its reasons means there; null when it does not implement the rule.
 */
export function crossOutcome(rule: string, actRule: string, answers: CrossCheck["answers"]): Outcome | null {
  const act = crossRules().get(rule)?.act.find((a) => (typeof a === "string" ? a === actRule : Object.hasOwn(a, actRule)));
  if (!act) return null;
  const table = typeof act === "string" ? null : act[actRule]!;
  const word: Record<string, Outcome> = { pass: "passed", fail: "failed", cantTell: "cantTell", inapplicable: "inapplicable" };
  const weight: Record<Outcome, number> = { failed: 3, cantTell: 2, passed: 1, inapplicable: 0 };
  let worst: Outcome = "inapplicable";
  for (const a of answers) {
    if (a.rule !== rule) continue;
    const outcome = table ? (word[table[a.reason] ?? ""] ?? (a.outcome === "passed" ? "inapplicable" : "cantTell")) : a.outcome;
    if (weight[outcome] > weight[worst]) worst = outcome;
  }
  return worst;
}

const list = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

let known: ReadonlyMap<string, CrossRule> | undefined;
/** The engine's rules for failures of WCAG 2.1, from the package itself and never from a page. Its recommendations are left out. */
export function crossRules(): ReadonlyMap<string, CrossRule> {
  if (known) return known;
  const { Checker } = require(`${PACKAGE}/ace-node.js`) as { Checker: new () => { engine: { ruleMap: Record<string, IbmRule> } } };
  const rules = new Map<string, CrossRule>();
  for (const rule of Object.values(new Checker().engine.ruleMap)) {
    if (LEFT_OUT.includes(rule.id)) continue;
    const criteria = rule.rulesets.filter((s) => list(s.id).includes(RULESET) && s.level === "VIOLATION").flatMap((s) => list(s.num)).filter((n) => /^\d\.\d\.\d+$/.test(n));
    if (criteria.length) rules.set(rule.id, { title: rule.messages?.["en-US"]?.group ?? rule.id, criteria: [...new Set(criteria)], act: list(rule.act as CrossRule["act"][number] | CrossRule["act"]) });
  }
  return (known = rules);
}

const SOURCE = readFileSync(require.resolve(`${PACKAGE}/ace.js`), "utf8");
const FAILED_MAX = 500;
const MESSAGE_MAX = 300;
/** Characters in its whole answer. */
const ANSWER_MAX = 5_000_000;

/** Runs in the page, in a function of its own, so nothing of it is left there. */
const inPage = `${HAND_OVER}(async () => {
${SOURCE}
;const checker = new ace.Checker(), leftOut = { __proto__: null, ${LEFT_OUT.map((id) => `${JSON.stringify(id)}: 1`).join(", ")} };
// By the setting each rule has in the package's own list. (Its \`disableRule\` turns off every rule, whichever is named.)
const lists = checker.getGuidelines();
for (let i = 0; i < lists.length; i++) if (lists[i].id === ${JSON.stringify(RULESET)}) {
  const own = lists[i];
  for (let j = 0; j < own.checkpoints.length; j++) for (let k = 0, rules = own.checkpoints[j].rules || []; k < rules.length; k++) if (rules[k].id in leftOut) rules[k].enabled = false;
  checker.addGuideline(own);
  break;
}
const report = await checker.check(document, [${JSON.stringify(RULESET)}]);
const out = { passed: {}, unsure: {}, failed: [], more: 0, answers: {} };
for (const r of report.results) {
  if (r.value[0] !== "VIOLATION") continue;
  out.answers[r.ruleId + "|" + r.reasonId + "|" + (r.value[1] === "PASS" ? "passed" : r.value[1] === "FAIL" ? "failed" : "cantTell")] = 1;
  if (r.value[1] === "PASS") out.passed[r.ruleId] = (out.passed[r.ruleId] || 0) + 1;
  else if (r.value[1] !== "FAIL") out.unsure[r.ruleId] = (out.unsure[r.ruleId] || 0) + 1;
  else if (out.failed.length < ${FAILED_MAX}) {
    const path = "" + (r.path && r.path.dom), message = "" + r.message;
    // Compared, not cut: a page can change what cutting does.
    out.failed.push({ rule: r.ruleId, path: path.length > 4000 ? "" : path, message: message.length > 20000 ? "" : message });
  }
  else out.more++;
}
return out;
}, ${ANSWER_MAX})`;

export interface Read {
  passed: string[];
  unsure: string[];
  failed: { rule: string; path: string; message: string }[];
  answers: CrossCheck["answers"];
}

/** The answer came through the page, which may have made it up: only rules we know, in sizes we allow. */
export function readCrossCheck(value: unknown): Read {
  const rules = crossRules();
  const v = value as { passed?: unknown; unsure?: unknown; failed?: unknown } | null;
  if (typeof v !== "object" || v === null || !Array.isArray(v.failed)) throw new Error("the cross-check gave no answer that can be read");
  const names = (of: unknown) => (typeof of === "object" && of !== null ? [...rules.keys()].filter((id) => Object.hasOwn(of, id)) : []);
  const failed: Read["failed"] = [];
  for (const item of v.failed.slice(0, FAILED_MAX) as ({ rule?: unknown; path?: unknown; message?: unknown } | null)[]) {
    if (typeof item?.rule !== "string" || !rules.has(item.rule) || typeof item.path !== "string" || item.path.length > 4000) continue;
    failed.push({ rule: item.rule, path: item.path, message: shorten(maskMessage(typeof item.message === "string" ? item.message : ""), MESSAGE_MAX) });
  }
  const answers: Read["answers"] = [];
  const said = (v as { answers?: unknown }).answers;
  for (const line of typeof said === "object" && said !== null ? Object.keys(said).slice(0, 2000) : []) {
    const [rule = "", reason = "", outcome] = line.split("|");
    if (rules.has(rule) && /^\w{1,80}$/.test(reason) && (outcome === "passed" || outcome === "failed" || outcome === "cantTell")) answers.push({ rule, reason, outcome });
  }
  answers.sort((a, b) => a.rule.localeCompare(b.rule) || a.reason.localeCompare(b.reason) || a.outcome.localeCompare(b.outcome));
  return { answers, passed: names(v.passed), unsure: names(v.unsure), failed };
}

/** Its way of writing where an element is, in ours: `/iframe[1]/html[1]` and `/#document-fragment[1]/`. */
const ourPath = (path: string) => path.replace(/\/(i?frame|object)(\[\d+\])(?=\/html\[)/g, "/$1$2/document-node()").replace(/\/#document-fragment\[\d+\]/g, "/shadow-root()");

const NEVER = Symbol("too long");

type Place = { path: string | null; snippet?: SnippetNode | null | undefined; landmark?: string | null; inContent?: boolean | null };
/** What the third engine alone fails, as questions for a person. `places`: where the scanner found each element again, in the same order. */
export function notYetAsked(failed: Read["failed"], places: readonly Place[], findings: readonly Finding[], map: RuleMap): Pick<CrossCheck, "alone" | "unplaced"> {
  const rules = crossRules();
  const scored = new Set(scoredCriteria(map).map((c) => c.id));
  // Failures the score does not have and nobody is asked about yet.
  const seen = new Set<string>();
  for (const f of findings) if (f.outcome !== "passed") for (const c of f.criteria) seen.add(`${f.nodePath ?? ""}\n${c}`);
  const alone: CrossFinding[] = [];
  const once = new Set<string>();
  const lost = new Map<string, Read["failed"]>();
  let unplaced = 0;
  const ask = (f: Read["failed"][number], own: string[], at: { path: string; snippet: SnippetNode; landmark: string | null; inContent: boolean | null } | null): CrossFinding => {
    const check = `ibm-${f.rule}`;
    return {
      check,
      nodePath: at?.path ?? null,
      outcome: "needsReview",
      label: "ibm-only",
      foundBy: [],
      engines: { alfa: "none", axe: "none" },
      rules: [],
      criteria: own,
      level: levelOf(map, own),
      scored: true,
      snippet: at ? renderSnippet(at.snippet) : null,
      landmark: at?.landmark ?? null,
      inContent: at?.inContent ?? null,
      fingerprint: fingerprint(check, at?.snippet ?? null, at?.landmark ?? null),
      kind: null,
      title: rules.get(f.rule)!.title,
      message: f.message,
    };
  };
  failed.forEach((f, i) => {
    const at = places[i]!;
    const own = rules.get(f.rule)!.criteria.filter((c) => scored.has(c));
    if (!own.length) return;
    if (!at.path || !at.snippet) {
      unplaced++;
      // Its element could not be found again, so nothing can say that the score or Needs review has it: a person is asked, once for the rule.
      const same = lost.get(f.rule);
      if (same) return void same.push(f);
      lost.set(f.rule, [f]);
      alone.push(ask(f, own, null));
      return;
    }
    if (own.some((c) => seen.has(`${at.path}\n${c}`) || seen.has(`\n${c}`)) || once.has(`${f.rule}\n${at.path}`)) return;
    once.add(`${f.rule}\n${at.path}`);
    alone.push(ask(f, own, { path: at.path, snippet: at.snippet, landmark: at.landmark ?? null, inContent: at.inContent ?? null }));
  });
  // All that the question is about, so that a pass falls when one more, or another, is reported (`passed_evidence`).
  for (const f of alone) if (f.nodePath === null) f.evidence = createHash("sha256").update(JSON.stringify(lost.get(f.check.slice(4))!.map((l) => [l.path, l.message]).sort())).digest("hex").slice(0, 16);
  return { alone, unplaced };
}

/** Throws when it cannot be done; the caller goes on without it. */
export async function crossCheck(page: Page, findings: Finding[], map: RuleMap, capMs: number = scanning.crossCheck.capMs): Promise<CrossCheck> {
  let timer: NodeJS.Timeout | undefined;
  // Opened first: a busy page would not answer to it later.
  const session = await page.context().newCDPSession(page);
  let over = false;
  const running = begin(session, inPage).then((job) => handedOver(session, job, ANSWER_MAX, () => over));
  running.catch(() => {}); // it may end long after nobody waits for it
  const answer = await Promise.race([running, new Promise<typeof NEVER>((done) => (timer = setTimeout(() => done(NEVER), capMs)))]).finally(() => {
    clearTimeout(timer);
    over = true;
  });
  // Not waiting is not enough: the page would stay busy, and the steps after this one with it.
  if (answer === NEVER) await Promise.race([session.send("Runtime.terminateExecution").catch(() => {}), new Promise((done) => setTimeout(done, 1_000))]);
  void session.detach().catch(() => {});
  if (answer === NEVER) throw new Error("the cross-check took too long");
  const read = readCrossCheck(answer);
  const rules = crossRules();
  const scored = new Set(scoredCriteria(map).map((c) => c.id));

  const criteria: CrossCheck["criteria"] = {};
  const mark = (rule: string, outcome: CrossCheck["criteria"][string]) => {
    for (const id of rules.get(rule)!.criteria) if (scored.has(id) && criteria[id] !== "failed" && !(outcome === "unsure" && criteria[id])) criteria[id] = outcome;
  };
  // As the score counts it: one failure fails a criterion, else one pass passes it.
  for (const f of read.failed) mark(f.rule, "failed");
  for (const rule of read.passed) mark(rule, "passed");
  for (const rule of read.unsure) mark(rule, "unsure");

  const places = read.failed.length ? checkResolutions(await agent(page, "resolve", read.failed.map((f) => ({ ref: { kind: "alfa", path: ourPath(f.path) }, detail: true })), ""), read.failed.length) : [];
  const { alone, unplaced } = notYetAsked(read.failed, places, findings, map);
  return { version: CROSS_CHECK_VERSION, criteria, answers: read.answers, failures: read.failed.length, alone, unplaced };
}
