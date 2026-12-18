import { core } from "../../utils/core";
import { fail, idParam, sessionOf, siteOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib } = await core();
  const page = lib.pageDetail(db, idParam(event));
  if (!page) return fail(404, "Not found.");
  const { site, canEdit } = await siteOf(event, "see", page.siteId);
  return { site: { id: site.id, name: site.name }, canEdit, page };
});
