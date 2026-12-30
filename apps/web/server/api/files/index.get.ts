import { core } from "../../utils/core";
import { fileAuditHome } from "../../utils/file-grades";
import { heavyHandler } from "../../utils/heavy";
import { sessionOf } from "../../utils/http";

// The files that every site this user may see links to, in figures (design §17.2). The same as on each site's own list.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  const isExternal = lib.externalTo(db, auth.ownFileServers(accounts));
  const isArchived = lib.archivedOn(auth.archiveServers(accounts));
  return {
    grader: fileAuditHome()?.host ?? null,
    sites: lib.siteSummaries(db, auth.visibleSites(accounts, session.user)).map((site) => {
      const { files, external, archived, grades, ungraded, better, worse, broken, pagesRead, pagesInAll, full } = lib.fileList(db, site.id, { limit: 1 }, isExternal, isArchived);
      return { id: site.id, name: site.name, files, external, archived, grades, ungraded, better, worse, broken, pagesRead, pagesInAll, full };
    }),
  };
});
