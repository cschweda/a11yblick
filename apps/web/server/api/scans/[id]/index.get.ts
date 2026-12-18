import { core } from "../../../utils/core";
import { fail, idParam, num, oneOf, sessionOf, siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib } = await core();
  const q = getQuery(event);
  const page = Math.max(1, Math.floor(num(q.page) ?? 1));
  const status = oneOf(q.status, ["scanned", "unstable", "failed", "blocked", "gone", "redirected-out", "not-html", "skipped"] as const);
  const detail = lib.scanDetail(db, idParam(event), { ...(status ? { status } : {}), limit: 100, offset: (page - 1) * 100 });
  if (!detail) return fail(404, "Not found.");
  const { site } = await siteOf(event, "see", detail.siteId);
  return { site: { id: site.id, name: site.name }, ...detail, pageSize: 100 };
});
