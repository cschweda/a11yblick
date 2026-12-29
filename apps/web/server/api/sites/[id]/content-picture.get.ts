import { core } from "../../../utils/core";
import { num, siteOf } from "../../../utils/http";
import { sendHomePicture } from "../../../utils/picture";

// The picture of an item published on another service (design §10.9), for people who may see the site.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { db, lib, shots } = await core();
  return sendHomePicture(event, lib.readContentPicture(db, shots, siteId, num(getQuery(event).content) ?? 0));
});
