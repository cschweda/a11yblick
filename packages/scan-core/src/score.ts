import { notTestable, scoredCriteria } from "./rule-map.ts";
import type { RuleMap } from "./rule-map.ts";
import type { CriterionOutcome, CriterionResult, Finding, PageResult, PageScore, SetScore } from "./types.ts";

/** Bump when the formula below changes; recorded on every scan (design §7.6). */
export const FORMULA_VERSION = "5";

/**
 * passed / (passed + failed) × 100, one decimal. null when nothing counted.
 * 100 means finished (design §7.2): nothing failed, and nothing is left for a
 * person to check. With either, the score is at most 99.9, however small the
 * share. `unfinished`: something is left. It is never counted as a failure.
 */
export function ratio(passed: number, failed: number, unfinished = false): number | null {
  const total = passed + failed;
  if (total === 0) return null;
  const score = Math.round((passed / total) * 1000) / 10;
  return (failed > 0 || unfinished) && score >= 100 ? 99.9 : score;
}

/**
 * Score one page (design §7.1–7.2). The unit is a (page, WCAG 2.1 A/AA
 * criterion) pair:
 *   failed          at least one finding charged to the criterion failed
 *   needs review    none failed, and at least one waits for a person; neither passed nor failed
 *   passed          at least one was applicable, none failed, and none waits
 *   not applicable  nothing applied
 */
export function scorePage(findings: Finding[], map: RuleMap): PageScore {
  const criteria: CriterionResult[] = scoredCriteria(map).map((c) => ({
    criterion: c.id,
    title: c.title,
    level: c.level,
    outcome: "notApplicable" as CriterionOutcome,
    failed: 0,
    passed: 0,
    needsReview: 0,
  }));
  const byId = new Map(criteria.map((c) => [c.criterion, c]));

  for (const finding of findings) {
    for (const id of finding.criteria) {
      const row = byId.get(id);
      if (!row) continue; // AAA, WCAG 2.2-only, 4.1.1: reported, never scored
      if (finding.outcome === "failed") row.failed++;
      else if (finding.outcome === "passed") row.passed++;
      else row.needsReview++;
    }
  }

  let passed = 0;
  let failed = 0;
  let needsReview = 0;
  let notApplicable = 0;
  for (const row of criteria) {
    if (row.failed > 0) row.outcome = "failed";
    else if (row.needsReview > 0) row.outcome = "needsReview";
    else if (row.passed > 0) row.outcome = "passed";
    else row.outcome = "notApplicable";
    if (row.outcome === "failed") failed++;
    else if (row.outcome === "passed") passed++;
    else if (row.outcome === "needsReview") needsReview++;
    else notApplicable++;
  }

  // Any undecided result, also on a criterion that failed elsewhere on the page.
  const unfinished = criteria.some((row) => row.needsReview > 0);
  return { score: ratio(passed, failed, unfinished), passed, failed, needsReview, notApplicable, criteria, notTestable: notTestable(map) };
}

/**
 * Score a set of pages: pairs pooled across pages, so a one-criterion page
 * cannot swing the result. Only pages with status `scanned` count.
 */
export function scoreSet(pages: PageResult[], map: RuleMap): SetScore {
  let passed = 0;
  let failed = 0;
  let needsReview = 0;
  let included = 0;
  let unfinished = false;
  const excluded: SetScore["pagesExcluded"] = [];
  for (const page of pages) {
    if (page.status !== "scanned" || !page.score) {
      excluded.push({ url: page.url, status: page.status, reason: page.statusReason });
      unfinished = true;
      continue;
    }
    included++;
    passed += page.score.passed;
    failed += page.score.failed;
    needsReview += page.score.needsReview;
    unfinished ||= page.score.criteria.some((row) => row.needsReview > 0);
  }
  return {
    score: ratio(passed, failed, unfinished),
    passed,
    failed,
    pagesIncluded: included,
    pagesExcluded: excluded,
    needsReview,
    notTestable: notTestable(map),
  };
}
