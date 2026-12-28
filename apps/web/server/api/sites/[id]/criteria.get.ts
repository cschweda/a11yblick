import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";

export default heavyHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, rows: lib.criteriaTable(db, siteId) };
});
