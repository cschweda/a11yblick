import { core } from "../../utils/core";
import { heavyHandler } from "../../utils/heavy";
import { fail, siteOfRow } from "../../utils/http";
import { standingOf } from "../../utils/scanning";
import { ownReport } from "../../utils/voicecap";

export default heavyHandler(async (event) => {
  const { id, site, siteId, canEdit, isAdmin } = await siteOfRow(event, "pages");
  const { db, lib, shots } = await core();
  // A scan waiting or under way for this site: the page says so, and reads itself again as it goes on and when it ends.
  const { scanning, progress } = standingOf(db, lib, siteId);
  const page = lib.pageDetail(db, id);
  if (!page) return fail(404, "Not found.");
  const found = lib.shotOf(db, shots, page.id);
  // Where the picture is kept is nobody's business but the server's.
  const shot = found ? { at: found.at, scanId: found.scanId, width: found.width, height: found.height, cut: found.cut, marks: found.marks, unmarked: found.unmarked } : null;
  const said = lib.pageReading(db, page.id);
  const reading = said && { ...said, reportUrl: ownReport(said.reportUrl) };
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, isAdmin, page, shot, scanning, progress, reading };
});
