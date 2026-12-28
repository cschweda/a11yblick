import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { fail, record, siteOf } from "../../../utils/http";

// Cancel what is waiting (its requester, or an admin) or what is running (an
// admin). A cancelled scan's results stay viewable and never reach the score.
export default defineEventHandler(async (event) => {
  const { siteId, session, isAdmin } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as { what?: unknown; request?: unknown; scan?: unknown };
  mayAsk(event);
  const { db, lib } = await core();
  if (body.what === "queued") {
    // Two can wait, a scan of the site and a list of pages: the one that was shown is the one that is cancelled.
    const queued = [lib.queuedRequest(db, siteId), lib.queuedRescan(db, siteId)].find((r) => r?.id === body.request);
    if (!queued) return fail(400, "That scan is no longer waiting.");
    const requesters = lib.storedTexts(lib.stored(queued.requested_by));
    // Requests merge: one that others, or the schedule, asked for as well is not one person's to end.
    if (!isAdmin && !(requesters.length > 0 && requesters.every((who) => who === session.user.email))) return fail(403, requesters.includes(session.user.email) ? "Somebody else, or the schedule, has asked for this scan too. Only an admin can cancel it." : "Only the person who asked for it, or an admin, can cancel a waiting scan.");
    if (!lib.cancelRequest(db, queued.id)) return fail(400, "That scan has just started. An admin can cancel it.");
    await record(event, "scan.request-cancelled", `site:${siteId}`, { request: queued.id });
    return { ok: true };
  }
  if (!isAdmin) return fail(403, "Only an admin can cancel a running scan.");
  if (body.what !== "running") return fail(400, "Say what to cancel: the scan that waits, or the one that runs.");
  const active = [lib.activeScan(db, siteId), lib.activeRescan(db, siteId)].find((s) => s?.id === body.scan);
  if (!active) return fail(400, "That scan is no longer running.");
  lib.cancelScan(db, active.id);
  await record(event, "scan.cancelled", `site:${siteId}`, { scan: active.id });
  return { ok: true };
});
