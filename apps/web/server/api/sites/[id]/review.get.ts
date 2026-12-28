import { core } from "../../../utils/core";
import { reviewFilter } from "../../../utils/filters";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";
import { noteSite } from "../../../utils/notes";
import { standingOf } from "../../../utils/scanning";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin } = await siteOf(event);
  const { db, lib, shots, accounts, auth } = await core();
  const noted = auth.noteCounts(accounts, noteSite(site));
  const { filter, grouped, standard, onPage } = reviewFilter(event);
  // Without the pages stored: this list is read again when a scan ends, and not while one runs.
  const { scanning, progress: { ended, completed } } = standingOf(db, lib, siteId);
  const found = grouped ? lib.reviewGroups(db, siteId, filter) : lib.reviewList(db, siteId, filter);
  // The page's picture, when it is of the scan that found the item: another scan's would show another place.
  const rows = found.rows.map((row) => {
    const shot = row.place ? lib.shotOf(db, shots, row.pageId) : null;
    const same = shot && shot.scanId === row.lastSeenScan;
    return { ...row, notesOn: noted[`review:${lib.reviewNoteId(row)}`] ?? 0, shot: same ? { at: shot.at, width: shot.width, height: shot.height } : null };
  });
  return { site: { id: site.id, name: site.name, baseUrl: site.base_url }, canEdit, isAdmin, scanning, progress: { ended, completed }, alsoShow: lib.alsoShown(db, siteId), grouped, items: found.total, ...found, rows, standard, elsewhere: standard === "aa" ? lib.reviewList(db, siteId, { ...filter, standard: "other", limit: 1, offset: 0 }).total : 0, enough: canEdit && !onPage ? lib.measuredEnough(db, siteId) : null, seen: canEdit && !onPage ? lib.focusSeen(db, siteId) : null, questions: onPage ? [] : lib.reviewQuestions(db, siteId, standard === "all" ? {} : { standard }), unread: canEdit && !onPage ? lib.unreadImages(db, siteId, shots) : null, symbols: canEdit && !onPage ? lib.symbolsOnly(db, siteId) : null, cross: canEdit && !onPage ? lib.crossGroups(db, siteId) : null, pageSize: 50, start: filter.offset ?? 0 };
});
