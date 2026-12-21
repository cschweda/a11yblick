import type { H3Event } from "h3";
import type { IssueFilter, PageFilter } from "@a11yblick/db";
import { num, oneOf, text } from "./http";

// A table's filter and sort, read from the address. The same reading serves
// the table and its CSV download, so the file matches what is on screen.

export function issueFilter(event: H3Event): IssueFilter {
  const q = getQuery(event);
  const filter: IssueFilter = {};
  const state = oneOf(q.state, ["open", "fixed", "page-gone", "false-positive", "acknowledged", "all"] as const);
  if (state) filter.state = state;
  const owner = oneOf(q.owner, ["content", "code", "other"] as const);
  if (owner) filter.owner = owner;
  const level = oneOf(q.level, ["A", "AA", "other"] as const);
  if (level) filter.level = level;
  const label = oneOf(q.label, ["new", "engine-update", "regressed"] as const);
  if (label) filter.label = label;
  const engine = oneOf(q.engine, ["both", "alfa", "axe"] as const);
  if (engine) filter.engine = engine;
  const scored = oneOf(q.scored, ["yes", "no", "all"] as const);
  if (scored) filter.scored = scored;
  if (/^\d+\.\d+\.\d+$/.test(text(q.criterion, 12))) filter.criterion = text(q.criterion, 12);
  if (text(q.q, 100)) filter.q = text(q.q, 100);
  if (text(q.sort, 20)) filter.sort = text(q.sort, 20);
  const dir = oneOf(q.dir, ["asc", "desc"] as const);
  if (dir) filter.dir = dir;
  const page = Math.max(1, Math.floor(num(q.page) ?? 1));
  filter.limit = 50;
  filter.offset = (page - 1) * 50;
  return filter;
}

export function pageFilter(event: H3Event): PageFilter {
  const q = getQuery(event);
  const filter: PageFilter = {};
  const status = oneOf(q.status, ["unread", "set-aside", "scanned", "unstable", "failed", "blocked", "gone", "redirected-out", "not-html", "skipped", "not-scanned"] as const);
  if (status) filter.status = status;
  if (text(q.q, 200)) filter.q = text(q.q, 200);
  if (text(q.sort, 20)) filter.sort = text(q.sort, 20);
  const dir = oneOf(q.dir, ["asc", "desc"] as const);
  if (dir) filter.dir = dir;
  const page = Math.max(1, Math.floor(num(q.page) ?? 1));
  filter.limit = 50;
  filter.offset = (page - 1) * 50;
  return filter;
}
