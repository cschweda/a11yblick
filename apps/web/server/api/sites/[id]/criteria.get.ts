import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  return { site: { id: site.id, name: site.name }, rows: lib.criteriaTable(db, siteId) };
});
