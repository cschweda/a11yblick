import { core } from "../../../utils/core";
import { approvalFilter } from "../../../utils/filters";
import { heavyHandler } from "../../../utils/heavy";
import { fail, siteOf, text } from "../../../utils/http";

// What people approved on this site, by whom and when (design §10.8); with
// `act`, one approval and every element it covers. For everyone who may see
// the site: an auditor's login reads it too.
export default heavyHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  const filter = approvalFilter(event);
  const key = text(getQuery(event).act, 20);
  const head = { site: { id: site.id, name: site.name, baseUrl: site.base_url }, at: new Date().toISOString(), pageSize: filter.limit };
  if (key) {
    const one = lib.approval(db, siteId, key, filter);
    if (!one) return fail(404, "This approval no longer stands, or was given in another way since.");
    return { ...head, one, list: null, content: [] };
  }
  return { ...head, one: null, list: lib.approvals(db, siteId, filter), content: lib.elsewhereOnRecord(db, siteId) };
});
