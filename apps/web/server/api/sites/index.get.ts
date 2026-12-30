import { core } from "../../utils/core";
import { heavyHandler } from "../../utils/heavy";
import { sessionOf } from "../../utils/http";
import { statusWithRebuild, waitingFor } from "../../utils/site-status";

// The Sites screen: every site this user may see, with its score, its open
// issues and its scan status in words (design §11.2).
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth, shots } = await core();
  const isExternal = lib.externalTo(db, auth.ownFileServers(accounts));
  const visible = auth.visibleSites(accounts, session.user);
  const sites = lib.siteSummaries(db, visible).map((site) => ({ ...site, externalFiles: isExternal && lib.externalLinked(db, site.id, isExternal), status: statusWithRebuild({ lib, auth, accounts, db }, site.id), pictured: auth.ownPictureAt(accounts, site.id) ?? lib.homePictureAt(shots, site.id), ownPicture: auth.ownPictureAt(accounts, site.id) !== null }));
  const worker = db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined;
  return { sites, waiting: waitingFor({ lib, db }, visible), canAdd: session.user.role === "admin" || session.user.role === "superadmin", workerHeartbeat: worker?.heartbeat_at ?? null };
});
