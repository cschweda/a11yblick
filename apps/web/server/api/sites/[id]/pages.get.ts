import { core } from "../../../utils/core";
import { pageFilter } from "../../../utils/filters";
import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  const filter = pageFilter(event);
  const { total, rows } = lib.pageList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, total, rows, pageSize: filter.limit };
});
