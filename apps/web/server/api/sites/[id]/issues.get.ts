import { core } from "../../../utils/core";
import { issueFilter } from "../../../utils/filters";
import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const filter = issueFilter(event);
  // Grouped by success criterion unless the flat, sortable table is asked for.
  const grouped = getQuery(event).group !== "none";
  const { total, rows } = grouped ? { total: 0, rows: [] } : lib.issueList(db, siteId, filter);
  const groups = grouped ? lib.issueGroups(db, siteId, filter) : null;
  return { site: { id: site.id, name: site.name }, canEdit, total: groups ? groups.total : total, rows, groups: groups?.groups ?? null, pageSize: filter.limit, criteria: lib.criteriaTable(db, siteId).map((c) => ({ id: c.id, title: c.title })) };
});
