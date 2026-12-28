import { core } from "../../../../utils/core";
import { fileFilter } from "../../../../utils/filters";
import { heavyHandler } from "../../../../utils/heavy";
import { siteOf } from "../../../../utils/http";

// The files the site's pages link to (design §17.2). Never in the score.
export default heavyHandler(async (event) => {
  const { site, siteId } = await siteOf(event);
  const { db, lib } = await core();
  const filter = fileFilter(event);
  const { all: _, ...list } = lib.fileList(db, siteId, filter);
  return { site: { id: site.id, name: site.name }, ...list, pageSize: filter.limit };
});
