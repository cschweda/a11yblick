import { core } from "../../../utils/core";
import { pageFilter } from "../../../utils/filters";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";

// Images a screen reader may not be able to read (design §5.12).
export default heavyHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  const { limit, offset } = pageFilter(event);
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, count: lib.imagePages(db, siteId), pdfNote: lib.PDF_NOTE, pageSize: 50, ...lib.imageRows(db, siteId, { limit, offset }) };
});
