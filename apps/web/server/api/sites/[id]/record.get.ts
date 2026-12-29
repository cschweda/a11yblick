import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, siteOf } from "../../../utils/http";
import { standingOf } from "../../../utils/scanning";

// A site's record: what is handed to an auditor. For people who may see the site.
export default heavyHandler(async (event) => {
  const { siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  // Without the count of pages read: a record is as of the time it was made, and is read again only when a scan ends.
  const { scanning, progress: { ended, completed } } = standingOf(db, lib, siteId);
  const found = lib.oneRead(db, () => lib.siteRecord(db, siteId));
  if (!found) return fail(404, "Not found.");
  // Each open finding with the addresses of the first pages it is on.
  const where = lib.issuePages(db, found.findings.flatMap((g) => g.issues.map((i) => i.id)));
  return { ...found, content: lib.elsewhereOnRecord(db, siteId), where, canEdit, scanning, progress: { ended, completed } };
});
