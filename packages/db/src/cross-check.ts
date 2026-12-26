import { ratio } from "@a11yblick/scan-core/light";
import { storedRecord } from "./stored.ts";
import type { Db } from "./open.ts";
import { latestPages } from "./views.ts";
import type { EngineFigure } from "./views.ts";

// What a third engine, IBM's Equal Access Checker, makes of a site, beside
// its score and never in it (design §5.14).

export interface CrossFigures extends EngineFigure {
  version: string;
  /** pages in the score that it was run on, of how many */
  pages: number;
  of: number;
  /** pages where it was asked and could not be run */
  notRun: number;
  /** checks both it and the score settled: the same way, or failed by one alone */
  same: number;
  onlyIt: number;
  onlyScore: number;
  /** checks it settled and the score did not */
  unshared: { passed: number; failed: number };
  /** what only it reports and nobody has judged: elements, and the pages they are on */
  toReview: number;
  reviewPages: number;
}

/** Null until a scan has run it. */
export function crossFigures(db: Db, siteId: number): CrossFigures | null {
  const pages = latestPages(db, siteId).filter((p) => p.included);
  const latest = db.prepare("select r.cross_check as kept from page_results r join scans s on s.id = r.scan_id where r.page_id = ? and s.state = 'completed' order by r.scan_id desc limit 1");
  const out: CrossFigures = { version: "", score: null, passed: 0, failed: 0, couldNotTell: 0, checks: 0, pages: 0, of: pages.length, notRun: 0, same: 0, onlyIt: 0, onlyScore: 0, unshared: { passed: 0, failed: 0 }, toReview: 0, reviewPages: 0 };
  for (const page of pages) {
    const text = (latest.get(page.pageId) as { kept: string | null } | undefined)?.kept;
    if (!text) continue;
    const kept = storedRecord(text);
    if (typeof kept.version !== "string" || typeof kept.criteria !== "object" || kept.criteria === null) {
      out.notRun++;
      continue;
    }
    out.pages++;
    out.version = kept.version;
    for (const [criterion, outcome] of Object.entries(kept.criteria as Record<string, unknown>)) {
      if (outcome !== "passed" && outcome !== "failed" && outcome !== "unsure") continue;
      if (outcome === "unsure") {
        out.couldNotTell++;
        continue;
      }
      out[outcome]++;
      const scored = page.pairs?.[criterion]?.outcome;
      if (scored !== "passed" && scored !== "failed") {
        out.unshared[outcome]++;
        continue;
      }
      if (scored === outcome) out.same++;
      else if (outcome === "failed") out.onlyIt++;
      else out.onlyScore++;
    }
  }
  if (!out.pages) return null;
  out.checks = out.passed + out.failed;
  out.score = ratio(out.passed, out.failed);
  const asked = db.prepare("select count(*) as items, count(distinct page_id) as pages from review_items where site_id = ? and present = 1 and agreement = 'ibm-only' and verdict = 'unreviewed'").get(siteId) as { items: number; pages: number };
  out.toReview = asked.items;
  out.reviewPages = asked.pages;
  return out;
}
