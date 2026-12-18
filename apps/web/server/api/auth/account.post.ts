import { core } from "../../utils/core";
import { attempt, clearSessionCookie, fail, oneOf, record, sessionOf, text } from "../../utils/http";

const MAX_WRONG = 5;
const WINDOW_MS = 15 * 60_000;
/** wrong current-password tries, by account; one web process serves an instance */
const wrong = new Map<number, number[]>();

// Changes to one's own account: name, theme, password.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const theme = oneOf(body.theme, ["dark", "light", "system"] as const);
  if (theme) auth.updateUser(accounts, session.user.id, { theme });
  if (typeof body.name === "string") {
    await attempt(() => auth.updateUser(accounts, session.user.id, { name: text(body.name, 120) }));
    await record(event, "account.name-changed", `user:${session.user.id}`);
  }
  if (typeof body.newPassword === "string") {
    if (!(await auth.checkPassword(accounts, session.user.id, text(body.currentPassword, 1000)))) {
      // A stolen session must not be a way to guess the password: a few
      // wrong tries end every session of the account, and signing in again
      // is behind the sign-in limits.
      const now = Date.now();
      const tries = (wrong.get(session.user.id) ?? []).filter((at) => now - at < WINDOW_MS);
      tries.push(now);
      wrong.set(session.user.id, tries);
      await record(event, "account.password-check-failed", `user:${session.user.id}`, { tries: tries.length });
      if (tries.length >= MAX_WRONG) {
        wrong.delete(session.user.id);
        auth.endAllSessions(accounts, session.user.id);
        clearSessionCookie(event);
        await record(event, "sign-out.everywhere", `user:${session.user.id}`, { reason: "too many wrong passwords" });
        return fail(401, "Too many wrong passwords. You have been signed out.");
      }
      return fail(400, "The current password is not right.");
    }
    wrong.delete(session.user.id);
    // Every other session of this account ends; this one stays.
    await attempt(() => auth.setPassword(accounts, session.user.id, text(body.newPassword, 1000), { keepSession: session.id }));
    await record(event, "account.password-changed", `user:${session.user.id}`);
  }
  return { ok: true };
});
