import { core } from "../../../utils/core";
import { pageNum, siteOf } from "../../../utils/http";
import { statusWithRebuild } from "../../../utils/site-status";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib, accounts, auth } = await core();
  const page = pageNum(getQuery(event).page);
  const { total, rows } = lib.scanList(db, siteId, { limit: 50, offset: (page - 1) * 50 });
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, isAdmin, total, rows, pageSize: 50, status: statusWithRebuild({ lib, auth, accounts, db }, siteId) };
});
