import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";
import { sendHomePicture } from "../../../utils/picture";

// The picture of a site's home page, or the one an admin supplied in its place, for people who may see the site.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { lib, shots, accounts, auth } = await core();
  return sendHomePicture(event, auth.ownPicture(accounts, siteId) ?? lib.readHomePicture(shots, siteId));
});
