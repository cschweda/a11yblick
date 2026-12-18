import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib } = await core();
  return {
    site: { id: site.id, name: site.name, baseUrl: site.base_url },
    canEdit,
    isAdmin,
    overview: lib.siteOverview(db, siteId),
    status: lib.siteStatus(db, siteId),
    spotChecks: lib.recentSpotChecks(db, siteId, 5),
  };
});
