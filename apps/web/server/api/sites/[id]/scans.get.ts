import { core } from "../../../utils/core";
import { pageNum, siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib } = await core();
  const page = pageNum(getQuery(event).page);
  const { total, rows } = lib.scanList(db, siteId, { limit: 50, offset: (page - 1) * 50 });
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, isAdmin, total, rows, pageSize: 50, status: lib.siteStatus(db, siteId) };
});
