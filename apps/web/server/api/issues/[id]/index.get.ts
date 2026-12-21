import { core } from "../../../utils/core";
import { fail, idParam, num, sessionOf, siteOf } from "../../../utils/http";
import { scanningOf } from "../../../utils/scanning";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib, shots } = await core();
  const page = Math.max(1, Math.floor(num(getQuery(event).page) ?? 1));
  const issue = lib.issueDetail(db, idParam(event), { limit: 100, offset: (page - 1) * 100 });
  if (!issue) return fail(404, "Not found.");
  const { site, canEdit } = await siteOf(event, "see", issue.siteId);
  // One place to see it: the first element, still open, that is outlined in its page's picture.
  let example: { pageId: number; url: string; at: string; width: number; height: number; mark: { n: number; x: number; y: number; w: number; h: number } } | null = null;
  for (const o of issue.occurrenceRows.filter((row) => row.state === "open" && row.nodePath).slice(0, 12)) {
    const shot = lib.shotOf(db, shots, o.pageId);
    const mark = shot?.marks.find((m) => m.path === o.nodePath);
    if (shot && mark) {
      example = { pageId: o.pageId, url: o.url, at: shot.at, width: shot.width, height: shot.height, mark: { n: mark.n, x: mark.x, y: mark.y, w: mark.w, h: mark.h } };
      break;
    }
  }
  // How many pages a scan would read again to see whether this is fixed, and whether one is waiting or under way.
  const rescanPages = lib.issueRescanPages(db, issue.id)?.urls.length ?? 0;
  return { site: { id: site.id, name: site.name }, canEdit, issue, example, pageSize: 100, where: lib.issuePages(db, [issue.id])[issue.id] ?? [], rescanPages, scanning: scanningOf(db, lib, issue.siteId) };
});
