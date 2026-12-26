import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";
import { standingOf } from "../../../utils/scanning";

// Whether a scan of this site waits or runs, and how far its scans have come: asked every few seconds by the
// screens that show it, whose own data is too much to read that often.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { db, lib } = await core();
  return standingOf(db, lib, siteId);
});
