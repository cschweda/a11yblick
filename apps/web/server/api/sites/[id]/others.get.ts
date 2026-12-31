import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";

// What other companies' content on the site's pages fails (design §10.6).
export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib, shots } = await core();
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, ...lib.othersReport(db, siteId, shots), elsewhere: lib.elsewhereList(db, siteId).map((c) => ({ ...c, pictureAt: lib.contentPictureAt(shots, siteId, c.id) })), elsewhereCut: lib.elsewhereCut(db, siteId), canEdit };
});
