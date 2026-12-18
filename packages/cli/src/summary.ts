import type { Finding, PageResult, SetScore } from "@a11yblick/scan-core";

const LABELS: Record<Finding["label"], string> = {
  "both-agree": "both engines agree",
  "alfa-only": "Alfa only",
  "axe-only": "axe only",
  "alfa-failed-axe-unsure": "Alfa failed, axe unsure",
  "axe-failed-alfa-unsure": "axe failed, Alfa unsure",
  "needs-review": "needs review",
  "low-trust-review": "moved to review by rule trust",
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
