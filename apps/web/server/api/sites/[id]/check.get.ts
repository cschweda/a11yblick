import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";

// What the Check a page screen shows before anything is checked: the site and
// its newest checks. Not the site's overview, which is worked out from every
// page's results and holds the server while it is.
export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, spotChecks: lib.recentSpotChecks(db, siteId, 5) };
});
