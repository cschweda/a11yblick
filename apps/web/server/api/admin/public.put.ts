import { core } from "../../utils/core";
import { adminOf, attempt, record, text } from "../../utils/http";

// Turning the public summary on or off, who it names as the contact, and
// which sites are on it. An admin's decision, and in the audit log.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib } = await core();
  const input: Parameters<typeof lib.setPublicSettings>[1] = {};
  if (typeof body.enabled === "boolean") input.enabled = body.enabled;
  if (typeof body.contactName === "string") input.contactName = text(body.contactName, 120);
  if (typeof body.contactEmail === "string") input.contactEmail = text(body.contactEmail, 200);
  if (typeof body.owner === "string") input.owner = text(body.owner, 120);
  if (Array.isArray(body.sites)) input.sites = body.sites.filter((id): id is number => Number.isInteger(id));
  const changed = await attempt(() => lib.setPublicSettings(db, input));
  if (changed.length) await record(event, "public-summary.changed", null, { changed, enabled: lib.publicSettings(db).enabled });
  return { ok: true, changed };
});
