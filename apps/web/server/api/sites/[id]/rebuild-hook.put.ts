import { core } from "../../../utils/core";
import { attempt, record, siteOf, superOf, text } from "../../../utils/http";

// The webhook that rebuilds a site: a superadmin enters, changes or removes it. It is never sent back, nor written in the audit log.
export default defineEventHandler(async (event) => {
  superOf(event);
  const { siteId } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  if (body.remove === true) {
    auth.removeRebuildHook(accounts, siteId);
    await record(event, "site.rebuild-hook-removed", `site:${siteId}`);
  } else {
    await attempt(() => auth.setRebuildHook(accounts, siteId, { hook: text(body.hook, 400), project: text(body.project, 100) }));
    await record(event, "site.rebuild-hook-set", `site:${siteId}`, { newAddress: text(body.hook, 400).trim() !== "" });
  }
  return { ok: true, on: auth.rebuildHook(accounts, siteId) !== null };
});
