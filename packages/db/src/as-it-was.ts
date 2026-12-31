import { putBackLeadsTo } from "./elsewhere.ts";
import type { Db } from "./open.ts";

// A scan writes what it finds to the questions in Needs review page by page,
// while it runs. One that is cancelled or fails must leave nothing of that
// behind (design §7.3): a question it no longer found, or a contrast it
// measured better, would otherwise be there for the next pass or the next
// scan to build on. Found by a review with another vendor's model, December 30, 2026.

/** What a scan writes to an item. A person's verdict is not among it. */
const WRITTEN = ["snippet", "agreement", "criteria", "present", "last_seen_scan", "measured", "measured_meets", "note_id", "focus", "focus_seen", "image_text", "place", "reopen_scan", "picture", "evidence", "too_wide"] as const;
/** Of these, what a person judges by. Where a page put it is not. */
const JUDGED_BY = ["snippet", "agreement", "measured", "focus_seen", "image_text", "picture", "evidence", "too_wide"] as const;

/** Keeps the page's items as they are, before this scan first writes to them. */
export function keepAsItWas(db: Db, scanId: number, pageId: number): void {
  db.prepare(`insert into review_before (scan_id, item_id, was) select ?1, id, json_object('reviewed_at', reviewed_at, ${WRITTEN.map((c) => `'${c}', ${c}`).join(", ")}) from review_items where page_id = ?2 and first_seen_scan <> ?1 on conflict (scan_id, item_id) do nothing`).run(scanId, pageId);
}

/** The scan completed: what it wrote is how things are. What an earlier one, still at work, would have put back is older. */
export function forgetAsItWas(db: Db, scanId: number): void {
  db.prepare("delete from review_before where id in (select e.id from review_before mine join review_before e on e.item_id = mine.item_id and e.id < mine.id where mine.scan_id = ?)").run(scanId);
  db.prepare("delete from review_before where scan_id = ?").run(scanId);
  // What it spoke against is open again by now (reopenPasses), and not once more when a later scan is taken back.
  db.prepare("update review_before set was = json_set(was, '$.reopen_scan', null) where json_extract(was, '$.reopen_scan') = ?").run(scanId);
}

/** The scan was cancelled or failed: every question it wrote to is as it was before. */
export function putBackAsItWas(db: Db, scanId: number): void {
  putBackLeadsTo(db, scanId);
  const rows = db.prepare(`select b.id, b.item_id, b.was, n.id as next, n.was as then_was from review_before b
    left join review_before n on n.id = (select min(l.id) from review_before l where l.item_id = b.item_id and l.id > b.id) where b.scan_id = ? order by b.id`).all(scanId) as { id: number; item_id: number; was: string; next: number | null; then_was: string | null }[];
  // A pass or a fail given meanwhile, by what only this scan had seen, is asked again; it says who had given it.
  // What it had seen is on the item, or, where a later scan has written since, in what that one keeps.
  const saw = (c: string) => `iif(?4 is null, ${c}, json_extract(?4, '$.${c}'))`;
  const again = db.prepare(`update review_items set reopened = case when verdict = 'pass' then json_object('by', reviewer, 'at', reviewed_at, 'scan', ?1, 'on', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) else reopened end, verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null, alike_less = null, passed_snippet = null, passed_evidence = null
    where id = ?2 and verdict <> 'unreviewed' and reviewed_at is not json_extract(?3, '$.reviewed_at') and (${JUDGED_BY.map((c) => `${saw(c)} is not json_extract(?3, '$.${c}')`).join(" or ")})`);
  const value = (c: string) => (c === "last_seen_scan" ? `coalesce((select id from scans where id = json_extract(?1, '$.${c}')), ${c})` : c === "note_id" ? `(select id from engine_notes where id = json_extract(?1, '$.${c}'))` : `json_extract(?1, '$.${c}')`);
  const back = db.prepare(`update review_items set ${WRITTEN.map((c) => `${c} = ${value(c)}`).join(", ")} where id = ?2`);
  const handOn = db.prepare("update review_before set was = ? where id = ?");
  for (const row of rows) {
    again.run(scanId, row.item_id, row.was, row.then_was);
    // A later scan has written to it since. If that one does not complete either, this is what it puts back.
    if (row.next !== null) handOn.run(row.was, row.next);
    else back.run(row.was, row.item_id);
  }
  db.prepare("delete from review_before where scan_id = ?").run(scanId);
  // What only this scan has seen was never asked by a result that counts.
  const site = "site_id = (select site_id from scans where id = ?1) and first_seen_scan = ?1 and last_seen_scan = ?1";
  db.prepare(`delete from review_items where ${site} and verdict = 'unreviewed' and reopened is null`).run(scanId);
  db.prepare(`update review_items set present = 0 where ${site}`).run(scanId);
}
