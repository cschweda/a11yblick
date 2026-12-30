import config from "../../../../../../a11yblick.config.ts";
import { core } from "../../../utils/core";
import { fail, idParam } from "../../../utils/http";
import { keptSites } from "../../../utils/kept-sites";
import { onSummary } from "../../../utils/on-summary";

// The files that the pages of a site on the public summary visibly link to:
// each one's name, address and whose server it is on (design §10.5). For a
// site an admin put there, while the summary is on, and not where its settings
// say that its files are only counted.
const lists = keptSites();

export default defineEventHandler(async (event) => {
  const all = await core();
  const id = idParam(event);
  if (!onSummary(all, id) || all.auth.publicSettings(all.accounts).filesUnnamed.includes(id)) return fail(404, "Not found.");
  const { db, lib, accounts, auth } = all;
  const servers = auth.ownFileServers(accounts);
  const archives = auth.archiveServers(accounts);
  return lib.oneRead(db, () => lists(db, id, JSON.stringify([servers, archives]), () => ({ files: lib.publicFiles(db, id, lib.externalTo(db, servers), config.publicSummary.filesMost, lib.archivedOn(archives)).files })));
});
