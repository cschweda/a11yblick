import { core } from "../../../utils/core";
import { attempt, record, siteOf, text } from "../../../utils/http";

// Check one page now (design §6.2). The worker does the looking; this only asks.
export default defineEventHandler(async (event) => {
  const { siteId, session } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib } = await core();
  const check = await attempt(() => lib.requestSpotCheck(db, { siteId, url: text(body.url, 2100), by: session.user.email }));
  await record(event, "spot-check.requested", `site:${siteId}`, { url: check.url });
  return { id: check.id };
});
