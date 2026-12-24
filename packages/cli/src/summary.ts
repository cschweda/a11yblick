import type { EngineCriterionView, Finding, PageResult, SetScore } from "@a11yblick/scan-core";

const LABELS: Record<Finding["label"], string> = {
  "both-agree": "both engines agree",
  "alfa-only": "Alfa only",
  "axe-only": "axe only",
  "alfa-failed-axe-unsure": "Alfa failed, axe unsure",
  "axe-failed-alfa-unsure": "axe failed, Alfa unsure",
  "needs-review": "needs review",
  "low-trust-review": "moved to review by rule trust",
  "own-check": "a11yblick's own check",
  "own-review": "a person has to look",
  "ibm-only": "only the third engine reports it",
};

export function showScore(score: number | null): string {
  return score === null ? "—" : score.toFixed(1);
}

function tally<T extends string>(items: T[]): string {
  const counts = new Map<T, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts].map(([key, n]) => `${n} ${key}`).join(", ");
}

/** A few lines per page: status, score, what failed, how the engines did. */
export function pageSummary(page: PageResult): string {
  const lines: string[] = [page.url];
  const status = page.statusReason ? `${page.status} (${page.statusReason})` : page.status;
  lines.push(`  status: ${status}`);
  if (page.status !== "scanned" && page.status !== "unstable") return lines.join("\n");

  if (page.score) {
    const s = page.score;
    lines.push(
      `  Automated WCAG 2.1 AA score: ${showScore(s.score)}  ` +
        `(${s.passed} criteria passed, ${s.failed} failed, ${s.needsReview} need review; ` +
        `${s.notTestable.length} cannot be tested automatically)`,
    );
    const failed = s.criteria.filter((c) => c.outcome === "failed");
    if (failed.length) lines.push(`  failed criteria: ${failed.map((c) => `${c.criterion} ${c.title} (${c.failed})`).join("; ")}`);
  } else {
    lines.push("  Automated WCAG 2.1 AA score: — (not scored: the page was unstable)");
  }

  const failures = page.findings.filter((f) => f.outcome === "failed");
  const review = page.findings.filter((f) => f.outcome === "needsReview");
  const scored = failures.filter((f) => f.scored);
  lines.push(
    `  findings: ${scored.length} failing A/AA` +
      (scored.length ? ` (${tally(scored.map((f) => LABELS[f.label]))})` : "") +
      `, ${failures.length - scored.length} failing but not scored, ${review.length} need review`,
  );
  lines.push(...engineSummary(page));
  if (page.pageLevelFindings) lines.push(`  reconciled at page level: ${page.pageLevelFindings}`);
  if (page.unmappedRules.length) lines.push(`  unmapped rules: ${page.unmappedRules.join(", ")}`);
  const id = page.identity;
  const identity = id && id.rate !== null ? `${id.resolved}/${id.targets} (${(id.rate * 100).toFixed(1)}%)` : "no targets";
  lines.push(
    `  engines: Alfa ${page.versions.alfa} ${page.timing.alfaMs} ms, axe ${page.versions.axe} ${page.timing.axeMs} ms; ` +
      `node identity ${identity}; ${page.timing.totalMs} ms in all` +
      (page.attempts > 1 ? "; engines ran twice" : ""),
  );
  return lines.join("\n");
}

const VIEW: Record<EngineCriterionView["outcome"], string> = {
  failed: "failed",
  cantTell: "can't tell",
  passed: "passed",
  notApplicable: "not applicable",
  noRule: "no rule",
};

function showView(view: EngineCriterionView): string {
  if (view.outcome === "failed") return `failed (${view.failed})`;
  if (view.outcome === "cantTell") return `can't tell (${view.cantTell})`;
  return VIEW[view.outcome];
}

/**
 * Alfa's result and axe-core's result per criterion. Identical rows are
 * counted; rows that differ are shown with the reason and a suggestion.
 * Outcomes and element counts only: there is one score, not one per engine.
 */
export function engineSummary(page: PageResult): string[] {
  const rows = page.engineComparison;
  if (rows.length === 0) return [];
  const identical = rows.filter((r) => r.identical);
  const coverage = rows.filter((r) => !r.identical && r.differences.every((d) => d.kind === "coverage"));
  const differ = rows.filter((r) => !r.identical && r.differences.some((d) => d.kind !== "coverage"));
  const lines = [
    `  Alfa and axe-core, criterion by criterion: ${identical.length} identical, ${differ.length} differ` +
      (coverage.length ? `, ${coverage.length} tested by one engine only (no failure involved)` : ""),
  ];
  const failingSame = identical.filter((r) => r.alfa.outcome === "failed");
  if (failingSame.length) {
    lines.push(`    both fail: ${failingSame.map((r) => `${r.criterion} (Alfa ${r.alfa.failed}, axe ${r.axe.failed})`).join("; ")}`);
  }
  for (const row of differ) {
    lines.push(`    ${row.criterion} ${row.title}: Alfa ${showView(row.alfa)}, axe-core ${showView(row.axe)}; scored as ${row.reconciled}`);
    for (const d of row.differences.filter((x) => x.kind !== "coverage")) {
      lines.push(`      ${d.count} element${d.count === 1 ? "" : "s"}, check ${d.check} [${d.rules.join(", ")}]`);
      lines.push(`        ${d.explanation}`);
      lines.push(`        Suggestion: ${d.suggestion}`);
    }
  }
  return lines;
}

export function setSummary(score: SetScore): string {
  const lines = [
    `Automated WCAG 2.1 AA score for ${score.pagesIncluded} page${score.pagesIncluded === 1 ? "" : "s"}: ${showScore(score.score)}` +
      `  (${score.passed} passed and ${score.failed} failed page-criterion pairs; ${score.needsReview} need review)`,
  ];
  if (score.pagesExcluded.length) {
    lines.push(`not included: ${score.pagesExcluded.map((p) => `${p.url} [${p.status}]`).join(", ")}`);
  }
  lines.push(`criteria automation cannot test: ${score.notTestable.length}`);
  return lines.join("\n");
}
