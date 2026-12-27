import { ratio } from "@a11yblick/scan-core/light";
import { transaction } from "./open.ts";
import type { Db } from "./open.ts";
import { hasProofPicture, shotOf } from "./shots.ts";
import { storedComparison } from "./stored.ts";
import { latestPages, pageDetail } from "./views.ts";

// Real pages on the public Proof page (design §10.5), each chosen by a
// superadmin. What is returned is public: the page's address, its figures and
// the names of the requirements it fails. Never an element, its code, an
// issue or a person.

interface Tally { score: number | null; passed: number; failed: number; /** checks that wait for a person: not failed, and counted as not yet passed. An engine alone has none */ waiting?: number }
export interface ProofPage {
  site: string;
  url: string;
  scannedAt: string;
  scores: { combined: Tally; alfa: Tally; axe: Tally };
  /** results waiting for a person: no failure, and while there is one the page is not at 100 */
  needsReview: number;
  /** requirements that pass only because a reviewer called every failure of them false */
  setAside: number;
  fails: { id: string; title: string; level: string }[];
  /** the page as it was scanned, with nothing outlined; null until a scan has taken it */
  picture: { src: string; width: number; height: number } | null;
}

/** Tell the scanner which pages are chosen, so that it takes a clean picture of each (migration 25). */
export function markProofPages(db: Db, chosen: { siteId: number; url: string }[]): void {
  transaction(db, () => {
    db.prepare("update pages set proof_picture = 0 where proof_picture = 1").run();
    const mark = db.prepare("update pages set proof_picture = 1 where site_id = ? and url = ?");
    for (const { siteId, url } of chosen) mark.run(siteId, url);
  });
}

const tally = (passed: number, failed: number): Tally => ({ score: ratio(passed, failed), passed, failed });

/**
 * The page's number when its site still scans it and it has a result, by the
 * same rule as below but from that page alone: anyone may ask for a picture,
 * as often as they like, so the answer has to cost next to nothing.
 */
export function onProof(db: Db, siteId: number, url: string): number | null {
  const page = db.prepare("select p.id from pages p join sites s on s.id = p.site_id and s.deleting_at is null where p.site_id = ? and p.url = ?").get(siteId, url) as { id: number } | undefined;
  const latest = page && latestPages(db, siteId, page.id)[0];
  return latest?.status === "scanned" && latest.included ? page!.id : null;
}

/** The chosen pages that still have a result; one that was removed, blocked or never read is left out. */
export function proofPages(db: Db, chosen: { siteId: number; url: string }[], shots: string | null = null): ProofPage[] {
  return chosen.flatMap(({ siteId, url }) => {
    const row = db
      .prepare(
        `select p.id, s.name, r.comparison, r.created_at from pages p join sites s on s.id = p.site_id and s.deleting_at is null
         join page_results r on r.id = p.latest_scanned_result_id where p.site_id = ? and p.url = ?`,
      )
      .get(siteId, url) as { id: number; name: string; comparison: string; created_at: string } | undefined;
    const page = row && pageDetail(db, row.id);
    if (!page || page.row.status !== "scanned" || !page.row.included) return [];
    const comparison = storedComparison(row.comparison);
    const alone = (engine: "alfa" | "axe") => {
      const n = (outcome: string) => comparison.filter((c) => c[engine].outcome === outcome).length;
      return tally(n("passed"), n("failed"));
    };
    const fails = page.criteria.filter((c) => c.outcome === "failed");
    const passed = page.criteria.filter((c) => c.outcome.startsWith("passed"));
    // Taken in the same moment as the page's own picture, so of the same size.
    const shot = shots && hasProofPicture(shots, siteId, row.id) ? shotOf(db, shots, row.id) : null;
    return [{
      site: row.name,
      url,
      scannedAt: row.created_at,
      scores: { combined: { ...tally(page.row.passedCriteria, page.row.failedCriteria), waiting: page.row.waitingCriteria, score: page.row.pageScore }, alfa: alone("alfa"), axe: alone("axe") },
      needsReview: page.review.filter((r) => r.verdict === "unreviewed").length,
      setAside: passed.filter((c) => c.outcome !== "passed").length,
      fails: fails.map((c) => ({ id: c.id, title: c.title, level: c.level })),
      picture: shot && { src: `/api/public/picture/proof/${row.id}?v=${Date.parse(shot.at)}`, width: shot.width, height: shot.height },
    }];
  });
}
