import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, siteOf } from "../../../utils/http";
import { scanningOf } from "../../../utils/scanning";

// A site's record: what is handed to an auditor. For people who may see the site.
export default heavyHandler(async (event) => {
  const { siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const found = lib.oneRead(db, () => lib.siteRecord(db, siteId));
  if (!found) return fail(404, "Not found.");
  // Each open finding with the addresses of the first pages it is on.
  const where = lib.issuePages(db, found.findings.flatMap((g) => g.issues.map((i) => i.id)));
  return { ...found, where, canEdit, scanning: scanningOf(db, lib, siteId) };
});
