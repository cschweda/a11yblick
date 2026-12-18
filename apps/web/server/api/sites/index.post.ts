import { core } from "../../utils/core";
import { adminOf, attempt, record, text } from "../../utils/http";

// Add a site: a name and a base address. An admin does this in the app, with nobody else involved.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib } = await core();
  const site = await attempt(() => lib.createSite(db, { name: text(body.name, 200), baseUrl: text(body.baseUrl, 2000) }));
  await record(event, "site.added", `site:${site.id}`, { name: site.name, baseUrl: site.base_url });
  return { id: site.id };
});
