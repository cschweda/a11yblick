import { core } from "../../../../utils/core";
import { needsConfirmed } from "../../../../utils/confirm";
import { adminOf, attempt, fail, idParam, oneOf, record, text } from "../../../../utils/http";

// Change a user: name, role, the sites they may see, disabled or not, or end their sessions.
export default defineEventHandler(async (event) => {
  const session = adminOf(event);
  const userId = idParam(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib, accounts, auth } = await core();
  const before = auth.getUser(accounts, userId);
  if (!before) return fail(404, "Not found.");
  // An admin looks after editors and auditors. Admins, passwords, locks and two-step sign-in are a superadmin's.
  const isSuper = session.user.role === "superadmin";
  if (!auth.mayManage(session.user.role, before.role)) return fail(403, "Only a superadmin can change an admin or a superadmin.");
  if (!isSuper && (body.unlock === true || body.twoStepOff === true)) return fail(403, "Only a superadmin can do this.");
  if (body.unlock === true) {
    if (auth.unlock(accounts, userId)) await record(event, "user.unlocked", `user:${userId}`, { email: before.email });
    return { ok: true };
  }
  if (body.signOut === true) {
    const ended = auth.endAllSessions(accounts, userId, userId === session.user.id ? { except: session.id } : {});
    await record(event, "user.signed-out", `user:${userId}`, { sessions: ended });
    return { ok: true };
  }
  // The two above take nothing away that signing in does not give back. The rest does.
  needsConfirmed(event);
  if (body.twoStepOff === true) {
    // For somebody who has lost both the phone and the backup codes. They must set it up again, within the time a new account has.
    if (userId === session.user.id) return fail(400, "Your own stays on. For another phone, use Your account (your email address, at the top of the page).");
    if (auth.endTwoStep(accounts, userId)) {
      const ended = auth.endAllSessions(accounts, userId);
      await record(event, "user.two-step-off", `user:${userId}`, { email: before.email, sessions: ended });
    }
    return { ok: true };
  }
  const change: Parameters<typeof auth.updateUser>[2] = {};
  if (typeof body.name === "string") change.name = text(body.name, 120);
  if (typeof body.title === "string") change.title = text(body.title, 200);
  const role = oneOf(body.role, ["superadmin", "admin", "editor", "viewer"] as const);
  if (role && !auth.mayManage(session.user.role, role)) return fail(403, "Only a superadmin can make someone an admin or a superadmin.");
  if (role) change.role = role;
  if (body.accessDays === null || typeof body.accessDays === "number") {
    if (!isSuper && body.accessDays !== auth.ACCESS.defaultDays) return fail(403, `An admin renews access for ${auth.ACCESS.defaultDays} days. Only a superadmin can choose another time.`);
    change.accessDays = body.accessDays;
  }
  if (typeof body.disabled === "boolean") {
    if (body.disabled && userId === session.user.id) return fail(400, "You cannot disable your own account.");
    change.disabled = body.disabled;
  }
  if (Array.isArray(body.siteIds)) {
    const real = new Set(lib.liveSiteIds(db));
    change.siteIds = body.siteIds.filter((id): id is number => Number.isInteger(id) && real.has(id as number));
  }
  const after = await attempt(() => auth.updateUser(accounts, userId, change));
  await record(event, "user.changed", `user:${userId}`, { email: before.email, ...(role && role !== before.role ? { role: `${before.role} → ${role}` } : {}), ...(after.title !== before.title ? { title: after.title ?? "none" } : {}), ...(change.disabled !== undefined ? { disabled: change.disabled } : {}), ...(change.siteIds ? { sites: change.siteIds } : {}), ...(after.access_until !== before.access_until ? { accessUntil: after.access_until ?? "no end" } : {}) });
  return { ok: true, user: after };
});
