import { core } from "../../../utils/core";
import { siteOf, superOf } from "../../../utils/http";
import { findProject } from "../../../utils/rebuild";

// The Netlify project behind this site's address, for the settings form; null when Netlify does not tell. Nothing is saved here.
export default defineEventHandler(async (event) => {
  superOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { db } = await core();
  const site = db.prepare("select base_url from sites where id = ?").get(siteId) as { base_url: string };
  return { project: await findProject(site.base_url) };
});
