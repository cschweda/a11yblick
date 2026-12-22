import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";
import { scanningOf } from "../../../utils/scanning";

// Whether a scan of this site waits or runs: asked every few seconds by a
// screen whose own data is too much to read that often (the record).
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { db, lib } = await core();
  return { scanning: scanningOf(db, lib, siteId) };
});
