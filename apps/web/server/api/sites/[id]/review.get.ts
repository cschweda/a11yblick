import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { num, oneOf, pageNum, siteOf, text } from "../../../utils/http";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const page = pageNum(q.page);
  const verdict = oneOf(q.verdict, ["unreviewed", "pass", "fail", "all"] as const) ?? "unreviewed";
  const agreement = oneOf(q.why, ["needs-review", "low-trust-review", "alfa-failed-axe-unsure", "axe-failed-alfa-unsure"] as const);
  // WCAG 2.1 A and AA unless something else is asked for: that is the work the score waits on.
  const standard = oneOf(q.standard, ["aa", "other", "all"] as const) ?? "aa";
  const onPage = num(q.onpage);
  const measured = oneOf(q.measured, ["fails", "meets", "none"] as const);
  const focus = oneOf(q.focus, ["none", "faint", "clear"] as const);
  const criterion = /^\d+\.\d+\.\d+$/.test(text(q.criterion, 12)) ? text(q.criterion, 12) : undefined;
  // Each element once, unless every page is asked for or the list is one page's.
  const grouped = !onPage && q.list !== "every";
  const filter = { verdict, ...(standard === "all" ? {} : { standard }), ...(agreement ? { agreement } : {}), ...(criterion ? { criterion } : {}), ...(measured ? { measured } : {}), ...(focus ? { focus } : {}), ...(onPage ? { pageId: Math.floor(onPage) } : {}), limit: 50, offset: (page - 1) * 50 };
  const found = grouped ? lib.reviewGroups(db, siteId, filter) : lib.reviewList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, canEdit, grouped, items: found.total, ...found, standard, elsewhere: standard === "aa" ? lib.reviewList(db, siteId, { ...filter, standard: "other", limit: 1, offset: 0 }).total : 0, enough: canEdit && !onPage ? lib.measuredEnough(db, siteId) : null, pageSize: 50 };
});
