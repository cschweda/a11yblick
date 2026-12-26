import { core } from "../../../../utils/core";
import { siteOf } from "../../../../utils/http";

// The site's links that still work. The links themselves are not kept, so they cannot be shown again.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event, "edit");
  const { accounts, auth } = await core();
  return { links: auth.sharedReports(accounts, siteId) };
});
