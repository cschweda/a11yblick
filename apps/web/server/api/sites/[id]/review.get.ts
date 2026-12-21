import { core } from "../../../utils/core";
import { num, oneOf, siteOf, text } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const page = Math.max(1, Math.floor(num(q.page) ?? 1));
  const verdict = oneOf(q.verdict, ["unreviewed", "pass", "fail", "all"] as const) ?? "unreviewed";
  const agreement = oneOf(q.why, ["needs-review", "low-trust-review", "alfa-failed-axe-unsure", "axe-failed-alfa-unsure"] as const);
  const onPage = num(q.onpage);
  const measured = oneOf(q.measured, ["fails", "meets", "none"] as const);
  const criterion = /^\d+\.\d+\.\d+$/.test(text(q.criterion, 12)) ? text(q.criterion, 12) : undefined;
  const { total, rows } = lib.reviewList(db, siteId, { verdict, ...(agreement ? { agreement } : {}), ...(criterion ? { criterion } : {}), ...(measured ? { measured } : {}), ...(onPage ? { pageId: Math.floor(onPage) } : {}), limit: 50, offset: (page - 1) * 50 });
  return { site: { id: site.id, name: site.name }, canEdit, total, rows, pageSize: 50 };
});
