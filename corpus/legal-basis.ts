// The legal-basis gate (design §15.2): every point below 100 traces to a
// failing WCAG 2.1 A/AA criterion, and every failing criterion affects the
// score. Checked on every corpus page from the last run.
import { existsSync, readFileSync } from "node:fs";
import { loadRuleMap, ratio, scoredCriteria } from "@a11yblick/scan-core";
import type { Finding, PageScore } from "@a11yblick/scan-core";
import { RESULTS_DIR } from "./lib/out.ts";
import type { RecordedReport } from "./recorded/run.ts";

function read<T>(name: string): T | null {
  const file = `${RESULTS_DIR}${name}`;
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : null;
}

export function checkLegalBasis(): { pages: number; problems: string[] } {
  const map = loadRuleMap();
  const scored = new Set(scoredCriteria(map).map((c) => c.id));
  const level = new Map(map.criteria.map((c) => [c.id, c.level]));
  const problems: string[] = [];
  let pages = 0;

  /** `failing`: failed findings, each with the criteria it is charged to. */
  const check = (name: string, score: number | null, criteria: { criterion: string; outcome: string; needsReview: number }[], failing: { check: string; criteria: string[]; scored: boolean }[], unfinished = false) => {
    pages++;
    const say = (problem: string) => problems.push(`${name}: ${problem}`);
    const failedCriteria = criteria.filter((c) => c.outcome === "failed").map((c) => c.criterion);
    // Every point below 100 traces to a failing A/AA criterion… The one other
    // figure is 99.9, and only where a scored criterion waits for a person
    // (design §7.2), or a test did not finish, or a box stood in front of the
    // page (§5.15): 100 means nothing is left to do.
    const waits = unfinished || criteria.some((c) => c.needsReview > 0 && scored.has(c.criterion));
    if (score !== null && score < 100 && failedCriteria.length === 0 && !(score === 99.9 && waits)) say(`scores ${score} with no failing criterion${waits ? "" : " and nothing waiting for a person"}`);
    for (const criterion of failedCriteria) {
      if (!scored.has(criterion)) say(`${criterion} is failing but is not a scored WCAG 2.1 A/AA criterion (level ${level.get(criterion) ?? "unknown"})`);
      // …through a finding that failed and is charged to it.
      if (!failing.some((f) => f.criteria.includes(criterion))) say(`${criterion} is failing but no failed finding is charged to it`);
    }
    // …and every failing criterion affects the score.
    for (const finding of failing) {
      for (const criterion of finding.criteria) {
        if (scored.has(criterion) && !failedCriteria.includes(criterion)) say(`${finding.check} failed under ${criterion}, which the score does not count as failing`);
      }
      const touchesScore = finding.criteria.some((c) => scored.has(c));
      if (finding.scored !== touchesScore) say(`${finding.check} is marked ${finding.scored ? "scored" : "unscored"} but its criteria are [${finding.criteria.join(", ")}]`);
    }
    if (failedCriteria.length > 0 && score !== null && score >= 100) say(`has failing criteria (${failedCriteria.join(", ")}) but scores ${score}`);
    if (failedCriteria.length > 0 && score === null) say("has failing criteria but no score");
  };

  const traps = read<{ pages: { url: string; status: string; score: number | null; scoreDetail: PageScore | null; unfinished?: boolean; findings: Finding[] }[] }>("traps.json");
  for (const page of traps?.pages ?? []) {
    const name = `traps/${page.url.replace(/^\//, "").replace(/\.html$/, "")}`;
    if (page.status !== "scanned") {
      // A page that was not scanned has no score at all.
      if (page.score !== null) problems.push(`${name}: status ${page.status} but it has a score`);
      continue;
    }
    const detail = page.scoreDetail!;
    const failed = detail.criteria.filter((c) => c.outcome === "failed").map((c) => c.criterion);
    check(name, page.score, detail.criteria, page.findings.filter((f) => f.outcome === "failed"), page.unfinished);
    // The score is exactly the ratio of its pairs, nothing else mixed in.
    const due = ratio(detail.passed, detail.failed, page.unfinished || detail.criteria.some((c) => c.needsReview > 0));
    if (page.score !== due) problems.push(`${name}: score ${page.score} is not passed/(passed+failed), 99.9 at most while something waits for a person = ${due}`);
    if (detail.failed !== failed.length) problems.push(`${name}: ${detail.failed} failed pairs counted, ${failed.length} failing criteria listed`);
  }
  for (const file of ["recorded.json", "provisional.json"]) {
    for (const page of read<RecordedReport>(file)?.pages ?? []) {
      if (page.status !== "scanned") continue;
      check(`${file.replace(".json", "")}/${page.id}`, page.score, page.criteria, page.failures);
    }
  }
  return { pages, problems };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { pages, problems } = checkLegalBasis();
  for (const problem of problems) console.log(`  ${problem}`);
  console.log(problems.length === 0 ? `legal basis: holds on ${pages} scored corpus pages` : `legal basis: ${problems.length} problem${problems.length === 1 ? "" : "s"} on ${pages} pages`);
  process.exit(problems.length === 0 && pages > 0 ? 0 : 1);
}
