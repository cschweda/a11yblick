import { core } from "../../utils/core";
import { fail, idParam, sessionOf, siteOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib, shots } = await core();
  const page = lib.pageDetail(db, idParam(event));
  if (!page) return fail(404, "Not found.");
  const { site, canEdit, isAdmin } = await siteOf(event, "see", page.siteId);
  const found = lib.shotOf(db, shots, page.id);
  // Where the picture is kept is nobody's business but the server's.
  const shot = found ? { at: found.at, scanId: found.scanId, width: found.width, height: found.height, cut: found.cut, marks: found.marks, unmarked: found.unmarked } : null;
  // A scan waiting or under way for this site: the page says so, and reloads itself when it ends.
  const active = lib.activeScan(db, page.siteId);
  const scanning = active ? { state: "running" as const, scanId: active.id } : lib.queuedRequest(db, page.siteId) ? { state: "waiting" as const, scanId: null } : null;
  return { site: { id: site.id, name: site.name }, canEdit, isAdmin, page, shot, scanning };
});
