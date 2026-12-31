import type { H3Event } from "h3";
import type { FileFilter, IssueFilter, PageFilter, ReviewFilter } from "@a11yblick/db";
import { num, oneOf, pageNum, text } from "./http";

// A table's filter and sort, read from the address. The same reading serves
// the table and its CSV download, so the file matches what is on screen.

export function issueFilter(event: H3Event): IssueFilter {
  const q = getQuery(event);
  const filter: IssueFilter = {};
  const state = oneOf(q.state, ["open", "fixed", "not-reported", "page-gone", "false-positive", "acknowledged", "all"] as const);
  if (state) filter.state = state;
  // What only a supplier can fix is not mixed in with what the site can: it is asked for.
  const owner = oneOf(q.owner, ["own", "content", "code", "other", "third-party", "all"] as const) ?? "own";
  if (owner !== "all") filter.owner = owner;
  const level = oneOf(q.level, ["A", "AA", "other"] as const);
  if (level) filter.level = level;
  const label = oneOf(q.label, ["new", "engine-update", "regressed"] as const);
  if (label) filter.label = label;
  const engine = oneOf(q.engine, ["both", "alfa", "axe", "own"] as const);
  if (engine) filter.engine = engine;
  const scored = oneOf(q.scored, ["yes", "no", "all"] as const);
  if (scored) filter.scored = scored;
  if (/^\d+\.\d+\.\d+$/.test(text(q.criterion, 12))) filter.criterion = text(q.criterion, 12);
  if (text(q.q, 100)) filter.q = text(q.q, 100);
  if (text(q.sort, 20)) filter.sort = text(q.sort, 20);
  const dir = oneOf(q.dir, ["asc", "desc"] as const);
  if (dir) filter.dir = dir;
  const page = pageNum(q.page);
  filter.limit = 50;
  filter.offset = (page - 1) * 50;
  return filter;
}

export function pageFilter(event: H3Event): PageFilter {
  const q = getQuery(event);
  const filter: PageFilter = {};
  const status = oneOf(q.status, ["left-out", "unread", "covered", "unfinished", "set-aside", "scanned", "unstable", "failed", "blocked", "gone", "redirected-out", "not-html", "skipped", "not-scanned"] as const);
  if (status) filter.status = status;
  if (text(q.q, 200)) filter.q = text(q.q, 200);
  if (text(q.sort, 20)) filter.sort = text(q.sort, 20);
  const dir = oneOf(q.dir, ["asc", "desc"] as const);
  if (dir) filter.dir = dir;
  const page = pageNum(q.page);
  filter.limit = 50;
  filter.offset = (page - 1) * 50;
  return filter;
}

export function reviewFilter(event: H3Event): { filter: ReviewFilter; grouped: boolean; standard: "aa" | "other" | "all"; onPage: number | null } {
  const q = getQuery(event);
  // Where the list begins: a page's, or after so many still to do, because a list gets shorter as verdicts are given.
  const skip = /^\d{1,7}$/.test(text(q.skip, 8)) ? Number(text(q.skip, 8)) : (pageNum(q.page) - 1) * 50;
  const verdict = oneOf(q.verdict, ["unreviewed", "pass", "fail", "all"] as const) ?? "unreviewed";
  const agreement = oneOf(q.why, ["needs-review", "low-trust-review", "alfa-failed-axe-unsure", "axe-failed-alfa-unsure", "own-review", "ibm-only"] as const);
  // WCAG 2.1 A and AA unless something else is asked for: that is the work the score waits on.
  const standard = oneOf(q.standard, ["aa", "other", "all"] as const) ?? "aa";
  const onPage = num(q.onpage) || null;
  const measured = oneOf(q.measured, ["fails", "meets", "none"] as const);
  const focus = oneOf(q.focus, ["none", "faint", "clear"] as const);
  const criterion = /^\d+\.\d+\.\d+$/.test(text(q.criterion, 12)) ? text(q.criterion, 12) : undefined;
  const check = /^[a-z][a-z0-9_-]{1,80}$/i.test(text(q.check, 81)) ? text(q.check, 81) : undefined;
  const alike = /^[0-9a-f]{16}$/.test(text(q.alike, 17)) ? text(q.alike, 17) : undefined;
  // Each element once, unless every page is asked for or the list is one page's.
  const grouped = !onPage && q.list !== "every";
  const filter: ReviewFilter = { verdict, ...(standard === "all" ? {} : { standard }), ...(agreement ? { agreement } : {}), ...(criterion ? { criterion } : {}), ...(measured ? { measured } : {}), ...(focus ? { focus } : {}), ...(check ? { check } : {}), ...(alike ? { alike } : {}), ...(onPage ? { pageId: Math.floor(onPage) } : {}), limit: 50, offset: skip };
  return { filter, grouped, standard, onPage };
}

export function approvalFilter(event: H3Event): { by?: string; limit: number; offset: number } {
  const q = getQuery(event);
  const by = text(q.by, 200);
  return { ...(by ? { by } : {}), limit: 50, offset: (pageNum(q.page) - 1) * 50 };
}

export function fileFilter(event: H3Event): FileFilter & { limit: number; offset: number } {
  const q = getQuery(event);
  const kind = oneOf(q.kind, ["pdf", "word", "excel", "powerpoint"] as const);
  const answer = oneOf(q.answer, ["broken", "unknown"] as const);
  const dir = oneOf(q.dir, ["asc", "desc"] as const);
  const whose = oneOf(q.whose, ["own", "external"] as const);
  const archive = oneOf(q.archive, ["yes", "no"] as const);
  const grade = oneOf(q.grade, ["A", "B", "C", "D", "F", "none"] as const);
  const moved = oneOf(q.moved, ["better", "worse"] as const);
  const [search, sort] = [text(q.q, 200), text(q.sort, 20)];
  return { ...(q.show === "hidden" ? { hidden: true } : {}), ...(kind ? { kind } : {}), ...(answer ? { answer } : {}), ...(grade ? { grade } : {}), ...(whose ? { whose } : {}), ...(archive ? { archive } : {}), ...(moved ? { moved } : {}), ...(search ? { q: search } : {}), ...(sort ? { sort } : {}), ...(dir ? { dir } : {}), limit: 50, offset: (pageNum(q.page) - 1) * 50 };
}
