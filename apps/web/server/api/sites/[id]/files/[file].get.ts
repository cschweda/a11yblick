import config from "../../../../../../../a11yblick.config.ts";
import { core } from "../../../../utils/core";
import { ownFileReport, withOwnReport } from "../../../../utils/file-grades";
import { heavyHandler } from "../../../../utils/heavy";
import { fail, num, siteOf } from "../../../../utils/http";

// One file, and every page that links to it (design §17.2).
export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib, accounts, auth } = await core();
  const found = lib.fileDetail(db, siteId, num(getRouterParam(event, "file")) || 0, lib.externalTo(db, auth.ownFileServers(accounts)), lib.archivedOn(auth.archiveServers(accounts)));
  if (!found) return fail(404, "No page of this site links to that file any more.");
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, owner: auth.publicSettings(accounts).owner, pages: found.pages, history: found.history.map((g) => ({ ...g, reportUrl: ownFileReport(g.reportUrl) })), mayCheck: canEdit, askAgainDays: config.files.askAgainDays, file: withOwnReport(found.file) };
});
