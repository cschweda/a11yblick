import type { Db } from "./open.ts";

// What this instance has done, in whole numbers, for the sign-in page (design
// §10.5). Counted from the scan ledger, which keeps every result: the results
// themselves are cleared away as new scans come in, so a count of those would
// go down. Totals only: no site, no address, no score.

export interface LedgerTotals {
  /** the last entry counted */
  seq: number;
  /** when the first was written; null while there is none */
  since: string | null;
  /** pages that were read and tested; one tested again counts again */
  pages: number;
  /** a requirement of WCAG 2.1 A or AA that applied to one of those pages, whatever came of it */
  checks: number;
  /** scans that came to their end */
  scans: number;
}

/**
 * Add the entries after the ones `so` has, `most` at most. The ledger only
 * grows at its end, so what was counted stays counted. Null in `so`, or a
 * ledger that is shorter than it was (a restored backup): from the start.
 */
export function ledgerTotals(db: Db, so: LedgerTotals | null, most = 5000): { totals: LedgerTotals; done: boolean } {
  const head = (db.prepare("select max(seq) as seq from scan_ledger").get() as { seq: number | null }).seq ?? 0;
  const from = so && so.seq <= head ? so : { seq: 0, since: null, pages: 0, checks: 0, scans: 0 };
  const seq = Math.min(head, from.seq + Math.max(1, most));
  const part = db
    .prepare(
      `select min(at) as since,
              count(*) filter (where kind = 'page' and entry ->> '$.status' = 'scanned') as pages,
              coalesce(sum(case when kind = 'page' then (entry ->> '$.result.passed') + (entry ->> '$.result.failed') + (entry ->> '$.result.needsReview') end), 0) as checks,
              count(*) filter (where kind = 'scan' and entry ->> '$.state' = 'completed') as scans
         from scan_ledger where seq > ? and seq <= ?`,
    )
    .get(from.seq, seq) as { since: string | null; pages: number; checks: number; scans: number };
  return { totals: { seq, since: from.since ?? part.since, pages: from.pages + part.pages, checks: from.checks + part.checks, scans: from.scans + part.scans }, done: seq === head };
}

/** How many sites are monitored now, and how many different files their pages visibly link to. */
export function presentTotals(db: Db): { sites: number; files: number } {
  return db
    .prepare(
      `select (select count(*) from sites where deleting_at is null) as sites,
              (select count(distinct f.url) from files f join sites s on s.id = f.site_id and s.deleting_at is null
                where exists (select 1 from file_links l join pages p on p.id = l.page_id and p.set_aside_at is null where l.file_id = f.id and l.shown = 1)) as files`,
    )
    .get() as { sites: number; files: number };
}
