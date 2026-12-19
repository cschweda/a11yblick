import { core } from "../../../utils/core";
import { fail, idParam, sessionOf, siteOf } from "../../../utils/http";

// A page's picture (design §5.6), for people who may see the page's site.
export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib, shots } = await core();
  const id = idParam(event);
  const page = db.prepare("select site_id from pages where id = ?").get(id) as { site_id: number } | undefined;
  if (!page) return fail(404, "Not found.");
  await siteOf(event, "see", page.site_id);
  // Read with care (see readShot): the worker writes that folder, and this
  // server does not serve whatever it finds there.
  const jpeg = lib.readShot(db, shots, id);
  if (!jpeg) return fail(404, "Not found.");
  setResponseHeader(event, "content-type", "image/jpeg");
  setResponseHeader(event, "cache-control", "private, no-store");
  setResponseHeader(event, "x-content-type-options", "nosniff");
  return jpeg;
});
