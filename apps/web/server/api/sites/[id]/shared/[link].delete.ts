import { core } from "../../../../utils/core";
import { fail, idParam, record, siteOf } from "../../../../utils/http";

// Turn a link off. It stops working at once.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event, "edit");
  const link = idParam(event, "link");
  const { accounts, auth } = await core();
  if (!auth.endSharedReport(accounts, siteId, link)) return fail(404, "Not found.");
  await record(event, "report.unshared", `site:${siteId}`, { link });
  return { ok: true };
});
