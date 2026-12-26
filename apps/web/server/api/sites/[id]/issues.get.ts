import { core } from "../../../utils/core";
import { issueFilter } from "../../../utils/filters";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";
import { standingOf } from "../../../utils/scanning";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const { scanning, progress } = standingOf(db, lib, siteId);
  const filter = issueFilter(event);
  // Grouped by success criterion unless the flat, sortable table is asked for.
  const grouped = getQuery(event).group !== "none";
  const { total, rows } = grouped ? { total: 0, rows: [] } : lib.issueList(db, siteId, filter);
  const groups = grouped ? lib.issueGroups(db, siteId, filter) : null;
  // Each issue with the addresses of the first pages it is on.
  const where = lib.issuePages(db, groups ? groups.groups.flatMap((g) => g.issues.map((i) => i.id)) : rows.map((i) => i.id));
  return { site: { id: site.id, name: site.name }, canEdit, alsoShow: lib.alsoShown(db, siteId), where, scanning, progress, total: groups ? groups.total : total, rows, groups: groups?.groups ?? null, pageSize: filter.limit, criteria: lib.criteriaTable(db, siteId).map((c) => ({ id: c.id, title: c.title })) };
});
