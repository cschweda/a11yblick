import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import config from "../../../a11yblick.config.ts";
import { transaction } from "./open.ts";
import type { Db } from "./open.ts";

// Two-step sign-in (design §10.2): a code from an authenticator app, asked
// for after the password. It is the open standard every such app follows
// (TOTP, RFC 6238), worked out here from the clock and a secret the app was
// given once, so nothing is sent to anybody and nothing is paid for.

// What Google Authenticator and the others assume, whatever a QR code says: not settings.
const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const { stepsEitherSide, setupMinutes, backupCodes: BACKUP_CODES } = config.accounts.twoStep;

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

/** Begin setting it up, or begin again. It counts only once `confirmTwoStep` has seen a code. */
export function beginTwoStep(db: Db, userId: number, now: Date = new Date()): { secret: string } {
  const secret = base32(randomBytes(20));
  const made = db.prepare("insert into two_step (user_id, secret, created_at) values (?, ?, ?) on conflict(user_id) do update set secret = excluded.secret, created_at = excluded.created_at, last_step = 0 where confirmed_at is null").run(userId, secret, now.toISOString());
  if (!made.changes) throw new Error("Two-step sign-in is already on.");
  return { secret };
}

/** The first code from the app turns it on. Returns the backup codes, to be shown once; null when the code is not right, or the set-up was begun too long ago. */
export function confirmTwoStep(db: Db, userId: number, code: string, now: Date = new Date()): string[] | null {
  return transaction(db, () => {
    const row = db.prepare("select secret, last_step from two_step where user_id = ? and confirmed_at is null and created_at > ?").get(userId, new Date(now.getTime() - setupMinutes * 60_000).toISOString()) as { secret: string; last_step: number } | undefined;
    const step = row ? stepMatching(row, code.replace(/\s+/g, ""), now) : null;
    if (step === null) return null;
    db.prepare("update two_step set confirmed_at = ?, last_step = ? where user_id = ?").run(now.toISOString(), step, userId);
    return newBackupCodes(db, userId);
  });
}

/** A new set of backup codes; the old ones stop working. Only their hashes are kept. */
export function newBackupCodes(db: Db, userId: number): string[] {
  // 80 bits each: past guessing, even for someone who holds the hashes.
  const codes = Array.from({ length: BACKUP_CODES }, () => base32(randomBytes(10)).toLowerCase());
  transaction(db, () => {
    db.prepare("delete from backup_codes where user_id = ?").run(userId);
    for (const code of codes) db.prepare("insert into backup_codes (user_id, code_hash) values (?, ?)").run(userId, sha256(code));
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

/** Turn it off, and forget the secret and the backup codes. False when it was not on. */
export function endTwoStep(db: Db, userId: number): boolean {
  return transaction(db, () => {
    const { on } = twoStepState(db, userId);
    db.prepare("delete from backup_codes where user_id = ?").run(userId);
    db.prepare("delete from two_step where user_id = ?").run(userId);
    return on;
  });
}

/** Who must use two-step sign-in. */
export const TWO_STEP_REQUIRED = ["admins", "everyone", "nobody"] as const;
export type TwoStepRequired = (typeof TWO_STEP_REQUIRED)[number];
const REQUIRED_KEY = "two-step-required";

/** Superadmins and admins, unless a superadmin decided otherwise. What cannot be read is no decision. */
export function twoStepRequired(db: Db): TwoStepRequired {
  const kept = (db.prepare("select value from settings where key = ?").get(REQUIRED_KEY) as { value: string } | undefined)?.value;
  return TWO_STEP_REQUIRED.find((who) => who === kept) ?? "admins";
}

/** Decide who must use it. False when it was so already. */
export function setTwoStepRequired(db: Db, who: TwoStepRequired): boolean {
  if (!TWO_STEP_REQUIRED.includes(who)) throw new Error("Say who must use two-step sign-in: admins, everyone or nobody.");
  if (twoStepRequired(db) === who) return false;
  db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(REQUIRED_KEY, who);
  return true;
}

/**
 * Must this person set it up before anything else? Judged on every request,
 * by the role they have at that moment. They can sign in, or they could never
 * set it up; until they have, only their own account page opens.
 */
export function mustSetUpTwoStep(db: Db, user: { role: string; two_step: 0 | 1 }): boolean {
  if (user.two_step === 1) return false;
  const who = twoStepRequired(db);
  return who === "everyone" || (who === "admins" && (user.role === "superadmin" || user.role === "admin"));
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
}

export function signInState(db: Db): SignInState[] {
  const steps = db.prepare("select 1 from sqlite_master where name = 'two_step'").get() !== undefined;
  const people = db.prepare(steps ? "select u.id, u.email, u.password_hash, t.secret from users u left join two_step t on t.user_id = u.id and t.confirmed_at is not null" : "select id, email, password_hash, null as secret from users").all() as unknown as Omit<SignInState, "codes">[];
  const left = steps ? db.prepare("select code_hash from backup_codes where user_id = ? and used_at is null") : null;
  return people.map((p) => ({ ...p, codes: ((left?.all(p.id) ?? []) as { code_hash: string }[]).map((c) => c.code_hash) }));
}

/**
 * After a restore: a backup code works only if it still worked just before,
 * so none that was used, replaced or withdrawn since comes back; and no code
 * of the app from before this moment is taken. `before` is null when the
 * accounts that were replaced could not be read: then no backup code works.
 * Returns whose password, and whose app or phone, is the older one again.
 */
export function carrySignInState(before: SignInState[] | null, db: Db, now: Date = new Date()): { passwords: string[]; phones: string[] } {
  const was = new Map(before?.map((p) => [p.id, p]));
  const out = { passwords: [] as string[], phones: [] as string[] };
  const restored = signInState(db);
  transaction(db, () => {
    for (const is of restored) {
      const then = was.get(is.id)?.email === is.email ? was.get(is.id) : undefined;
      if (then && then.password_hash !== is.password_hash) out.passwords.push(is.email);
      if (then && is.secret !== null && then.secret !== is.secret) out.phones.push(is.email);
      for (const code of is.codes) if (!then?.codes.includes(code)) db.prepare("update backup_codes set used_at = ? where user_id = ? and code_hash = ?").run(now.toISOString(), is.id, code);
      if (is.secret !== null) db.prepare("update two_step set last_step = max(last_step, ?) where user_id = ?").run(stepOf(now) + stepsEitherSide, is.id);
    }
  });
  return out;
}
