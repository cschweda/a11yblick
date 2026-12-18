import { core } from "../../../utils/core";
import { num, siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib } = await core();
  const page = Math.max(1, Math.floor(num(getQuery(event).page) ?? 1));
  const { total, rows } = lib.scanList(db, siteId, { limit: 50, offset: (page - 1) * 50 });
  return { site: { id: site.id, name: site.name }, canEdit, isAdmin, total, rows, pageSize: 50, status: lib.siteStatus(db, siteId) };
});
