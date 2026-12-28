import { core } from "../utils/core";
import { sessionOf } from "../utils/http";

// How full the queue is (design §6.3): counts only, never which sites.
export default defineEventHandler(async (event) => {
  const { user } = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  const builds = auth.rebuildsWaiting(accounts);
  return {
    scans: { running: lib.scansRunning(db), waiting: lib.scansWaiting(db), yours: lib.scansWaitingFor(db, user.email) },
    rebuilds: { running: auth.rebuildsUnderWay(accounts).length, waiting: builds.length, yours: builds.filter((b) => b.rebuild.by === user.email).length },
  };
});
