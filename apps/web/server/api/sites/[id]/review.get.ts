import { core } from "../../../utils/core";
import { reviewFilter } from "../../../utils/filters";
import { heavyHandler } from "../../../utils/heavy";
import { siteOf } from "../../../utils/http";

export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib } = await core();
  const { filter, grouped, standard, onPage } = reviewFilter(event);
  const found = grouped ? lib.reviewGroups(db, siteId, filter) : lib.reviewList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, canEdit, alsoShow: lib.alsoShown(db, siteId), grouped, items: found.total, ...found, standard, elsewhere: standard === "aa" ? lib.reviewList(db, siteId, { ...filter, standard: "other", limit: 1, offset: 0 }).total : 0, enough: canEdit && !onPage ? lib.measuredEnough(db, siteId) : null, pageSize: 50 };
});
