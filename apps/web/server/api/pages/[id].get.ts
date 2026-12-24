import { core } from "../../utils/core";
import { heavyHandler } from "../../utils/heavy";
import { fail, siteOfRow } from "../../utils/http";
import { scanningOf } from "../../utils/scanning";

export default heavyHandler(async (event) => {
  const { id, site, canEdit, isAdmin } = await siteOfRow(event, "pages");
  const { db, lib, shots } = await core();
  const page = lib.pageDetail(db, id);
  if (!page) return fail(404, "Not found.");
  const found = lib.shotOf(db, shots, page.id);
  // Where the picture is kept is nobody's business but the server's.
  const shot = found ? { at: found.at, scanId: found.scanId, width: found.width, height: found.height, cut: found.cut, marks: found.marks, unmarked: found.unmarked } : null;
  // A scan waiting or under way for this site: the page says so, and reloads itself when it ends.
  const scanning = scanningOf(db, lib, page.siteId);
  return { site: { id: site.id, name: site.name }, canEdit, isAdmin, page, shot, scanning, reading: lib.pageReading(db, page.id) };
});
