import { core } from "../../../utils/core";
import { fail, idParam, sessionOf, siteOf } from "../../../utils/http";

// An element before or after it got the keyboard's focus (design §5.10), for
// people who may see its site.
export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib, shots } = await core();
  const id = idParam(event);
  const item = db.prepare("select site_id from review_items where id = ?").get(id) as { site_id: number } | undefined;
  if (!item) return fail(404, "Not found.");
  await siteOf(event, "see", item.site_id);
  const view = getQuery(event).view;
  const png = view === "before" || view === "after" ? lib.readFocus(db, shots, id, view) : null;
  if (!png) return fail(404, "Not found.");
  setResponseHeader(event, "content-type", "image/png");
  setResponseHeader(event, "cache-control", "private, no-store");
  setResponseHeader(event, "x-content-type-options", "nosniff");
  return png;
});
