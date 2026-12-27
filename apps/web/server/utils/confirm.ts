import type { H3Event } from "h3";
import config from "../../../../a11yblick.config.ts";
import { core } from "./core";
import { clearSessionCookie, fail, record, sessionOf } from "./http";

const MAX_WRONG: number = config.accounts.passwordChange.maxWrong;
const WINDOW_MS = config.accounts.passwordChange.windowMinutes * 60_000;
/**
 * Wrong tries, by account; one web process serves an instance. Passwords and
 * codes are counted apart: a right password must not clear the count of wrong
 * codes, or whoever knows the password could guess codes without limit by
 * giving the password alone in between.
 */
const wrongPasswords = new Map<number, number[]>();
const wrongCodes = new Map<number, number[]>();

/** Count a try before it is looked at, so that tries sent at once cannot slip past the limit. Null: there were too many already. */
function counted(tries: Map<number, number[]>, userId: number): number | null {
  const now = Date.now();
  const recent = (tries.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= MAX_WRONG) return null;
  tries.set(userId, [...recent, now]);
  return recent.length + 1;
}

/**
 * Before a change to the account itself, the person proves who they are again:
 * the password, and with `code` a code from their app as well. A stolen
 * session must not be a way to guess either. Only a right one clears its own
 * count, and otherwise it runs out with time.
 */
export async function confirmPerson(event: H3Event, given: { password: string; code?: string }): Promise<void> {
  const session = sessionOf(event);
  const { accounts, auth } = await core();
  const userId = session.user.id;
  const tries = counted(wrongPasswords, userId);
  if (tries === null) return signedOut(event, userId);
  const right = await auth.checkPassword(accounts, userId, given.password);
  // The check takes a moment: the session may have ended meanwhile.
  if (!auth.sessionAlive(accounts, session)) return fail(401, "Sign in again.");
  if (!right) {
    await record(event, "account.password-check-failed", `user:${userId}`, { tries });
    if (tries >= MAX_WRONG) return signedOut(event, userId);
    return fail(400, "The current password is not right.");
  }
  wrongPasswords.delete(userId);
  // A code is looked at, and so used up, only after a right password.
  if (given.code !== undefined) {
    const code = given.code;
    await confirmCode(event, () => auth.useCode(accounts, userId, code), "That code is not right, or was used already. Wait for the next one in your app, and type that.");
  }
}

/** Look at a code, within the limit on wrong ones. What `look` answers, unless it is null: then it was wrong. */
export async function confirmCode<T>(event: H3Event, look: () => T | null, refusal: string): Promise<T> {
  const userId = sessionOf(event).user.id;
  const tries = counted(wrongCodes, userId);
  if (tries === null) return signedOut(event, userId);
  const found = look();
  if (found === null) {
    await record(event, "account.code-check-failed", `user:${userId}`, { tries });
    if (tries >= MAX_WRONG) return signedOut(event, userId);
    return fail(400, refusal);
  }
  wrongCodes.delete(userId);
  return found;
}

/** Too many wrong tries: every session of the account ends. Signing in again is behind the sign-in limits. */
async function signedOut(event: H3Event, userId: number): Promise<never> {
  const { accounts, auth } = await core();
  auth.endAllSessions(accounts, userId);
  clearSessionCookie(event);
  await record(event, "sign-out.everywhere", `user:${userId}`, { reason: "too many wrong passwords or codes" });
  return fail(401, `Too many wrong tries. You have been signed out. Sign in again, and try this again in ${config.accounts.passwordChange.windowMinutes} minutes.`);
}
