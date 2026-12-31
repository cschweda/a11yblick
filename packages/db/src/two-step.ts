import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import config from "../../../a11yblick.config.ts";
import { networkOf, usedFrom } from "./auth.ts";
import { transaction } from "./open.ts";
import type { Db } from "./open.ts";
import { tellOwner } from "./owner-mail.ts";

// Two-step sign-in (design §10.2): a code from an authenticator app, asked
// for after the password. It is the open standard every such app follows
// (TOTP, RFC 6238), worked out here from the clock and a secret the app was
// given once, so nothing is sent to anybody and nothing is paid for.

// What Google Authenticator and the others assume, whatever a QR code says: not settings.
const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const { stepsEitherSide, setupMinutes, setupHours, wrongCodesMost, wrongCodesDays, backupCodes: BACKUP_CODES } = config.accounts.twoStep;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function base32(bytes: Buffer): string {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((five) => BASE32[Number.parseInt(five.padEnd(5, "0"), 2)]).join("");
}

function fromBase32(text: string): Buffer {
  const bits = [...text].map((c) => BASE32.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((eight) => Number.parseInt(eight, 2)));
}

const stepOf = (now: Date) => Math.floor(now.getTime() / 1000 / STEP_SECONDS);

function codeOfStep(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const at = mac[mac.length - 1]! & 0xf;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 10 ** DIGITS).padStart(DIGITS, "0");
}

/** The code an app with this secret shows at a moment. */
export const codeAt = (secret: string, now: Date): string => codeOfStep(secret, stepOf(now));

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The step whose code this is, if it is a step near now and later than the last one used. */
function stepMatching(row: { secret: string; last_step: number }, code: string, now: Date): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  for (let step = stepOf(now) - stepsEitherSide; step <= stepOf(now) + stepsEitherSide; step++) if (step > row.last_step && same(codeOfStep(row.secret, step), code)) return step;
  return null;
}

/** What the app is told, in a QR code or typed in by hand. */
export function twoStepAddress(secret: string, email: string, instance: string): string {
  return `otpauth://totp/${encodeURIComponent(instance)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(instance)}`;
}

const setupEnds = (now: Date) => new Date(now.getTime() - setupMinutes * 60_000).toISOString();

/**
 * Begin setting it up, or begin again. It counts only once `confirmTwoStep`
 * has seen a code. For somebody who has it already this is a new phone, set
 * up beside the old one, whose codes work until then: the caller has asked
 * for one of them (`anotherPhone`).
 */
export function beginTwoStep(db: Db, userId: number, now: Date = new Date(), options: { anotherPhone?: boolean } = {}): { secret: string } {
  const secret = base32(randomBytes(20));
  const made = options.anotherPhone
    ? db.prepare("update two_step set next_secret = ?, next_created_at = ? where user_id = ? and confirmed_at is not null").run(secret, now.toISOString(), userId)
    : db.prepare("insert into two_step (user_id, secret, created_at) values (?, ?, ?) on conflict(user_id) do update set secret = excluded.secret, created_at = excluded.created_at, last_step = 0 where confirmed_at is null").run(userId, secret, now.toISOString());
  if (!made.changes) throw new Error(options.anotherPhone ? "Two-step sign-in is not on." : "Two-step sign-in is already on.");
  return { secret };
}

/**
 * The first code from the app turns it on, or takes the place of the old
 * phone. Returns the backup codes, to be shown once; null when the code is
 * not right, or the set-up was begun too long ago.
 */
export function confirmTwoStep(db: Db, userId: number, code: string, now: Date = new Date(), /** where it is done from: the owner is told */ ip?: string): string[] | null {
  return transaction(db, () => {
    const typed = code.replace(/\s+/g, "");
    const first = db.prepare("select secret, last_step from two_step where user_id = ? and confirmed_at is null and created_at > ?").get(userId, setupEnds(now)) as { secret: string; last_step: number } | undefined;
    const next = db.prepare("select next_secret as secret, 0 as last_step from two_step where user_id = ? and confirmed_at is not null and next_secret is not null and next_created_at > ?").get(userId, setupEnds(now)) as { secret: string; last_step: number } | undefined;
    const row = first ?? next;
    const step = row ? stepMatching(row, typed, now) : null;
    if (!row || step === null) return null;
    db.prepare("update two_step set secret = ?, confirmed_at = ?, last_step = ?, next_secret = null, next_created_at = null where user_id = ?").run(row.secret, now.toISOString(), step, userId);
    // The very first phone, where the account was made or signed in to, is no news to its owner. Any other is.
    const second = !first || db.prepare("select 1 from audit_log where user_id = ? and action = 'two-step.on' limit 1").get(userId) !== undefined;
    if (ip !== undefined && (second || !usedFrom(db, userId, networkOf(ip), now))) tellOwner(db, userId, "phone", ip, now);
    return newBackupCodes(db, userId);
  });
}

/** A new set of backup codes; the old ones stop working. Only their hashes are kept. */
export function newBackupCodes(db: Db, userId: number, /** where it is asked from: the owner is told */ ip?: string): string[] {
  // 80 bits each: past guessing, even for someone who holds the hashes.
  const codes = Array.from({ length: BACKUP_CODES }, () => base32(randomBytes(10)).toLowerCase());
  transaction(db, () => {
    db.prepare("delete from backup_codes where user_id = ?").run(userId);
    for (const code of codes) db.prepare("insert into backup_codes (user_id, code_hash) values (?, ?)").run(userId, sha256(code));
    if (ip !== undefined) tellOwner(db, userId, "codes", ip);
  });
  return codes.map((code) => code.match(/.{4}/g)!.join("-"));
}

/**
 * Is this a code this person may use now? Using it uses it up: no code works
 * twice. Says which kind it was; null when it is no good.
 */
export function useCode(db: Db, userId: number, typed: string, now: Date = new Date()): "app" | "backup" | null {
  const code = typed.replace(/[\s-]+/g, "").toLowerCase();
  return transaction(db, () => {
    const row = db.prepare("select secret, last_step from two_step where user_id = ? and confirmed_at is not null").get(userId) as { secret: string; last_step: number } | undefined;
    if (!row) return null;
    const step = stepMatching(row, code, now);
    if (step !== null) {
      db.prepare("update two_step set last_step = ? where user_id = ?").run(step, userId);
      return "app";
    }
    return db.prepare("update backup_codes set used_at = ? where user_id = ? and code_hash = ? and used_at is null").run(now.toISOString(), userId, sha256(code)).changes ? "backup" : null;
  });
}

export function twoStepState(db: Db, userId: number): { on: boolean; since: string | null; codesLeft: number } {
  const since = (db.prepare("select confirmed_at from two_step where user_id = ?").get(userId) as { confirmed_at: string | null } | undefined)?.confirmed_at ?? null;
  const codesLeft = since ? (db.prepare("select count(*) as n from backup_codes where user_id = ? and used_at is null").get(userId) as { n: number }).n : 0;
  return { on: since !== null, since, codesLeft };
}

/** An account without it may be signed in to with its password alone from now on for `setupHours`, to set it up. */
export function openSetup(db: Db, userId: number, now: Date = new Date()): void {
  db.prepare("update users set two_step_by = ? where id = ?").run(new Date(now.getTime() + setupHours * 3_600_000).toISOString(), userId);
}

/** The time to set it up is over, and it is not on: the password alone opens nothing any more, not even the page to set it up. */
export const setupOver = (user: { two_step: 0 | 1; two_step_by: string | null }, now: Date = new Date()): boolean => user.two_step !== 1 && (user.two_step_by ?? "") <= now.toISOString();

/**
 * Take it off somebody who has lost the phone and the backup codes, and
 * forget the secret and the codes. False when it was not on. It has to be
 * set up again, in the time a new account has for it.
 */
export function endTwoStep(db: Db, userId: number, now: Date = new Date()): boolean {
  return transaction(db, () => {
    const { on } = twoStepState(db, userId);
    db.prepare("delete from backup_codes where user_id = ?").run(userId);
    db.prepare("delete from two_step where user_id = ?").run(userId);
    if (on) openSetup(db, userId, now);
    return on;
  });
}

/**
 * Must this person set it up before anything else? Everyone must, whatever
 * their role, and no setting changes that. They can sign in, or they could
 * never set it up; until they have, only their own account page opens.
 */
export const mustSetUpTwoStep = (user: { two_step: 0 | 1 }): boolean => user.two_step !== 1;

/**
 * Note a wrong code that came after the right password. True when there have
 * been too many: somebody who knows the password is guessing. The lock after
 * a few wrong tries only slows that down.
 */
export function wrongCode(db: Db, userId: number, now: Date = new Date()): boolean {
  db.prepare("delete from wrong_codes where at < ?").run(new Date(now.getTime() - wrongCodesDays * 86_400_000).toISOString());
  db.prepare("insert into wrong_codes (user_id, at) values (?, ?)").run(userId, now.toISOString());
  return (db.prepare("select count(*) as n from wrong_codes where user_id = ?").get(userId) as { n: number }).n >= wrongCodesMost;
}

/** A new password: what was guessed with the old one no longer counts. */
export function forgetWrongCodes(db: Db, userId: number): void {
  db.prepare("delete from wrong_codes where user_id = ?").run(userId);
}

/** What a restore must not take back (packages/cli/src/ops.ts): how each person signs in, as it was just before. */
export interface SignInState {
  id: number;
  email: string;
  password_hash: string;
  /** null when two-step sign-in is not on */
  secret: string | null;
  /** the backup codes that would still work, as hashes */
  codes: string[];
  /** the password was ended because of guessed codes, and when */
  ended: string | null;
  /** when wrong codes were typed after the right password */
  wrong: string[];
}

export function signInState(db: Db): SignInState[] {
  const steps = db.prepare("select 1 from sqlite_master where name = 'two_step'").get() !== undefined;
  const people = db.prepare(steps ? "select u.id, u.email, u.password_hash, t.secret from users u left join two_step t on t.user_id = u.id and t.confirmed_at is not null" : "select id, email, password_hash, null as secret from users").all() as unknown as Omit<SignInState, "codes" | "ended" | "wrong">[];
  // Neither is there in the accounts of an older version.
  const ends = db.prepare("select 1 from pragma_table_info('users') where name = 'password_ended_at'").get() ? db.prepare("select password_ended_at as at from users where id = ?") : null;
  const wrong = db.prepare("select 1 from sqlite_master where name = 'wrong_codes'").get() ? db.prepare("select at from wrong_codes where user_id = ? order by at") : null;
  const left = steps ? db.prepare("select code_hash from backup_codes where user_id = ? and used_at is null") : null;
  return people.map((p) => ({ ...p, codes: ((left?.all(p.id) ?? []) as { code_hash: string }[]).map((c) => c.code_hash), ended: (ends?.get(p.id) as { at: string | null } | undefined)?.at ?? null, wrong: ((wrong?.all(p.id) ?? []) as { at: string }[]).map((w) => w.at) }));
}

/**
 * After a restore: a backup code works only if it still worked just before,
 * so none that was used, replaced or withdrawn since comes back; and no code
 * of the app from before this moment is taken. `before` is null when the
 * accounts that were replaced could not be read: then no backup code works.
 * A phone connected since is connected still, a password ended because of
 * guessed codes stays ended, and the guesses are counted on. Returns whose
 * password, and whose app or phone, is the older one again, and whose password
 * was ended.
 */
export function carrySignInState(before: SignInState[] | null, db: Db, now: Date = new Date()): { passwords: string[]; phones: string[]; ended: string[] } {
  const was = new Map(before?.map((p) => [p.id, p]));
  const out = { passwords: [] as string[], phones: [] as string[], ended: [] as string[] };
  const has = (what: string) => db.prepare("select 1 from sqlite_master where name = ?").get(what) !== undefined;
  const [steps, wrong] = [has("two_step"), has("wrong_codes")];
  const ends = db.prepare("select 1 from pragma_table_info('users') where name = 'password_ended_at'").get() !== undefined;
  const restored = signInState(db);
  transaction(db, () => {
    for (const is of restored) {
      const then = was.get(is.id)?.email === is.email ? was.get(is.id) : undefined;
      if (then?.ended && !is.ended) {
        // The password that somebody else knew does not come back: the one nobody knows is put in its place again.
        db.prepare(`update users set password_hash = ?${ends ? ", password_ended_at = ?" : ""} where id = ?`).run(then.password_hash, ...(ends ? [then.ended] : []), is.id);
        out.ended.push(is.email);
      } else if (then && then.password_hash !== is.password_hash) out.passwords.push(is.email);
      if (then && wrong) for (const at of then.wrong) if (!is.wrong.includes(at)) db.prepare("insert into wrong_codes (user_id, at) values (?, ?)").run(is.id, at);
      if (then && then.secret !== null && then.secret !== is.secret && steps) {
        db.prepare("insert into two_step (user_id, secret, created_at, confirmed_at) values (?, ?, ?, ?) on conflict (user_id) do update set secret = excluded.secret, created_at = excluded.created_at, confirmed_at = excluded.confirmed_at").run(is.id, then.secret, now.toISOString(), now.toISOString());
        for (const code of then.codes) if (!is.codes.includes(code)) db.prepare("insert into backup_codes (user_id, code_hash) values (?, ?)").run(is.id, code);
        is.secret = then.secret;
      } else if (then && is.secret !== null && then.secret === null) out.phones.push(is.email);
      for (const code of is.codes) if (!then?.codes.includes(code)) db.prepare("update backup_codes set used_at = ? where user_id = ? and code_hash = ?").run(now.toISOString(), is.id, code);
      if (is.secret !== null) db.prepare("update two_step set last_step = max(last_step, ?) where user_id = ?").run(stepOf(now) + stepsEitherSide, is.id);
    }
  });
  return out;
}
