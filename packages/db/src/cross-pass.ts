import config from "../../../a11yblick.config.ts";
import { NOT_FRAMED } from "./embeds.ts";
import { builtOf, countOf, keyOf } from "./focus-pass.ts";
import type { HowMany } from "./focus-pass.ts";
import type { Db } from "./open.ts";
import { sameAsShown, shownKey } from "./shown.ts";
import { judged } from "./store.ts";

// What only the third engine asks about, passed for a group at once (design §5.14).
//
// A list of a hundred news items is a hundred times the same question. Only
// the questions below may be answered for many: how the element is built
// settles them, not what it says. Whether two regions have different names,
// or a text enough contrast, is looked at one by one.
const CHECKS = ["ibm-aria_article_label_unique", "ibm-aria_role_valid", "ibm-table_aria_descendants"];

interface Row {
  id: number;
  page_id: number;
  check_id: string;
  node_path: string | null;
  snippet: string | null;
}
/** The same question about an element built the same way in the same kind of place. */
const groupOf = (r: Row) => shownKey([r.check_id, keyOf(r)]);
const waiting = (db: Db, siteId: number): Row[] =>
  db.prepare(`select id, page_id, check_id, node_path, snippet from review_items r where site_id = ? and present = 1 and agreement = 'ibm-only' and verdict = 'unreviewed' and check_id in (select value from json_each(?)) and ${NOT_FRAMED} order by id`).all(siteId, JSON.stringify(CHECKS)) as unknown as Row[];
const shownOf = (rows: Row[]) => shownKey(rows.map((r) => `${r.id} ${r.snippet ?? ""}`));

export interface CrossGroup extends HowMany {
  key: string;
  /** which items these are, to be sent back with a pass */
  shown: string;
  check: string;
  pages: number;
  /** the first of them, cut short when it is long */
  html: string | null;
  example: { pageId: number; url: string };
}
export interface CrossGroups {
  /** the largest; one of a kind is no group */
  groups: CrossGroup[];
  total: number;
  /** passed this way, and standing */
  passed: HowMany;
}

export function crossGroups(db: Db, siteId: number): CrossGroups {
  const all = [...Map.groupBy(waiting(db, siteId), groupOf)].map(([key, rows]) => ({ key, rows, size: countOf(rows) })).filter((g) => g.size.elements > 1).sort((a, b) => b.size.elements - a.size.elements || a.rows[0]!.id - b.rows[0]!.id);
  const url = db.prepare("select url from pages where id = ?");
  return {
    groups: all.slice(0, config.instance.focusGroupsListed).map(({ key, rows, size }) => {
      const first = rows[0]!;
      return { key, shown: shownOf(rows), check: first.check_id, ...size, pages: new Set(rows.map((r) => r.page_id)).size, html: first.snippet && first.snippet.length > 400 ? `${first.snippet.slice(0, 400)}…` : first.snippet, example: { pageId: first.page_id, url: (url.get(first.page_id) as { url: string }).url } };
    }),
    total: all.length,
    passed: countOf(db.prepare("select id, page_id, check_id, node_path, snippet from review_items where site_id = ? and present = 1 and basis = 'cross'").all(siteId) as unknown as Row[]),
  };
}

/** The items of one group, for the list. */
export const crossGroupIds = (db: Db, siteId: number, key: string): number[] => waiting(db, siteId).filter((r) => groupOf(r) === key).map((r) => r.id);

/** One person's pass for one group, only if these are the items the person was shown. Never writes over a verdict. */
export function passCross(db: Db, siteId: number, reviewer: string, group: string, shown?: string): number {
  return judged(db, siteId, "a group of elements built the same way, which only the third engine asked about, was passed", () => {
    const rows = waiting(db, siteId).filter((r) => groupOf(r) === group);
    if (rows.length === 0) throw new Error("This group has changed since the page was opened. Load the page again to see it as it is.");
    sameAsShown(shownOf(rows), shown);
    const at = new Date().toISOString();
    const pass = db.prepare("update review_items set verdict = 'pass', reviewer = ?, note = null, reviewed_at = ?, basis = 'cross', passed_snippet = snippet, reopen_scan = null where id = ? and verdict = 'unreviewed'");
    return rows.reduce((n, r) => n + Number(pass.run(reviewer, at, r.id).changes), 0);
  });
}

/** Take back every pass given that way. */
export function withdrawCross(db: Db, siteId: number): number {
  return judged(db, siteId, "the passes given to groups only the third engine asked about were taken back", () => Number(db.prepare("update review_items set verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null, passed_snippet = null where site_id = ? and basis = 'cross'").run(siteId).changes));
}

/** Whether such a pass still holds for what a later scan found: the same question, and an element built as it was. */
export const crossStands = (label: string, before: string | null, now: string | null): boolean => label === "ibm-only" && builtOf(before) === builtOf(now);
