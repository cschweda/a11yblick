import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";
import { readingsOf } from "../../../utils/voicecap";
import { statusWithRebuild } from "../../../utils/site-status";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib, accounts, auth } = await core();
  const isExternal = lib.externalTo(db, auth.ownFileServers(accounts));
  return lib.oneRead(db, () => ({
    site: { id: site.id, name: site.name, baseUrl: site.base_url },
    canEdit,
    rebuildOn: isAdmin && auth.rebuildHook(accounts, siteId) !== null,
    rebuild: isAdmin ? auth.rebuildOf(accounts, siteId) : null,
    isAdmin,
    overview: lib.siteOverview(db, siteId),
    externalFiles: isExternal && lib.externalLinked(db, siteId, isExternal),
    status: statusWithRebuild({ lib, auth, accounts, db }, siteId),
    spotChecks: lib.recentSpotChecks(db, siteId, 5),
    cross: lib.crossFigures(db, siteId),
    readings: readingsOf(lib.siteReadings(db, siteId)),
  }));
});
