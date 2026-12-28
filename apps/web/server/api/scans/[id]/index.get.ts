import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, oneOf, pageNum, siteOfRow } from "../../../utils/http";

export default heavyHandler(async (event) => {
  const { id, site } = await siteOfRow(event, "scans");
  const { db, lib } = await core();
  const q = getQuery(event);
  const page = pageNum(q.page);
  const status = oneOf(q.status, ["scanned", "unstable", "failed", "blocked", "gone", "redirected-out", "not-html", "skipped"] as const);
  const detail = lib.scanDetail(db, id, { ...(status ? { status } : {}), limit: 100, offset: (page - 1) * 100 });
  if (!detail) return fail(404, "Not found.");
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, ...detail, pageSize: 100 };
});
