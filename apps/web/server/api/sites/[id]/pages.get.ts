import { core } from "../../../utils/core";
import { pageFilter } from "../../../utils/filters";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";
import { standingOf } from "../../../utils/scanning";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const { scanning, progress } = standingOf(db, lib, siteId);
  const filter = pageFilter(event);
  const { total, rows, leftOut } = lib.pageList(db, siteId, filter);
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, scanning, progress, total, leftOut, rows, pageSize: filter.limit };
});
