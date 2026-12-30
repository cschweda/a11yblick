import { core } from "../../../utils/core";
import { adminOf, attempt, record, siteOf } from "../../../utils/http";

// A picture an admin supplies for the site, or its removal. The public summary shows it, so it is an admin's (design §5.6).
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  if (body.remove === true) {
    if (auth.removeOwnPicture(accounts, siteId)) await record(event, "site.picture-removed", `site:${siteId}`);
  } else {
    await attempt(() => auth.setOwnPicture(accounts, siteId, typeof body.jpeg === "string" ? body.jpeg : "", event.context.session!.user.email));
    await record(event, "site.picture-supplied", `site:${siteId}`);
  }
  return { ok: true, at: auth.ownPictureAt(accounts, siteId) };
});
