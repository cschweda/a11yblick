import { core } from "../../../utils/core";
import { superOf, attempt, oneOf, record, text } from "../../../utils/http";

// Make an invitation. There is no email in v1: the link is shown once, to
// be copied and sent by the admin. It works once, for seven days.
export default defineEventHandler(async (event) => {
  const session = superOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib, accounts, auth } = await core();
  const role = oneOf(body.role, ["superadmin", "admin", "editor", "viewer"] as const) ?? "viewer";
  const real = new Set(lib.liveSiteIds(db));
  const siteIds = Array.isArray(body.siteIds) ? body.siteIds.filter((id): id is number => Number.isInteger(id) && real.has(id as number)) : [];
  const { token, invitation } = await attempt(() => auth.invite(accounts, { email: text(body.email, 254), role, siteIds, createdBy: session.user.id }));
  await record(event, "invitation.created", `invitation:${invitation.id}`, { email: invitation.email, role, sites: siteIds });
  const origin = getRequestHeader(event, "origin") ?? "";
  return { link: `${origin}/invite/${token}`, email: invitation.email, expiresAt: invitation.expires_at };
});
