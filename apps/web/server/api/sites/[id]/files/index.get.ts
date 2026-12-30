import config from "../../../../../../../a11yblick.config.ts";
import { core } from "../../../../utils/core";
import { fileFilter } from "../../../../utils/filters";
import { heavyHandler } from "../../../../utils/heavy";
import { fileAuditHome, withOwnReport } from "../../../../utils/file-grades";
import { siteOf } from "../../../../utils/http";

// The files the site's pages link to (design §17.2). Never in the score.
export default heavyHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib, accounts, auth } = await core();
  const filter = fileFilter(event);
  const { all: _, ...list } = lib.fileList(db, siteId, filter, lib.externalTo(db, auth.ownFileServers(accounts)), lib.archivedOn(auth.archiveServers(accounts)));
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, owner: auth.publicSettings(accounts).owner, ...list, rows: list.rows.map(withOwnReport), grader: fileAuditHome()?.host ?? null, everyMs: config.fileGrades.screenEveryMs, pageSize: filter.limit };
});
