import { createHash } from "node:crypto";
import config from "../../../a11yblick.config.ts";
import { NOT_FRAMED } from "./embeds.ts";
import type { Db } from "./open.ts";
import { sameAsShown, shownKey } from "./shown.ts";
import { judged } from "./store.ts";

// Keyboard focus, passed for many elements at once (design §5.10).
//
// Whether an element shows that it has the keyboard's focus is asked of every
// link and button on every page. The answer depends on how the element is
// built, not on what it says, so one person may answer for all that were seen
// to change clearly, and for a group of elements built the same way. It is
// still a person's verdict. A question whose answer depends on the words (is
// this link's purpose clear?) is never passed this way.

const CHECK = "focus-visible";

interface Row {
  id: number;
  page_id: number;
  node_path: string | null;
  snippet: string | null;
  verdict: string;
  agreement: string;
  focus_seen: string | null;
  hidden: number | null;
  basis: string | null;
  alike_less: number | null;
}
export interface HowMany {
  elements: number;
  items: number;
}

const TAG = /^<([a-z][\w:-]*)((?:\s+[^\s"'<>/=]+(?:="[^"]*")?)*)\s*\/?>/i;
/** How an element is built: its tag and what styles it. One whose HTML cannot be read is like no other. */
export function builtOf(html: string | null): string {
  const tag = TAG.exec(html?.trim() ?? "");
  if (!tag) return `? ${html ?? ""}`;
  const value = (name: string) => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag[2]!)?.[1]?.replace(/\s+/g, " ").trim() ?? "";
  return JSON.stringify([tag[1]!.toLowerCase(), ...["class", "style", "type", "role"].map(value)]);
}
/** Built the same way and in the same kind of place: the path without its numbers. */
export const keyOf = (r: Pick<Row, "node_path" | "snippet">) => createHash("sha256").update(JSON.stringify([r.node_path?.replace(/\[\d+\]/g, "") ?? null, builtOf(r.snippet)])).digest("hex").slice(0, 16);

const rowsOf = (db: Db, siteId: number): Row[] =>
  db.prepare(`select id, page_id, node_path, snippet, verdict, agreement, focus_seen, basis, alike_less, json_extract(case when json_valid(focus) then focus end, '$.hidden') as hidden from review_items r where site_id = ? and present = 1 and check_id = ? and ${NOT_FRAMED} order by id`).all(siteId, CHECK) as unknown as Row[];
/** Not judged, and no engine reported a failure. */
const open = (r: Row) => r.verdict === "unreviewed" && r.agreement === "needs-review";
const clear = (r: Row) => r.focus_seen === "clear" && !r.hidden;
/** The same element on several pages is one, as in the list. */
export const countOf = (rows: Pick<Row, "node_path" | "snippet">[]): HowMany => ({ elements: new Set(rows.map((r) => JSON.stringify([r.node_path, r.snippet]))).size, items: rows.length });

/** Of elements that were seen, how many did not change clearly. */
const lessOf = (seen: Row[]): number => countOf(seen.filter((r) => !clear(r))).elements;
const seenOf = (rows: Row[]) => rows.filter((r) => r.focus_seen !== null && !r.hidden);

/** The items as they are, and for a group what was seen of the others built that way. */
const shownOf = (rows: Row[], others: Row[] = []): string => shownKey([...rows.map((r) => `${r.id} ${r.snippet ?? ""}`), ...(others.length ? [`${countOf(others.filter(clear)).elements} ${lessOf(others)}`] : [])]);

export interface FocusGroup extends HowMany {
  key: string;
  /** which items these are, to be sent back with a pass */
  shown: string;
  pages: number;
  /** the first of them, cut short when it is long */
  html: string | null;
  example: { pageId: number; url: string };
  /** what was seen of others built the same way, judged or not: how many changed clearly, and how many less than that or not at all */
  alike: { clear: number; less: number };
  /** one of those that changed clearly, whose pictures can be shown */
  seenId: number | null;
}
export interface FocusSeenAll {
  /** not judged, and seen to change clearly */
  waiting: HowMany & { shown: string };
  /** passed in one of these two ways, and standing */
  passed: HowMany;
  /** not judged and seen, but not to change clearly; or the change is in a part that is blocked out; or no picture was taken */
  left: { none: HowMany; faint: HowMany; covered: HowMany; unseen: HowMany };
  /** those of which no picture was taken, by how they are built: the largest, and how many groups there are */
  groups: FocusGroup[];
  groupsTotal: number;
}

export function focusSeen(db: Db, siteId: number): FocusSeenAll {
  const rows = rowsOf(db, siteId);
  const waiting = rows.filter(open);
  const unseen = Map.groupBy(waiting.filter((r) => r.focus_seen === null), keyOf);
  const others = unseen.size ? Map.groupBy(rows.filter((r) => r.focus_seen !== null && !r.hidden), keyOf) : new Map<string, Row[]>();
  const url = db.prepare("select url from pages where id = ?");
  // A page can be built so that every link is a group of its own: only the largest are sent (eighth audit).
  const largest = [...unseen].map(([key, group]) => ({ key, group, size: countOf(group) })).sort((a, b) => b.size.elements - a.size.elements || b.size.items - a.size.items);
  const groups = largest.slice(0, config.instance.focusGroupsListed).map(({ key, group }): FocusGroup => {
    const seen = others.get(key) ?? [];
    const first = group[0]!;
    return { key, shown: shownOf(group, seen), ...countOf(group), pages: new Set(group.map((r) => r.page_id)).size, html: first.snippet && first.snippet.length > 400 ? `${first.snippet.slice(0, 400)}…` : first.snippet, example: { pageId: first.page_id, url: (url.get(first.page_id) as { url: string }).url }, alike: { clear: countOf(seen.filter(clear)).elements, less: lessOf(seen) }, seenId: seen.find(clear)?.id ?? null };
  });
  return {
    waiting: { ...countOf(waiting.filter(clear)), shown: shownOf(waiting.filter(clear)) },
    passed: countOf(db.prepare("select id, node_path, snippet from review_items where site_id = ? and present = 1 and basis in ('focus', 'alike')").all(siteId) as unknown as Row[]),
    left: { none: countOf(waiting.filter((r) => r.focus_seen === "none" && !r.hidden)), faint: countOf(waiting.filter((r) => r.focus_seen === "faint" && !r.hidden)), covered: countOf(waiting.filter((r) => r.hidden)), unseen: countOf([...unseen.values()].flat()) },
    groups,
    groupsTotal: largest.length,
  };
}

/** The items of one group, for the list. */
export const focusGroupIds = (db: Db, siteId: number, key: string): number[] => rowsOf(db, siteId).filter((r) => open(r) && r.focus_seen === null && keyOf(r) === key).map((r) => r.id);

/**
 * One person's pass for every element seen to change clearly, or for one
 * group of which no picture was taken (`key`): only if these are the items
 * the person was shown. Never writes over a verdict.
 */
export function passFocus(db: Db, siteId: number, reviewer: string, what: { key?: string; shown?: string } = {}): number {
  const { key: group, shown } = what;
  // Read, compared and written in one step: the scanner writes from another process.
  return judged(db, siteId, group ? "a group of elements built the same way was passed for keyboard focus" : "every element seen to change clearly with keyboard focus was passed", () => {
    const all = rowsOf(db, siteId);
    const rows = all.filter((r) => open(r) && (group ? r.focus_seen === null && keyOf(r) === group : clear(r)));
    if (group && rows.length === 0) throw new Error("This group has changed since the page was opened. Load the page again to see it as it is.");
    const others = group ? seenOf(all).filter((r) => keyOf(r) === group) : [];
    sameAsShown(shownOf(rows, others), shown);
    const at = new Date().toISOString();
    const pass = db.prepare("update review_items set verdict = 'pass', reviewer = ?, note = null, reviewed_at = ?, basis = ?, alike_less = ?, passed_snippet = snippet, reopen_scan = null where id = ? and verdict = 'unreviewed'");
    return rows.reduce((n, r) => n + Number(pass.run(reviewer, at, group ? "alike" : "focus", group ? lessOf(others) : null, r.id).changes), 0);
  });
}

/** Take back every pass given in either way. */
export function withdrawFocus(db: Db, siteId: number): number {
  return judged(db, siteId, "the passes given for keyboard focus, many at once, were taken back", () => Number(db.prepare("update review_items set verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null where site_id = ? and basis in ('focus', 'alike')").run(siteId).changes));
}

/**
 * The passes given to a group that no longer hold: since they were given,
 * more elements built the same way were seen to change less than clearly, or
 * not at all. What the person was told of the others is no longer so.
 */
export function alikeFallen(db: Db, siteId: number): number[] {
  const rows = rowsOf(db, siteId);
  const passed = rows.filter((r) => r.basis === "alike" && r.verdict === "pass");
  if (!passed.length) return [];
  const seen = Map.groupBy(seenOf(rows), keyOf);
  return passed.filter((r) => r.alike_less !== null && lessOf(seen.get(keyOf(r)) ?? []) > r.alike_less).map((r) => r.id);
}

/** Group passes from before 1.0.45 do not say what was seen of the others: what is seen now is where they start from. */
export function rememberAlike(db: Db): void {
  db.prepare("update review_items set passed_snippet = snippet where basis in ('focus', 'alike') and passed_snippet is null").run();
  for (const { id } of db.prepare("select distinct site_id as id from review_items where basis = 'alike' and alike_less is null").all() as { id: number }[]) {
    const rows = rowsOf(db, id);
    const seen = Map.groupBy(seenOf(rows), keyOf);
    const put = db.prepare("update review_items set alike_less = ? where id = ? and alike_less is null");
    for (const r of rows) if (r.basis === "alike" && r.alike_less === null) put.run(lessOf(seen.get(keyOf(r)) ?? []), r.id);
  }
}

/**
 * Whether such a pass still holds for what a later scan found. A scan takes a
 * limited number of pictures, so none this time says nothing against it as
 * long as the element is built as it was.
 */
export function focusStands(label: string, look: { seen: string; hidden: boolean } | undefined, before: string | null, now: string | null): boolean {
  if (label !== "needs-review") return false;
  return look ? look.seen === "clear" && !look.hidden : builtOf(before) === builtOf(now);
}
