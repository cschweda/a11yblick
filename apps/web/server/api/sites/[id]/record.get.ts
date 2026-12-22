import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, siteOf } from "../../../utils/http";

// A site's record: what is handed to an auditor. For people who may see the site.
export default heavyHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { db, lib } = await core();
  return lib.siteRecord(db, siteId) ?? fail(404, "Not found.");
});
