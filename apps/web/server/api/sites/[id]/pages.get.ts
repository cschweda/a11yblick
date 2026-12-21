import { core } from "../../../utils/core";
import { pageFilter } from "../../../utils/filters";
import { siteOf } from "../../../utils/http";
import { scanningOf } from "../../../utils/scanning";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const filter = pageFilter(event);
  const { total, rows } = lib.pageList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, canEdit, scanning: scanningOf(db, lib, siteId), total, rows, pageSize: filter.limit };
});
