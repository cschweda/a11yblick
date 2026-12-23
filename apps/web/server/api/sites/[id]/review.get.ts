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
  const onPage = num(q.onpage);
  const measured = oneOf(q.measured, ["fails", "meets", "none"] as const);
  const focus = oneOf(q.focus, ["none", "faint", "clear"] as const);
  const criterion = /^\d+\.\d+\.\d+$/.test(text(q.criterion, 12)) ? text(q.criterion, 12) : undefined;
  // Each element once, unless every page is asked for or the list is one page's.
  const grouped = !onPage && q.list !== "every";
  const filter = { verdict, ...(agreement ? { agreement } : {}), ...(criterion ? { criterion } : {}), ...(measured ? { measured } : {}), ...(focus ? { focus } : {}), ...(onPage ? { pageId: Math.floor(onPage) } : {}), limit: 50, offset: (page - 1) * 50 };
  const found = grouped ? lib.reviewGroups(db, siteId, filter) : lib.reviewList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, canEdit, grouped, items: found.total, ...found, pageSize: 50 };
});
