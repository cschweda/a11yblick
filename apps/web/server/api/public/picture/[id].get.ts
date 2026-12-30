import { core } from "../../../utils/core";
import { fail, idParam } from "../../../utils/http";
import { onSummary } from "../../../utils/on-summary";
import { sendHomePicture } from "../../../utils/picture";

// The picture of a home page on the public summary: for a site an admin put
// there, while the summary is on, and for no other. It is the top of a page
// anyone can open, with nothing of the scan drawn on it, or the picture an
// admin supplied to be shown there (design §5.6, §10.5). Of a site behind a
// password, only the supplied one.
export default defineEventHandler(async (event) => {
  const all = await core();
  const id = idParam(event);
  if (!onSummary(all, id)) return fail(404, "Not found.");
  return sendHomePicture(event, all.auth.ownPicture(all.accounts, id) ?? (all.auth.sitePassword(all.accounts, id) ? null : all.lib.readHomePicture(all.shots, id)));
});
