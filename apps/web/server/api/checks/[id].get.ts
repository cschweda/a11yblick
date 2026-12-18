import { core } from "../../utils/core";
import { fail, idParam, sessionOf, siteOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib } = await core();
  const check = lib.getSpotCheck(db, idParam(event));
  if (!check || check.siteId === null) return fail(404, "Not found.");
  const { site } = await siteOf(event, "see", check.siteId);
  // The worker records checks by id; people read their names.
  const titles = new Map((db.prepare("select id, name as title from checks").all() as { id: string; title: string }[]).map((c) => [c.id, c.title]));
  const named = <T extends { check: string }>(items: T[] | undefined): (T & { title: string })[] => (items ?? []).map((item) => ({ ...item, title: lib.checkHelp(item.check, titles.get(item.check) ?? item.check).title }));
  const result = check.result as { findings?: { check: string; scored: boolean }[]; against?: null | Record<"gone" | "still" | "added", { check: string }[]> } | null;
  if (result?.findings) result.findings = named(result.findings).sort((a, b) => Number(b.scored) - Number(a.scored));
  if (result?.against) for (const key of ["gone", "still", "added"] as const) result.against[key] = named(result.against[key]);
  return { site: { id: site.id, name: site.name }, check };
});
