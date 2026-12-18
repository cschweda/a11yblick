import { core } from "../../../utils/core";
import { issueFilter } from "../../../utils/filters";
import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const filter = issueFilter(event);
  const { total, rows } = lib.issueList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, canEdit, total, rows, pageSize: filter.limit, criteria: lib.criteriaTable(db, siteId).map((c) => ({ id: c.id, title: c.title })) };
});
