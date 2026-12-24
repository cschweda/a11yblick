import { core } from "../../../utils/core";
import { fail, idParam } from "../../../utils/http";
import { sendHomePicture } from "../../../utils/picture";

// The picture of a home page on the public summary: for a site an admin put
// there, while the summary is on, and for no other. It is the top of a page
// anyone can open, with nothing of the scan drawn on it (design §10.5).
export default defineEventHandler(async (event) => {
  const { db, lib, accounts, auth, shots } = await core();
  const id = idParam(event);
  const settings = auth.publicSettings(accounts);
  const shown = settings.enabled && lib.liveSiteIds(db).includes(id) && (settings.allSites || settings.siteIds.includes(id));
  if (!shown) return fail(404, "Not found.");
  return sendHomePicture(event, lib.readHomePicture(shots, id));
});
