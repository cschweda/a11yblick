import { core } from "../../../utils/core";
import { num, oneOf, siteOf, text } from "../../../utils/http";

// The checks behind one engine's own figure: which criterion, on which page,
// what the other engine said, and what the score counts it as.
export default defineEventHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const engine = oneOf(q.engine, ["alfa", "axe"] as const) ?? "alfa";
  const outcome = oneOf(q.outcome, ["failed", "passed", "cantTell"] as const) ?? "failed";
  const criterion = /^\d+\.\d+\.\d+$/.test(text(q.criterion, 12)) ? text(q.criterion, 12) : undefined;
  const page = Math.max(1, Math.floor(num(q.page) ?? 1));
  const { total, rows, countedAs } = lib.engineDetail(db, siteId, { engine, outcome, ...(criterion ? { criterion } : {}), limit: 50, offset: (page - 1) * 50 });
  return { site: { id: site.id, name: site.name }, engine, outcome, criterion: criterion ?? null, total, rows, countedAs, figures: lib.engineFigures(db, siteId), pageSize: 50 };
});
