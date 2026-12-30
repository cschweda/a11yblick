import type { H3Event } from "h3";
import config from "../../../../a11yblick.config.ts";
import { core } from "./core";
import { clearSessionCookie, clientIp, fail, record, sessionOf, text } from "./http";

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
export async function confirmPerson(event: H3Event, given: { password: string; code?: string | undefined }): Promise<void> {
  // Nothing was typed there: that is no try, and is not counted as one.
  if (given.code !== undefined && !given.code.trim()) return fail(400, "Type a code from your authenticator app, or a backup code, as well.");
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
    const ip = clientIp(event);
    const look = () => {
      const used = auth.useCode(accounts, userId, code);
      // The right password and no right code, in a session that may have been copied: as at the sign-in page.
      if (!used && !auth.usedFrom(accounts, userId, auth.networkOf(ip), new Date())) auth.tellOwner(accounts, userId, "password-typed", ip);
      return used;
    };
    await confirmCode(event, look, "That code is not right, or was used already. Wait for the next one in your app, and type that.");
  }
}

/** The code that was sent, for everybody who has set up two-step sign-in: then the password alone does not do. */
export async function codeIfOn(event: H3Event, given: unknown): Promise<string | undefined> {
  const { accounts, auth } = await core();
  return auth.twoStepState(accounts, sessionOf(event).user.id).on ? text(given, 100) : undefined;
}

// Sessions whose person has just said again who they are, and until when. By the session's own secret, never by its number, which can be used again.
const sure = new Map<string, number>();

export function rememberConfirmed(event: H3Event): void {
  const now = Date.now();
  for (const [key, until] of sure) if (until <= now) sure.delete(key);
  sure.set(sessionOf(event).csrf, now + config.accounts.confirmedMinutes * 60_000);
}

/**
 * For what gives somebody access, or changes how another person signs in: the
 * session alone is not enough, because it may have been stolen, and what is
 * done here would outlast it. The screen asks for the password when it is
 * told to, and sends the same again.
 */
export function needsConfirmed(event: H3Event): void {
  if ((sure.get(sessionOf(event).csrf) ?? 0) > Date.now()) return;
  fail(403, "Type your password again first.", { confirm: true });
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
