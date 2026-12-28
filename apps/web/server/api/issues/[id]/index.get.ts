import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, pageNum, siteOfRow } from "../../../utils/http";
import { standingOf } from "../../../utils/scanning";

export default heavyHandler(async (event) => {
  const { id, site, siteId, canEdit, isAdmin } = await siteOfRow(event, "issues");
  const { db, lib, shots } = await core();
  const { scanning, progress } = standingOf(db, lib, siteId);
  const page = pageNum(getQuery(event).page);
  const issue = lib.oneRead(db, () => lib.issueDetail(db, id, { limit: 100, offset: (page - 1) * 100 }));
  if (!issue) return fail(404, "Not found.");
  // One place to see it: the first element, still open, that is outlined in its page's picture.
  // And each element's own place, by its row, where its page's picture has it.
  const seen: Record<number, { shot: { at: string; width: number; height: number }; place: { x: number; y: number; w: number; h: number } }> = {};
  const pictures = new Map<number, ReturnType<typeof lib.shotOf>>();
  const pictureOf = (pageId: number) => {
    if (!pictures.has(pageId)) pictures.set(pageId, lib.shotOf(db, shots, pageId));
    return pictures.get(pageId) ?? null;
  };
  for (const o of issue.occurrenceRows) {
    if (o.state !== "open" || !o.nodePath) continue;
    const shot = pictureOf(o.pageId);
    const mark = shot?.marks.find((m) => m.path === o.nodePath);
    if (shot && mark) seen[o.id] = { shot: { at: shot.at, width: shot.width, height: shot.height }, place: { x: mark.x, y: mark.y, w: mark.w, h: mark.h } };
  }
  let example: { pageId: number; url: string; at: string; width: number; height: number; mark: { n: number; x: number; y: number; w: number; h: number } } | null = null;
  for (const o of issue.occurrenceRows.filter((row) => row.state === "open" && row.nodePath).slice(0, 12)) {
    const shot = pictureOf(o.pageId);
    const mark = shot?.marks.find((m) => m.path === o.nodePath);
    if (shot && mark) {
      example = { pageId: o.pageId, url: o.url, at: shot.at, width: shot.width, height: shot.height, mark: { n: mark.n, x: mark.x, y: mark.y, w: mark.w, h: mark.h } };
      break;
    }
  }
  // How many pages a scan would read again to see whether this is fixed.
  const rescanPages = lib.issueRescanPages(db, issue.id)?.urls.length ?? 0;
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, isAdmin, issue, example, seen, pageSize: 100, where: lib.issuePages(db, [issue.id])[issue.id] ?? [], rescanPages, scanning, progress };
});
