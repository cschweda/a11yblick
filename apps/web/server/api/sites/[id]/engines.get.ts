import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { oneOf, pageNum, siteOf, text } from "../../../utils/http";

// The checks behind one engine's own figure: which criterion, on which page,
// what the other engine said, and what the score counts it as. `engine=score`
// lists them by what the score counts, whichever engine settled them.
export default heavyHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const engine = oneOf(q.engine, ["alfa", "axe", "score"] as const) ?? "alfa";
  const outcome = oneOf(q.outcome, ["failed", "passed", "cantTell", "settled"] as const) ?? "failed";
  const criterion = /^\d+\.\d+\.\d+$/.test(text(q.criterion, 12)) ? text(q.criterion, 12) : undefined;
  const page = pageNum(q.page);
  return lib.oneRead(db, () => {
    const { total, rows, countedAs, standing } = lib.engineDetail(db, siteId, { engine, outcome, ...(criterion ? { criterion } : {}), limit: 50, offset: (page - 1) * 50 });
    const { score, held, waiting } = lib.siteScore(db, siteId);
    return { score, held, waiting, site: { id: site.id, name: site.name, baseUrl: site.base_url }, engine, outcome, criterion: criterion ?? null, total, rows, countedAs, standing, figures: lib.engineFigures(db, siteId), pageSize: 50 };
  });
});
