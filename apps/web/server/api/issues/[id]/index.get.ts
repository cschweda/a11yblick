import { core } from "../../../utils/core";
import { fail, idParam, num, sessionOf, siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib } = await core();
  const page = Math.max(1, Math.floor(num(getQuery(event).page) ?? 1));
  const issue = lib.issueDetail(db, idParam(event), { limit: 100, offset: (page - 1) * 100 });
  if (!issue) return fail(404, "Not found.");
  const { site, canEdit } = await siteOf(event, "see", issue.siteId);
  return { site: { id: site.id, name: site.name }, canEdit, issue, pageSize: 100 };
});
