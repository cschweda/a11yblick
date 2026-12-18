import { core } from "../../../utils/core";
import { fail, record, siteOf } from "../../../utils/http";

// Cancel what is waiting (its requester, or an admin) or what is running (an
// admin). A cancelled scan's results stay viewable and never reach the score.
export default defineEventHandler(async (event) => {
  const { siteId, session, isAdmin } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as { what?: string };
  const { db, lib } = await core();
  if (body.what === "queued") {
    const queued = lib.queuedRequest(db, siteId);
    if (!queued) return fail(400, "Nothing is waiting.");
    const requesters = JSON.parse(queued.requested_by || "[]") as string[];
    if (!isAdmin && !requesters.includes(session.user.email)) return fail(403, "Only the person who asked for it, or an admin, can cancel a waiting scan.");
    lib.cancelRequest(db, queued.id);
    await record(event, "scan.request-cancelled", `site:${siteId}`, { request: queued.id });
    return { ok: true };
  }
  if (!isAdmin) return fail(403, "Only an admin can cancel a running scan.");
  const active = lib.activeScan(db, siteId);
  if (!active) return fail(400, "No scan is running.");
  lib.cancelScan(db, active.id);
  await record(event, "scan.cancelled", `site:${siteId}`, { scan: active.id });
  return { ok: true };
});
