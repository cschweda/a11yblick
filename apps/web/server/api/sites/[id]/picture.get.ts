import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";
import { sendHomePicture } from "../../../utils/picture";

// The picture of a site's home page, for people who may see the site.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { lib, shots } = await core();
  return sendHomePicture(event, lib.readHomePicture(shots, siteId));
});
