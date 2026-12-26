import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";
import { readingsOf } from "../../../utils/voicecap";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib } = await core();
  return lib.readSite(db, siteId, (read) => ({
    site: { id: site.id, name: site.name, baseUrl: site.base_url },
    canEdit,
    isAdmin,
    overview: lib.siteOverview(db, siteId, new Date(), read),
    status: lib.siteStatus(db, siteId),
    spotChecks: lib.recentSpotChecks(db, siteId, 5),
    cross: lib.crossFigures(db, siteId, read),
    readings: readingsOf(lib.siteReadings(db, siteId, read)),
  }));
});
