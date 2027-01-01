import { core } from "../utils/core";
import { heavyHandler } from "../utils/heavy";
import { sessionOf } from "../utils/http";

// The same with what the passes people gave rest on, for the sites this reader may see.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  const { by, outside, breakages, spotCheck, contrastCheck } = lib.loadVerification() ?? {};
  return { report: outside && breakages ? { by, outside, breakages } : null, record: lib.publicRecord(auth.recordCheck(accounts)), passes: lib.passCounts(db, auth.visibleSites(accounts, session.user) ?? lib.liveSiteIds(db)), spotCheck: spotCheck ?? null, contrastCheck: contrastCheck ?? null };
});
