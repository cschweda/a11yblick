import type { H3Event } from "h3";
import type { LedgerFilter } from "@a11yblick/db";
import { num, oneOf, text } from "./http";

/** The ledger's filters, from a request's query. */
export function ledgerFilter(event: H3Event): LedgerFilter {
  const q = getQuery(event);
  const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);
  const filter: LedgerFilter = {};
  const site = num(q.site);
  const scan = num(q.scan);
  if (site !== undefined) filter.siteId = site;
  if (scan !== undefined) filter.scanId = scan;
  const kind = oneOf(q.kind, ["page", "scan", "review"] as const);
  if (kind) filter.kind = kind;
  const url = text(q.url, 2000).trim();
  if (url) filter.url = url;
  const from = day(q.from);
  const to = day(q.to);
  if (from) filter.from = from;
  if (to) filter.to = to;
  return filter;
}
