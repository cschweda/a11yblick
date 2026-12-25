import { core } from "../../utils/core";
import { heavyHandler } from "../../utils/heavy";
import { fail, idParam, sessionOf, siteOf } from "../../utils/http";

// A result can be as large as the page it is of: in its turn, as other heavy work is.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib } = await core();
  const check = lib.getSpotCheck(db, idParam(event));
  if (!check) return fail(404, "Not found.");
  // One that belongs to no site is seen by whoever asked for it, and answers anyone else as if it were not there.
  if (check.siteId === null && check.requestedBy !== session.user.email) return fail(404, "Not found.");
  const site = check.siteId === null ? null : (await siteOf(event, "see", check.siteId)).site;
  // The worker records checks by id; people read their names.
  const titles = new Map((db.prepare("select id, name as title from checks").all() as { id: string; title: string }[]).map((c) => [c.id, c.title]));
  const named = <T extends { check: string; outcome?: string }>(items: T[] | undefined): (T & { title: string })[] => (items ?? []).map((item) => ({ ...item, title: (item.outcome === undefined || item.outcome === "failed" ? lib.faultHelp : lib.checkHelp)(item.check, titles.get(item.check) ?? item.check).title }));
  // Written by the scanner: a finding that is not one is left out.
  const kept = (list: unknown): Record<string, unknown>[] => (Array.isArray(list) ? list.filter((f) => typeof f === "object" && f !== null && typeof f.check === "string") : []);
  const raw = check.result as Record<string, unknown> | null;
  if (raw && (typeof raw !== "object" || Array.isArray(raw))) check.result = null;
  else if (raw) {
    raw.comparison = lib.comparisonOf(raw.comparison);
    raw.findings = kept(raw.findings).map((f) => ({ ...f, criteria: lib.storedTexts(f.criteria) }));
    if (typeof raw.against !== "object" || Array.isArray(raw.against)) raw.against = null;
    if (raw.against) for (const key of ["gone", "still", "added"]) (raw.against as Record<string, unknown>)[key] = kept((raw.against as Record<string, unknown>)[key]);
  }
  const result = check.result as { findings?: { check: string; outcome: string; criteria: string[]; scored: boolean }[]; against?: null | Record<"gone" | "still" | "added", { check: string; scored: boolean }[]> } | null;
  // The check found everything; the site's settings say what is shown (design §7.7).
  const shown = lib.shownIn(db, check.siteId);
  const criteriaOf = new Map((db.prepare("select id, criteria from checks").all() as { id: string; criteria: string }[]).map((c) => [c.id, lib.storedTexts(lib.stored(c.criteria))]));
  if (result?.findings) result.findings = result.findings.filter((f) => shown(f.criteria ?? [], f.scored));
  if (result?.against) for (const key of ["gone", "still", "added"] as const) result.against[key] = (result.against[key] ?? []).filter((f) => shown(criteriaOf.get(f.check) ?? [], f.scored));
  if (result?.findings) result.findings = named(result.findings).sort((a, b) => Number(b.scored) - Number(a.scored));
  if (result?.against) for (const key of ["gone", "still", "added"] as const) result.against[key] = named(result.against[key]);
  return { site: site ? { id: site.id, name: site.name } : null, check };
});
