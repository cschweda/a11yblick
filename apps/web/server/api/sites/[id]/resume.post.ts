import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { fail, record, siteOf } from "../../../utils/http";

// A scan that paused because the site was blocking it (design §5.2) is taken up again; the blocked pages are tried once more.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event, "edit");
  mayAsk(event);
  const { db, lib } = await core();
  const active = lib.activeScan(db, siteId);
  if (!active || active.state !== "paused") return fail(400, "No scan of this site is paused.");
  lib.resumeScan(db, active.id);
  await record(event, "scan.resumed", `site:${siteId}`, { scan: active.id });
  return { ok: true };
});
