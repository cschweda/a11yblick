import config from "../../../../../a11yblick.config.ts";
import type { H3Event } from "h3";
import { core } from "../../utils/core";
import { attempt, clearSessionCookie, fail, oneOf, record, sessionOf, text } from "../../utils/http";

const MAX_WRONG: number = config.accounts.passwordChange.maxWrong;
const WINDOW_MS = config.accounts.passwordChange.windowMinutes * 60_000;
/** wrong current-password tries, by account; one web process serves an instance */
const wrong = new Map<number, number[]>();

// Changes to one's own account: name, theme, time zone, password.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const theme = oneOf(body.theme, ["dark", "light", "system"] as const);
  if (theme) auth.updateUser(accounts, session.user.id, { theme });
  if (typeof body.timeZone === "string") {
    const timeZone = text(body.timeZone, 64) || null; // empty: the instance's own
    await attempt(() => auth.updateUser(accounts, session.user.id, { timeZone }));
  }
  if (typeof body.name === "string") {
    await attempt(() => auth.updateUser(accounts, session.user.id, { name: text(body.name, 120) }));
    await record(event, "account.name-changed", `user:${session.user.id}`);
  }
  if (typeof body.newPassword === "string") {
    // A stolen session must not be a way to guess the password. Every try is
    // counted before the password is looked at, so tries sent at once cannot
    // slip past the limit; only a right password clears the count, and
    // otherwise it runs out with time.
    const userId = session.user.id;
    const now = Date.now();
    const tries = (wrong.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);
    if (tries.length >= MAX_WRONG) return signedOut(event, userId);
    tries.push(now);
    wrong.set(userId, tries);
    const right = await auth.checkPassword(accounts, userId, text(body.currentPassword, 1000));
    // The check takes a moment: the session may have ended meanwhile.
    if (!auth.sessionAlive(accounts, session)) return fail(401, "Sign in again.");
    if (!right) {
      await record(event, "account.password-check-failed", `user:${userId}`, { tries: tries.length });
      if (tries.length >= MAX_WRONG) return signedOut(event, userId);
      return fail(400, "The current password is not right.");
    }
    wrong.delete(userId);
    // Every other session of this account ends; this one stays.
    await attempt(() => auth.setPassword(accounts, userId, text(body.newPassword, 1000), { keepSession: session.id }));
    await record(event, "account.password-changed", `user:${userId}`);
  }
  return { ok: true };
});

/** Too many wrong passwords: every session of the account ends. Signing in again is behind the sign-in limits. */
async function signedOut(event: H3Event, userId: number) {
  const { accounts, auth } = await core();
  auth.endAllSessions(accounts, userId);
  clearSessionCookie(event);
  await record(event, "sign-out.everywhere", `user:${userId}`, { reason: "too many wrong passwords" });
  return fail(401, "Too many wrong passwords. You have been signed out; the password can be changed again in 15 minutes.");
}
