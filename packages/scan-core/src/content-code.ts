import type { RuleMap } from "./rule-map.ts";
import type { Finding, FixKind, PageResult } from "./types.ts";

// Content or code (design §5.7). Always a guess, always shown as "likely".

/**
 * Label one finding from what a single page can tell:
 *  1. with a content-area selector: inside it is content, outside is code;
 *  2. otherwise checks that are usually editorial are content, the rest code.
 *     "in-main" checks are editorial only inside the main landmark.
 */
export function labelFinding(finding: Finding, map: RuleMap): FixKind {
  if (finding.inContent !== null) return finding.inContent ? "likely content" : "likely code";
  const editorial = map.checks[finding.check]?.editorial ?? null;
  if (editorial === "always") return "likely content";
  if (editorial === "in-main" && finding.landmark === "main") return "likely content";
  return "likely code";
}

/**
 * Across a set of pages, a finding with the same fingerprint at the same
 * position on a large share of the pages sits in a shared layout: code.
 * "Large share" is at least half the scanned pages, and at least two.
 */
export function labelSet(pages: PageResult[], map: RuleMap): void {
  const scanned = pages.filter((p) => p.status === "scanned");
  const seen = new Map<string, number>();
  for (const page of scanned) {
    const keys = new Set<string>();
    for (const f of page.findings) {
      if (f.fingerprint && f.nodePath) keys.add(`${f.fingerprint}\u0000${f.nodePath}`);
    }
    for (const key of keys) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const page of pages) {
    for (const f of page.findings) {
      if (f.outcome === "passed") continue;
      f.kind = labelFinding(f, map);
      if (f.inContent !== null || !f.fingerprint || !f.nodePath) continue;
      const count = seen.get(`${f.fingerprint}\u0000${f.nodePath}`) ?? 0;
      if (count >= 2 && count * 2 >= scanned.length) f.kind = "likely code";
    }
  }
}
