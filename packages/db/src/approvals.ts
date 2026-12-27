import type { Db } from "./open.ts";
import { stored, storedReopened, storedTexts } from "./stored.ts";
import { alsoShown, csv, failureOf, isShown, titleOf } from "./views.ts";
import type { Csv, ReviewRow } from "./views.ts";

// What people approved on a site, by whom and when (design §10.8): questions
// in Needs review judged a pass, and failures marked as false positives. One
// row is one act: a button pressed once, whatever it covered.

export interface Approval {
  /** "p" and the first item's number, or "f" and the issue's */
  key: string;
  kind: "pass" | "false-positive";
  at: string | null;
  by: string | null;
  check: string;
  title: string;
  criteria: string[];
  /** how a pass for many was given; null for one given by looking at that element */
  basis: ReviewRow["basis"];
  reason: string | null;
  elements: number;
  items: number;
  pages: number;
  /** how many of the items are no longer on their page */
  gone: number;
  issueId: number | null;
}
export interface EndedApproval {
  by: string;
  at: string;
  /** the scan that ended it, and when that scan ended */
  scan: number;
  on: string;
  check: string;
  title: string;
  items: number;
}
export interface Approvals {
  /** acts, after the filter */
  total: number;
  /** what they cover, after the filter */
  items: number;
  rows: Approval[];
  people: string[];
  /** given to many at once, ended by a later scan, and not judged again: the newest first */
  ended: EndedApproval[];
  endedTotal: number;
}
export interface ApprovalFilter {
  by?: string;
  limit?: number;
  offset?: number;
}
export interface ApprovedPlace {
  pageId: number;
  url: string;
  nodePath: string | null;
  snippet: string | null;
  present: boolean;
}

const ENDED_SHOWN = 50;
const ACT = ["reviewed_at", "reviewer", "check_id", "basis", "note"] as const;

function acts(db: Db, siteId: number): Approval[] {
  const also = alsoShown(db, siteId);
  const passes = db
    .prepare(
      `select min(r.id) as id, r.reviewed_at, r.reviewer, r.check_id, r.basis, r.note, max(c.name) as name, min(r.criteria) as criteria, count(*) as items,
         count(distinct json_array(r.node_path, r.snippet)) as elements, count(distinct r.page_id) as pages, sum(r.present = 0) as gone
       from review_items r left join checks c on c.id = r.check_id
       where r.site_id = ? and r.verdict = 'pass' and ${isShown("r.criteria", also)} group by ${ACT.map((c) => `r.${c}`).join(", ")}`,
    )
    .all(siteId) as { id: number; reviewed_at: string | null; reviewer: string | null; check_id: string; basis: Approval["basis"]; note: string | null; name: string | null; criteria: string; items: number; elements: number; pages: number; gone: number }[];
  const wrong = db
    .prepare(
      `select i.id, i.check_id, c.name, i.criteria, i.reason, i.decided_by, i.decided_at, count(o.id) as items, count(distinct json_array(o.node_path, o.snippet)) as elements, count(distinct o.page_id) as pages, coalesce(sum(o.state <> 'open'), 0) as gone
       from issues i left join checks c on c.id = i.check_id left join occurrences o on o.issue_id = i.id
       where i.site_id = ? and i.state = 'false-positive' and ${isShown("i.criteria", also)} group by i.id`,
    )
    .all(siteId) as { id: number; check_id: string; name: string | null; criteria: string; reason: string | null; decided_by: string | null; decided_at: string | null; items: number; elements: number; pages: number; gone: number }[];
  return [
    ...passes.map((r): Approval => ({ key: `p${r.id}`, kind: "pass", at: r.reviewed_at, by: r.reviewer, check: r.check_id, title: titleOf(r.check_id, r.name), criteria: storedTexts(stored(r.criteria)), basis: r.basis, reason: r.note, elements: r.elements, items: r.items, pages: r.pages, gone: r.gone, issueId: null })),
    ...wrong.map((i): Approval => ({ key: `f${i.id}`, kind: "false-positive", at: i.decided_at, by: i.decided_by, check: i.check_id, title: failureOf(i.check_id, i.name), criteria: storedTexts(stored(i.criteria)), basis: null, reason: i.reason, elements: i.elements, items: i.items, pages: i.pages, gone: i.gone, issueId: i.id })),
  ].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "") || a.key.localeCompare(b.key));
}

/** Passes given to many at once that a completed scan opened again, and that nobody has judged since. */
function endedActs(db: Db, siteId: number): EndedApproval[] {
  const rows = db
    .prepare(`select r.check_id, max(c.name) as name, r.reopened, count(*) as items from review_items r left join checks c on c.id = r.check_id where r.site_id = ? and r.verdict = 'unreviewed' and r.reopened is not null and ${isShown("r.criteria", alsoShown(db, siteId))} group by r.check_id, r.reopened`)
    .all(siteId) as { check_id: string; name: string | null; reopened: string; items: number }[];
  return rows
    .flatMap((r) => {
      const was = storedReopened(r.reopened);
      return was ? [{ ...was, check: r.check_id, title: titleOf(r.check_id, r.name), items: r.items }] : [];
    })
    .sort((a, b) => b.on.localeCompare(a.on) || a.check.localeCompare(b.check));
}

export function approvals(db: Db, siteId: number, filter: ApprovalFilter = {}): Approvals {
  const all = acts(db, siteId);
  const mine = filter.by ? all.filter((a) => a.by === filter.by) : all;
  const from = filter.offset ?? 0;
  const ended = endedActs(db, siteId);
  return { total: mine.length, items: mine.reduce((n, a) => n + a.items, 0), rows: mine.slice(from, from + (filter.limit ?? 50)), people: [...new Set(all.flatMap((a) => (a.by ? [a.by] : [])))].sort(), ended: ended.slice(0, ENDED_SHOWN), endedTotal: ended.length };
}

function places(db: Db, siteId: number, act: Approval, limit: number, offset: number): ApprovedPlace[] {
  const id = Number(act.key.slice(1));
  const rows = (act.kind === "pass"
    ? db
        .prepare(`select r.page_id, p.url, r.node_path, r.snippet, r.present from review_items g join review_items r on r.site_id = g.site_id and r.verdict = 'pass' and ${ACT.map((c) => `r.${c} is g.${c}`).join(" and ")} join pages p on p.id = r.page_id where g.id = ? and g.site_id = ? order by p.url, r.id limit ? offset ?`)
        .all(id, siteId, limit, offset)
    : db.prepare("select o.page_id, p.url, o.node_path, o.snippet, o.state = 'open' as present from occurrences o join pages p on p.id = o.page_id where o.issue_id = ? and p.site_id = ? order by p.url, o.id limit ? offset ?").all(id, siteId, limit, offset)) as { page_id: number; url: string; node_path: string | null; snippet: string | null; present: number }[];
  return rows.map((r) => ({ pageId: r.page_id, url: r.url, nodePath: r.node_path, snippet: r.snippet, present: r.present === 1 }));
}

/** One act, with every element it covers. Null when it does not stand, or is not of this site. */
export function approval(db: Db, siteId: number, key: string, page: { limit?: number; offset?: number } = {}): { act: Approval; total: number; places: ApprovedPlace[] } | null {
  const act = acts(db, siteId).find((a) => a.key === key);
  return act ? { act, total: act.items, places: places(db, siteId, act, page.limit ?? 50, page.offset ?? 0) } : null;
}

/** How a pass was given, in words. */
export const HOW: Record<NonNullable<ReviewRow["basis"]>, string> = {
  measured: "With all others whose measured contrast meets the ratio",
  symbol: "With all others that show only a symbol",
  focus: "With all others that changed clearly in pictures when they got keyboard focus",
  alike: "With a group of elements built the same way",
  cross: "With a group of elements built the same way, which only the third engine asked about",
  picture: "With other images that the scanner could not read, seen side by side",
};
export const howOf = (a: Pick<Approval, "kind" | "basis">): string => (a.kind === "false-positive" ? "A failure an engine reported, marked a false positive" : a.basis ? HOW[a.basis] : "Judged by itself");

/** Every element of every approval that stands: who, when, what and where. */
export function exportApprovals(db: Db, siteId: number, filter: ApprovalFilter = {}, now: Date = new Date()): Csv {
  function* rows() {
    for (const a of acts(db, siteId)) {
      if (filter.by && a.by !== filter.by) continue;
      for (let at = 0; at < a.items; at += 500) for (const p of places(db, siteId, a, 500, at)) yield [a.at ?? "", a.by ?? "", a.kind === "pass" ? "judged a pass" : "marked a false positive", howOf(a), a.reason ?? "", a.title, a.criteria, p.url, p.nodePath ?? "", p.snippet ?? "", p.present ? "yes" : "no", a.issueId ?? ""];
    }
  }
  return csv(db, siteId, "manual-approvals", ["when (UTC)", "who", "decision", "how it was given", "reason", "what is checked", "WCAG success criteria", "page URL", "element path", "HTML (redacted)", "still on the page", "issue id"], rows(), now);
}
