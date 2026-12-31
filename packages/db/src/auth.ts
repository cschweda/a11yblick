import config from "../../../a11yblick.config.ts";
import { signedInAfterAll, tellOwner } from "./owner-mail.ts";
import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { loadMigrations, openDb, transaction } from "./open.ts";
import type { Db } from "./open.ts";
import { forgetWrongCodes, openSetup, setupOver, useCode, wrongCode } from "./two-step.ts";
import { leaveRebuilds } from "./rebuilds.ts";
import { ownPicturesAt } from "./own-picture.ts";
import { dropSitePassword, keepSitePassword, removeSitePassword, sitePassword, sitesWithPassword } from "./site-password.ts";
import type { SitePassword } from "./site-password.ts";
export type { SignInState } from "./two-step.ts";

// Accounts and access (design §10.2, §10.3). Everything here works on the
// accounts database, which only the web container can open.

export const AUTH_MIGRATIONS_DIR = fileURLToPath(new URL("../migrations-auth/", import.meta.url));

export function openAuthDb(path: string): Db {
  return openDb(path, { migrations: loadMigrations(AUTH_MIGRATIONS_DIR) });
}

/**
 * superadmin: everything. admin: every site and its settings, scans, reports
 * and the admin screens, and editors and auditors as people; not other admins,
 * the public summary, passwords, sign-in locks or deleting a site. editor: the sites they are given, to scan and set up.
 * viewer ("Auditor" on screen): every site, to read, print and download, and nothing to change or start.
 */
export type Role = "superadmin" | "admin" | "editor" | "viewer";
export const ROLES: readonly Role[] = ["superadmin", "admin", "editor", "viewer"];
/** Sees every site and may change any of them. */
export const isAdmin = (role: Role): boolean => role === "admin" || role === "superadmin";
// Stored as the role column's three values and a flag (migration 0004).
const ROLE_SQL = "case when role = 'admin' and superadmin = 1 then 'superadmin' else role end as role";
const stored = (role: Role): [string, number] => [role === "superadmin" ? "admin" : role, role === "superadmin" ? 1 : 0];

export interface User {
  id: number;
  email: string;
  name: string;
  /** what they are called at work, for the screen only; null: none given */
  title: string | null;
  role: Role;
  theme: "dark" | "light" | "system";
  /** the time zone this person reads times in; null: the instance's own */
  time_zone: string | null;
  created_at: string;
  disabled_at: string | null;
  /** when the access of an editor or an auditor ends; null: no end */
  access_until: string | null;
  locked_until: string | null;
  /** 1: a code from an authenticator app is asked for after the password; 0: it has to be set up before anything else opens */
  two_step: 0 | 1;
  /** until when the password alone signs in, to set it up; of no meaning once it is on */
  two_step_by: string | null;
}

const USER_COLUMNS = `id, email, name, title, ${ROLE_SQL}, theme, time_zone, created_at, disabled_at, access_until, two_step_by, (select locked_until from login_state where login_state.email = users.email) as locked_until, exists (select 1 from two_step where user_id = users.id and confirmed_at is not null) as two_step`;
const iso = (date: Date = new Date()) => date.toISOString();
/** Has this account's time run out? Asked at every request, so nothing has to run at that moment. */
export const accessEnded = (user: { access_until: string | null }, now: Date = new Date()): boolean => user.access_until !== null && user.access_until <= iso(now);
/** Disabled, or past the end of its access: nobody gets in with it, and nothing its owner made works any longer. */
const shut = (user: { disabled_at: string | null; access_until: string | null }, now: Date): boolean => user.disabled_at !== null || accessEnded(user, now);

/** Has this person, known by email address, lost what an admin may do since they asked for something? */
export function noLongerAdmin(db: Db, email: string, now: Date = new Date()): boolean {
  const user = db.prepare(`select ${ROLE_SQL}, disabled_at, access_until from users where email = ?`).get(email) as { role: string; disabled_at: string | null; access_until: string | null } | undefined;
  return user !== undefined && (shut(user, now) || (user.role !== "admin" && user.role !== "superadmin"));
}
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

// ------------------------------------------------------------------ passwords

// Argon2id with OWASP's first recommended setting: 19 MiB, 2 passes, 1 lane.
const ARGON = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
const argon2id = promisify(argon2) as (algorithm: "argon2id", parameters: { message: Buffer; nonce: Buffer; memory: number; passes: number; parallelism: number; tagLength: number }) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await argon2id("argon2id", { message: Buffer.from(password.normalize("NFKC"), "utf8"), nonce: salt, ...ARGON });
  return `$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(stored);
  if (!match) return false;
  const expected = Buffer.from(match[5]!, "base64url");
  const memory = Number(match[1]);
  const passes = Number(match[2]);
  const parallelism = Number(match[3]);
  // Parameters come from our own database, but are still held to sane
  // bounds: a hash is never an instruction to use a gigabyte.
  if (memory < 8 || memory > 262_144 || passes < 1 || passes > 10 || parallelism < 1 || parallelism > 8 || expected.length < 16) return false;
  const hash = await argon2id("argon2id", { message: Buffer.from(password.normalize("NFKC"), "utf8"), nonce: Buffer.from(match[4]!, "base64url"), memory, passes, parallelism, tagLength: expected.length });
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}

/** Does this hash use the current settings? If not it is replaced at the next sign-in. */
export const hashIsCurrent = (stored: string) => stored.startsWith(`$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$`);

export const PASSWORD_MIN: number = config.accounts.password.minLength;
export const PASSWORD_MAX: number = config.accounts.password.maxLength;
let common: Set<string> | null = null;
function commonPasswords(): Set<string> {
  // The passwords of 12 characters or more among the 100,000 most often
  // found in breaches (see THIRD_PARTY_NOTICES.md).
  common ??= new Set(readFileSync(fileURLToPath(new URL("../wordlists/common-passwords.txt", import.meta.url)), "utf8").split("\n").filter(Boolean));
  return common;
}

/** Why this password is not accepted; empty when it is. Said in plain words, to be shown. */
export function passwordProblems(password: string, about: { email?: string; name?: string } = {}): string[] {
  const problems: string[] = [];
  const chars = [...password];
  if (chars.length < PASSWORD_MIN) problems.push(`Use at least ${PASSWORD_MIN} characters.`);
  if (chars.length > PASSWORD_MAX) problems.push(`Use at most ${PASSWORD_MAX} characters.`);
  if (problems.length) return problems;
  const lower = password.toLowerCase();
  if (commonPasswords().has(lower)) problems.push("This password is on a list of passwords found in breaches. Choose another.");
  if (new Set(chars).size < 5) problems.push("Use more than a few different characters.");
  // A short pattern repeated ("abcabcabcabc") or one run ("123456789012", "qwertyuiopas").
  if (/^(.{1,4})\1+$/.test(password)) problems.push("This is one short pattern repeated. Choose another.");
  const steps = chars.slice(1).map((c, i) => c.codePointAt(0)! - chars[i]!.codePointAt(0)!);
  if (steps.every((s) => s === steps[0]) && Math.abs(steps[0] ?? 0) <= 1) problems.push("This is a simple run of characters. Choose another.");
  for (const part of [about.email?.split("@")[0], about.email, ...(about.name?.split(/\s+/) ?? []), "a11yblick"]) {
    if (part && part.length >= 4 && lower.includes(part.toLowerCase())) {
      problems.push("Do not build the password from your name, your email address or this product's name.");
      break;
    }
  }
  return problems;
}

// ---------------------------------------------------------------------- audit

export interface AuditEntry {
  userId?: number | null;
  actor: string;
  action: string;
  target?: string | null;
  detail?: Record<string, unknown>;
  ip?: string | null;
}

export function audit(db: Db, entry: AuditEntry): void {
  db.prepare("insert into audit_log (at, user_id, actor, action, target, detail, ip) values (?, ?, ?, ?, ?, ?, ?)").run(iso(), entry.userId ?? null, entry.actor, entry.action, entry.target ?? null, JSON.stringify(entry.detail ?? {}), entry.ip ?? null);
}

export interface AuditRow {
  id: number;
  at: string;
  user_id: number | null;
  actor: string;
  action: string;
  target: string | null;
  detail: string;
  ip: string | null;
}

export function auditLog(db: Db, options: { limit?: number; before?: number; action?: string } = {}): AuditRow[] {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (options.before) (where.push("id < ?"), args.push(options.before));
  if (options.action) (where.push("action like ?"), args.push(`${options.action}%`));
  return db.prepare(`select * from audit_log ${where.length ? `where ${where.join(" and ")}` : ""} order by id desc limit ?`).all(...args, Math.min(options.limit ?? 100, 500)) as unknown as AuditRow[];
}

/** How many entries there are, and how many are newer than the ones a list shows from `before` on. */
export function auditCount(db: Db, options: { before?: number; action?: string } = {}): { total: number; start: number } {
  const action = options.action ? `${options.action}%` : "%";
  return db.prepare("select count(*) as total, coalesce(sum(id >= ?), 0) as start from audit_log where action like ?").get(options.before ?? Number.MAX_SAFE_INTEGER, action) as { total: number; start: number };
}

// ---------------------------------------------------------------------- users

function normalEmail(email: string): string {
  const value = email.trim().toLowerCase();
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error("That is not an email address.");
  return value;
}

interface NewUser {
  email: string;
  name: string;
  role: Role;
  password: string;
  siteIds?: number[];
}

/** Check what can be checked and do the slow hashing, before anything is written. */
async function prepareUser(input: NewUser): Promise<{ email: string; name: string; role: Role; hash: string }> {
  const email = normalEmail(input.email);
  const name = input.name.trim();
  if (!name) throw new Error("A name is needed.");
  if (!ROLES.includes(input.role)) throw new Error("That is not a role.");
  const problems = passwordProblems(input.password, { email, name });
  if (problems.length) throw new Error(problems.join(" "));
  return { email, name, role: input.role, hash: await hashPassword(input.password) };
}

/** Write the account. No pause: callers put it in one transaction with whatever gave the right to make it. */
function insertUser(db: Db, user: { email: string; name: string; role: Role; hash: string; title?: string | null }, siteIds: number[], accessUntil: string | null = null, now: Date = new Date()): User {
  if (db.prepare("select 1 from users where email = ?").get(user.email)) throw new Error("There is already an account with that email address.");
  const at = iso();
  const id = Number(db.prepare("insert into users (email, name, role, superadmin, password_hash, password_changed_at, created_at, access_until, title) values (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(user.email, user.name, ...stored(user.role), user.hash, at, at, accessUntil, user.title ?? null).lastInsertRowid);
  for (const siteId of siteIds) db.prepare("insert or ignore into site_access (user_id, site_id) values (?, ?)").run(id, siteId);
  openSetup(db, id, now);
  return getUser(db, id)!;
}

export async function createUser(db: Db, input: NewUser): Promise<User> {
  const user = await prepareUser(input);
  return transaction(db, () => insertUser(db, user, input.siteIds ?? []));
}

export function getUser(db: Db, id: number): User | null {
  return (db.prepare(`select ${USER_COLUMNS} from users where id = ?`).get(id) as User | undefined) ?? null;
}

export function listUsers(db: Db): (User & { siteIds: number[]; sessions: number; last_sign_in: string | null })[] {
  const users = db.prepare(`select ${USER_COLUMNS} from users order by name collate nocase`).all() as unknown as User[];
  return users.map((user) => ({
    ...user,
    siteIds: (db.prepare("select site_id from site_access where user_id = ? order by site_id").all(user.id) as { site_id: number }[]).map((r) => r.site_id),
    sessions: (db.prepare("select count(*) as n from sessions where user_id = ? and expires_at > ?").get(user.id, iso()) as { n: number }).n,
    // Accepting an invitation signs the person in as well.
    last_sign_in: (db.prepare("select max(at) as at from audit_log where user_id = ? and action in ('sign-in', 'invitation.accepted')").get(user.id) as { at: string | null }).at,
  }));
}

export function userCount(db: Db): number {
  return (db.prepare("select count(*) as n from users").get() as { n: number }).n;
}

/** Is this the user's password? For confirming who is asking before a change to the account itself. */
export async function checkPassword(db: Db, userId: number, password: string): Promise<boolean> {
  const row = db.prepare("select password_hash from users where id = ? and disabled_at is null and (access_until is null or access_until > ?)").get(userId, iso()) as { password_hash: string } | undefined;
  return row ? verifyPassword(password, row.password_hash) : false;
}

export function notices(db: Db, limit = 20): { id: number; at: string; kind: string; message: string; seen_at: string | null }[] {
  return db.prepare("select * from notices order by id desc limit ?").all(limit) as unknown as { id: number; at: string; kind: string; message: string; seen_at: string | null }[];
}

/** An admin lifts a sign-in lock. True when there was one. */
export function unlock(db: Db, userId: number): boolean {
  const user = db.prepare("select email from users where id = ?").get(userId) as { email: string } | undefined;
  if (!user) return false;
  return Number(db.prepare("delete from login_state where email = ?").run(user.email).changes) > 0;
}

// ------------------------------------------------------- the public summary

/**
 * Whether there is a public summary, whose name it gives, and which sites are
 * on it (design §10.5). Kept here and not with the scan data: the worker runs
 * untrusted pages and writes that database, and it cannot open this one.
 */
export interface PublicSettings {
  enabled: boolean;
  /** the organization whose sites these are; the page's heading */
  owner: string;
  /** who to ask for more; shown on the page */
  contactName: string;
  contactEmail: string;
  /** every site, the ones added later too; when false, only `siteIds` */
  allSites: boolean;
  siteIds: number[];
  /** sites whose files the summary only counts: any other site's are named there, with links */
  filesUnnamed: number[];
  /** real pages the Proof page shows with their scores (design §10.5): chosen one by one */
  proofPages: ProofChoice[];
}
/** By address: an id can be given to another page once this one is deleted. */
export interface ProofChoice { siteId: number; url: string }
const PROOF_PAGES_MOST = 12;

const PUBLIC_KEY = "public-summary";

export function publicSettings(db: Db): PublicSettings {
  const row = db.prepare("select value from settings where key = ?").get(PUBLIC_KEY) as { value: string } | undefined;
  let saved: Partial<PublicSettings> = {};
  try {
    saved = row ? (JSON.parse(row.value) as Partial<PublicSettings>) : {};
  } catch {
    saved = {};
  }
  // What a site keeps behind a password is not made public here: no file is named, and no page is on Proof (design §17.4).
  const closed = sitesWithPassword(db);
  return {
    enabled: saved.enabled === true,
    owner: typeof saved.owner === "string" ? saved.owner : "",
    contactName: typeof saved.contactName === "string" ? saved.contactName : "",
    contactEmail: typeof saved.contactEmail === "string" ? saved.contactEmail : "",
    allSites: saved.allSites === true,
    siteIds: Array.isArray(saved.siteIds) ? saved.siteIds.filter((id): id is number => Number.isInteger(id)) : [],
    filesUnnamed: Array.isArray(saved.filesUnnamed) ? saved.filesUnnamed.filter((id): id is number => Number.isInteger(id) && !closed.includes(id)).concat(closed) : closed,
    proofPages: Array.isArray(saved.proofPages) ? saved.proofPages.filter((p) => Number.isInteger(p?.siteId) && typeof p?.url === "string" && !closed.includes(p.siteId)) : [],
  };
}

/** Save the summary's settings. Returns what changed, for the audit log. */
export function setPublicSettings(db: Db, input: Partial<PublicSettings>): string[] {
  const before = publicSettings(db);
  const next: PublicSettings = {
    enabled: input.enabled ?? before.enabled,
    owner: (input.owner ?? before.owner).trim().slice(0, 120),
    contactName: (input.contactName ?? before.contactName).trim().slice(0, 120),
    contactEmail: (input.contactEmail ?? before.contactEmail).trim().slice(0, 200),
    allSites: input.allSites ?? before.allSites,
    siteIds: [...new Set(input.siteIds ?? before.siteIds)].filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b),
    filesUnnamed: [...new Set(input.filesUnnamed ?? before.filesUnnamed)].filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b),
    proofPages: input.proofPages ?? before.proofPages,
  };
  if (next.proofPages.length > PROOF_PAGES_MOST) throw new Error(`The Proof page shows ${PROOF_PAGES_MOST} real pages at most.`);
  // An address and nothing more: no "?subject=…" that would fill in a message for the reader.
  if (next.contactEmail && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(next.contactEmail)) throw new Error("The contact email does not look like an address.");
  const changed: string[] = (["enabled", "owner", "contactName", "contactEmail", "allSites"] as const).filter((key) => next[key] !== before[key]);
  const was = new Set(before.siteIds);
  const now = new Set(next.siteIds);
  for (const id of next.siteIds) if (!was.has(id)) changed.push(`site ${id} shown`);
  for (const id of before.siteIds) if (!now.has(id)) changed.push(`site ${id} hidden`);
  const named = (p: ProofChoice) => `${p.url} (site ${p.siteId})`;
  const pagesBefore = new Set(before.proofPages.map(named));
  const pagesNow = new Set(next.proofPages.map(named));
  for (const url of pagesNow) if (!pagesBefore.has(url)) changed.push(`page shown on Proof: ${url}`);
  for (const url of pagesBefore) if (!pagesNow.has(url)) changed.push(`page no longer on Proof: ${url}`);
  db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(PUBLIC_KEY, JSON.stringify(next));
  return changed;
}

const MAILED_KEY = "alerts-mailed-through";

/** The number of the last alert that was emailed; null: none was ever looked at. */
export function alertsMailedThrough(db: Db): number | null {
  const row = db.prepare("select value from settings where key = ?").get(MAILED_KEY) as { value: string } | undefined;
  const id = Number(row?.value ?? Number.NaN);
  return Number.isInteger(id) ? id : null;
}

export function setAlertsMailedThrough(db: Db, id: number): void {
  db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(MAILED_KEY, String(id));
}

const NEWS_KEY = "news-mailed-through";

/** Up to when what scans found was emailed; null: never looked at. Here, so that the worker cannot move it. */
export function newsMailedThrough(db: Db): string | null {
  const row = db.prepare("select value from settings where key = ?").get(NEWS_KEY) as { value: string } | undefined;
  return row && !Number.isNaN(Date.parse(row.value)) ? row.value : null;
}

export function setNewsMailedThrough(db: Db, at: string): void {
  db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(NEWS_KEY, at);
}

const QUEUED_KEY = "alerts-to-mail";

/** Kinds of the web app's own alerts still to be emailed, oldest first. Here, so that the worker cannot remove one. */
export function alertsToMail(db: Db): string[] {
  const row = db.prepare("select value from settings where key = ?").get(QUEUED_KEY) as { value: string } | undefined;
  try {
    const list = JSON.parse(row?.value ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((kind): kind is string => typeof kind === "string") : [];
  } catch {
    return [];
  }
}

export function setAlertsToMail(db: Db, kinds: string[]): void {
  db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(QUEUED_KEY, JSON.stringify(kinds.slice(-100)));
}

// -------------------------------------------------- the ledger's checkpoints

/**
 * Note the scan ledger's newest entry (design §9.1). Called by the web app as
 * it runs; the worker, which writes the ledger, cannot reach this database.
 * An entry that is already noted is never overwritten.
 */
export function ledgerCheckpoint(db: Db, head: { seq: number; hash: string } | null): boolean {
  if (!head) return false;
  return Number(db.prepare("insert into ledger_checkpoints (seq, hash, at) values (?, ?, ?) on conflict(seq) do nothing").run(head.seq, head.hash, iso()).changes) > 0;
}

export function ledgerCheckpoints(db: Db): { seq: number; hash: string; at: string }[] {
  return db.prepare("select seq, hash, at from ledger_checkpoints order by seq").all() as unknown as { seq: number; hash: string; at: string }[];
}

/** The last comparison of the scores with the ledger, and of the ledger with its checkpoints (record-main.ts). */
export interface RecordCheck {
  at: string;
  ok: boolean;
  /** entries in the ledger, and whether they follow from one another and agree with the checkpoints */
  entries: number;
  ledgerOk: boolean;
  /** page results the scores are made of; those that are what their scan recorded; those older than the ledger; those that differ */
  pages: number;
  same: number;
  before: number;
  differing: number;
  /** the fewest `before` so far: results from before the ledger can become fewer, never more */
  leastBefore: number;
  /** whether what differs has been raised as an alert */
  alerted: boolean;
}
const RECORD_KEY = "record-check";
export function recordCheck(db: Db): RecordCheck | null {
  const row = db.prepare("select value from settings where key = ?").get(RECORD_KEY) as { value: string } | undefined;
  try {
    return row ? (JSON.parse(row.value) as RecordCheck) : null;
  } catch {
    return null;
  }
}
export function keepRecordCheck(db: Db, check: RecordCheck): void {
  db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(RECORD_KEY, JSON.stringify(check));
}

export function noticesSeen(db: Db): void {
  db.prepare("update notices set seen_at = ? where seen_at is null").run(iso());
}

/**
 * Change a user's password. Every session of theirs ends (§10.2), except the
 * one it was asked from. That one must still stand when the slow part is
 * over: a change begun before a link for a new password was used would
 * otherwise undo what the link did.
 */
export async function setPassword(db: Db, userId: number, password: string, options: { keepSession?: Session; /** where it is done from: the owner is told */ ip?: string } = {}): Promise<void> {
  const user = getUser(db, userId);
  if (!user) throw new Error("No such user.");
  const problems = passwordProblems(password, user);
  if (problems.length) throw new Error(problems.join(" "));
  const hash = await hashPassword(password);
  transaction(db, () => {
    if (options.keepSession && sessionAlive(db, options.keepSession)?.id !== userId) throw new Error("The password was not changed: this session has ended. Sign in again.");
    db.prepare("update users set password_hash = ?, password_changed_at = ?, password_ended_at = null where id = ?").run(hash, iso(), userId);
    forgetWrongCodes(db, userId);
    db.prepare("delete from login_state where email = ?").run(user.email);
    endAllSessions(db, userId, options.keepSession ? { except: options.keepSession.id } : {});
    endResets(db, userId, iso());
    if (options.ip !== undefined) tellOwner(db, userId, "password", options.ip);
  });
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return /^[A-Za-z]/.test(name);
  } catch {
    return false;
  }
}

const TITLE_MOST = 80;
/** One line of words, or none. */
function titleOf(title: string | null | undefined): string | null {
  const words = (title ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim();
  if (words.length > TITLE_MOST) throw new Error(`A title is ${TITLE_MOST} characters at most.`);
  return words || null;
}

export function updateUser(db: Db, userId: number, change: { name?: string; /** empty or null: none */ title?: string | null; role?: Role; theme?: User["theme"]; timeZone?: string | null; disabled?: boolean; siteIds?: number[]; /** days of access from now; null: no end */ accessDays?: number | null }, now: Date = new Date()): User {
  return transaction(db, () => {
    const before = getUser(db, userId);
    if (!before) throw new Error("No such user.");
    // The instance must always have an admin who can sign in.
    const losesAdmin = before.role === "superadmin" && !before.disabled_at && ((change.role !== undefined && change.role !== "superadmin") || change.disabled === true);
    if (losesAdmin && (db.prepare("select count(*) as n from users where role = 'admin' and superadmin = 1 and disabled_at is null and id != ?").get(userId) as { n: number }).n === 0) throw new Error("This is the only superadmin. Make someone else a superadmin first.");
    if (change.name !== undefined) {
      if (!change.name.trim()) throw new Error("A name is needed.");
      db.prepare("update users set name = ? where id = ?").run(change.name.trim(), userId);
    }
    if (change.title !== undefined) db.prepare("update users set title = ? where id = ?").run(titleOf(change.title), userId);
    if (change.role !== undefined) {
      if (!ROLES.includes(change.role)) throw new Error("That is not a role.");
      db.prepare("update users set role = ?, superadmin = ? where id = ?").run(...stored(change.role), userId);
    }
    if (change.theme !== undefined) db.prepare("update users set theme = ? where id = ?").run(change.theme, userId);
    if (change.timeZone !== undefined) {
      if (change.timeZone !== null && !isTimeZone(change.timeZone)) throw new Error("That is not a time zone.");
      db.prepare("update users set time_zone = ? where id = ?").run(change.timeZone, userId);
    }
    if (change.disabled !== undefined) {
      db.prepare("update users set disabled_at = ? where id = ?").run(change.disabled ? iso() : null, userId);
      if (change.disabled) db.prepare("delete from sessions where user_id = ?").run(userId);
    }
    // The end of access. Whoever becomes an admin has none; whoever stops being one gets the usual time.
    const role = change.role ?? before.role;
    if (!isTemporary(role)) db.prepare("update users set access_until = null where id = ?").run(userId);
    else if (change.accessDays !== undefined || !isTemporary(before.role)) db.prepare("update users set access_until = ? where id = ?").run(accessEnd(accessDays(role, change.accessDays), now), userId);
    // Invitations and links to choose a new password stand on their maker's
    // authority: when that goes, so do the unused ones, and they do not come
    // back with it.
    const after = getUser(db, userId)!;
    for (const made of db.prepare(`select id, ${ROLE_SQL} from invitations where created_by = ? and accepted_at is null and revoked_at is null`).all(userId) as { id: number; role: Role }[]) {
      if (after.disabled_at || !mayManage(after.role, made.role)) db.prepare("update invitations set revoked_at = ? where id = ?").run(iso(), made.id);
    }
    if (after.disabled_at || after.role !== "superadmin") {
      db.prepare("update password_resets set ended_at = ? where created_by = ? and ended_at is null").run(iso(), userId);
    }
    if (after.disabled_at) endResets(db, userId, iso());
    if (change.siteIds !== undefined) {
      db.prepare("delete from site_access where user_id = ?").run(userId);
      for (const siteId of change.siteIds) db.prepare("insert or ignore into site_access (user_id, site_id) values (?, ?)").run(userId, siteId);
    }
    return getUser(db, userId)!;
  });
}

/** Sees every site: an admin, to look after them, and an auditor, to read them and change nothing (design §10.2). An editor sees the sites they are given. */
export const seesEverySite = (role: Role): boolean => isAdmin(role) || role === "viewer";

/** May this user see this site? */
export function canSee(db: Db, user: Pick<User, "id" | "role">, siteId: number): boolean {
  return seesEverySite(user.role) || Boolean(db.prepare("select 1 from site_access where user_id = ? and site_id = ?").get(user.id, siteId));
}

/** May this user change things on this site (settings, scans, review, false positives)? */
export function canEdit(db: Db, user: Pick<User, "id" | "role">, siteId: number): boolean {
  return isAdmin(user.role) || (user.role === "editor" && canSee(db, user, siteId));
}

export const ACCESS: { defaultDays: number; leastDays: number; mostDays: number } = config.accounts.access;
/** Only these two have an end to their access, and only these two may be managed by an admin. */
export const isTemporary = (role: Role): boolean => role === "editor" || role === "viewer";
/** May somebody with this role invite, change or remove somebody with that one? A superadmin anyone, an admin editors and auditors. */
export const mayManage = (by: Role, role: Role): boolean => by === "superadmin" || (by === "admin" && isTemporary(role));
/** The days of access for this role, checked. Null: no end. */
function accessDays(role: Role, days: number | null | undefined): number | null {
  if (!isTemporary(role) || days === null) return null;
  const n = days ?? ACCESS.defaultDays;
  if (!Number.isInteger(n) || n < ACCESS.leastDays || n > ACCESS.mostDays) throw new Error(`Access lasts between ${ACCESS.leastDays} and ${ACCESS.mostDays} days.`);
  return n;
}
const accessEnd = (days: number | null, now: Date): string | null => (days === null ? null : iso(new Date(now.getTime() + days * 86_400_000)));

/** The site ids this user may see; null for "all of them". */
export function visibleSites(db: Db, user: Pick<User, "id" | "role">): number[] | null {
  if (seesEverySite(user.role)) return null;
  return (db.prepare("select site_id from site_access where user_id = ?").all(user.id) as { site_id: number }[]).map((r) => r.site_id);
}

/**
 * A site is being deleted: nobody has access to it any more, and no pending
 * invitation grants it. Call this BEFORE the site is deleted from the main
 * database (the two databases do not share a transaction): if the process
 * dies in between, access to a site that still exists has been withdrawn,
 * which is safe, where the other order would leave access standing to an id
 * that a new site could be given.
 */
export function forgetSite(db: Db, siteId: number): void {
  transaction(db, () => {
    db.prepare("delete from shared_reports where site_id = ?").run(siteId);
    db.prepare("delete from site_access where site_id = ?").run(siteId);
    db.prepare("delete from own_pictures where site_id = ?").run(siteId);
    leaveRebuilds(db, siteId);
    removeSitePassword(db, siteId);
    // Nor on the public summary: a new site given this id would otherwise be public from its first scan.
    const shown = publicSettings(db);
    if (shown.siteIds.includes(siteId)) setPublicSettings(db, { siteIds: shown.siteIds.filter((id) => id !== siteId) });
    if (shown.filesUnnamed.includes(siteId)) setPublicSettings(db, { filesUnnamed: shown.filesUnnamed.filter((id) => id !== siteId) });
    if (shown.proofPages.some((p) => p.siteId === siteId)) setPublicSettings(db, { proofPages: shown.proofPages.filter((p) => p.siteId !== siteId) });
    // Every invitation, used or not: none is left naming an id that a new site could be given.
    for (const row of db.prepare("select id, site_ids from invitations").all() as { id: number; site_ids: string }[]) {
      const ids = JSON.parse(row.site_ids) as number[];
      if (ids.includes(siteId)) db.prepare("update invitations set site_ids = ? where id = ?").run(JSON.stringify(ids.filter((id) => id !== siteId)), row.id);
    }
  });
}

/** Keep a site's password. Links to its reports end with it: removed later, it would otherwise bring back links to what was read behind it. Returns how many ended. */
export function setSitePassword(db: Db, siteId: number, input: SitePassword, now: Date = new Date()): number {
  return transaction(db, () => {
    keepSitePassword(db, siteId, input);
    return Number(db.prepare("update shared_reports set ended_at = ? where site_id = ? and ended_at is null").run(iso(now), siteId).changes);
  });
}

/** Remove a site's password. What the scans read behind it does not become public by that: its files stay unnamed until an admin says otherwise, its pages leave the Proof page for good, and its picture waits for a new scan. */
export function endSitePassword(db: Db, siteId: number, now: Date = new Date()): void {
  transaction(db, () => {
    const { filesUnnamed, proofPages } = publicSettings(db);
    setPublicSettings(db, { filesUnnamed, proofPages });
    // A link made before links ended with the password being set (1.0.109) would open again.
    db.prepare("update shared_reports set ended_at = ? where site_id = ? and ended_at is null").run(iso(now), siteId);
    dropSitePassword(db, siteId, now);
  });
}

/** At start-up: withdraw access to every site that no longer exists. Returns the ids forgotten. */
export function reconcileSites(db: Db, existing: number[]): number[] {
  const known = new Set(existing);
  const named = new Set<number>((db.prepare("select distinct site_id from site_access").all() as { site_id: number }[]).map((r) => r.site_id));
  for (const r of db.prepare("select distinct site_id from shared_reports").all() as { site_id: number }[]) named.add(r.site_id);
  for (const r of ownPicturesAt(db)) named.add(r.site_id);
  for (const id of sitesWithPassword(db)) named.add(id);
  for (const id of publicSettings(db).siteIds) named.add(id);
  for (const id of publicSettings(db).filesUnnamed) named.add(id);
  for (const page of publicSettings(db).proofPages) named.add(page.siteId);
  for (const row of db.prepare("select site_ids from invitations where accepted_at is null and revoked_at is null").all() as { site_ids: string }[]) for (const id of JSON.parse(row.site_ids) as number[]) named.add(id);
  const gone = [...named].filter((id) => !known.has(id));
  for (const id of gone) forgetSite(db, id);
  return gone;
}

// ------------------------------------------------------------------- sign-in

// Set in a11yblick.config.ts (`accounts`), where each value is explained.
export const LOGIN = {
  perIp: config.accounts.signIn.perAddress as number,
  perWideNetwork: config.accounts.signIn.perWideNetwork as number,
  codeAsksMost: config.accounts.signIn.codeAsksMost as number,
  checksAtOnce: config.accounts.signIn.checksAtOnce as number,
  windowMinutes: config.accounts.signIn.windowMinutes as number,
  lockAfter: config.accounts.signIn.lockAfter as number,
  lockMinutes: config.accounts.signIn.lockMinutes as number,
  lockMaxMinutes: config.accounts.signIn.lockMaxMinutes as number,
  delayStepMs: config.accounts.signIn.delayStepMs as number,
};

export const SESSION = {
  idleMinutes: config.accounts.session.idleMinutes as number,
  absoluteDays: config.accounts.session.absoluteDays as number,
};

export type LoginResult =
  /** `newNetwork`: the account has not been signed in to from this network lately. */
  | { ok: true; token: string; csrf: string; user: User; expiresAt: string; newNetwork: boolean }
  | { ok: false; reason: "invalid" | "locked" | "rate-limited" | "busy" | "code-needed" | "wrong-code" | "ended" | "setup-over"; retryAfterSeconds?: number };

// Verified when the email is unknown, so that a wrong address takes as long
// as a wrong password.
let dummyHash: Promise<string> | null = null;

/**
 * What the sign-in limit counts: an IPv4 address, or an IPv6 network. One
 * IPv6 customer holds a whole /64 (18 billion billion addresses), so counting
 * its addresses one by one would be no limit at all.
 */
export function networkOf(ip: string): string {
  const address = ip.replace(/%.*$/, "").toLowerCase();
  if (isIP(address) !== 6) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) return mapped[1]!;
  // An IPv4 ending ("64:ff9b::192.0.2.1") stands for the last two groups.
  const [head = "", tail] = address.replace(/:\d+\.\d+\.\d+\.\d+$/, ":0:0").split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

/**
 * Whether this person has signed in, or made their account, from this network
 * lately. An attempt that failed does not count, nor does a phone set up there:
 * a session copied from somewhere else can do that. What was before the present
 * password does not count either: whoever used the old one is not known by it.
 */
export function usedFrom(db: Db, userId: number, network: string, now: Date): boolean {
  const since = iso(new Date(now.getTime() - config.accounts.signIn.networkKnownDays * 86_400_000));
  const from = db.prepare("select distinct ip from audit_log where user_id = ? and action in ('sign-in', 'invitation.accepted', 'setup.completed') and at >= max(?, (select password_changed_at from users where id = ?))").all(userId, since, userId) as { ip: string | null }[];
  return from.some((row) => networkOf(row.ip ?? "") === network);
}

/** Passwords being checked now, or waiting to be: each takes memory and a processor for as long as it lasts. */
let checking = 0;
/** Sign-ins that were made to wait and now find every place taken: let in, in order, as places come free. */
const held: (() => void)[] = [];
/** How many are being checked: for the tests. */
export const checksNow = () => checking;
async function startChecking(): Promise<void> {
  if (checking < LOGIN.checksAtOnce) checking++;
  // The place is handed over by the one that finishes: `checking` stays as it is.
  else await new Promise<void>((resolve) => held.push(resolve));
}
function doneChecking(): void {
  const next = held.shift();
  if (next) next();
  else checking--;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function login(db: Db, input: { email: string; password: string; ip: string; userAgent?: string | null; code?: string }, now: Date = new Date(), options: { delay?: boolean } = {}): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase().slice(0, 254);
  const ip = input.ip || "unknown";
  const network = networkOf(ip);
  const at = iso(now);
  // Asked before the attempt is counted: a sign-in turned away because the
  // server is busy is nobody's failure, and leaves no row behind.
  if (checking >= LOGIN.checksAtOnce) return { ok: false, reason: "busy", retryAfterSeconds: 5 };
  type Account = { id: number; password_hash: string; disabled_at: string | null };

  // 1. Reserve the attempt. Everything here happens without a pause, so any
  // number of sign-ins arriving together are counted one after another: each
  // is recorded as a failure before its password is looked at, and the ones
  // past the limit are turned away without being checked at all. The limits
  // are kept by the address that was typed, whether or not there is such an
  // account, so neither the delay nor the lock reveals which addresses exist.
  const reserved = transaction(db, (): { refuse: LoginResult } | { attempt: number; failures: number; lockedUntil: string | null; lockMinutes: number; lockedBefore: string | null; account: Account | undefined } => {
    const dayAgo = iso(new Date(now.getTime() - 86_400_000));
    db.prepare("delete from login_attempts where at < ?").run(dayAgo);
    db.prepare("delete from login_state where last_failure_at < ? and (locked_until is null or locked_until <= ?)").run(dayAgo, at);

    const fromIp = (db.prepare("select count(*) as n from login_attempts where ip = ? and ok = 0 and at >= ?").get(network, iso(new Date(now.getTime() - LOGIN.windowMinutes * 60_000))) as { n: number }).n;
    const wide = network.endsWith("::/64") ? `${network.split(":").slice(0, 3).join(":")}:` : null;
    const fromWide = wide ? (db.prepare("select count(*) as n from login_attempts where substr(ip, 1, ?) = ? and ip like '%::/64' and ok = 0 and at >= ?").get(wide.length, wide, iso(new Date(now.getTime() - LOGIN.windowMinutes * 60_000))) as { n: number }).n : 0;
    // Right passwords without a code (ok = 2) are no failures. Without an end to them, whoever knows one could keep the server at checking it.
    const asked = (db.prepare("select count(*) as n from login_attempts where (ip = ? or (substr(ip, 1, ?) = ? and ip like '%::/64')) and email = ? and ok = 2 and at >= ?").get(network, wide?.length ?? 0, wide, email, iso(new Date(now.getTime() - LOGIN.windowMinutes * 60_000))) as { n: number }).n;
    if (fromIp >= LOGIN.perIp || fromWide >= LOGIN.perWideNetwork || asked >= LOGIN.codeAsksMost) {
      // Written once for an address in a window, not once for each request:
      // otherwise the limit would itself be a way to fill the log.
      const since = iso(new Date(now.getTime() - LOGIN.windowMinutes * 60_000));
      if (!db.prepare("select 1 from audit_log where action = 'sign-in.rate-limited' and ip = ? and at >= ? limit 1").get(network, since)) audit(db, { actor: email || "unknown", action: "sign-in.rate-limited", ip: network });
      return { refuse: { ok: false, reason: "rate-limited", retryAfterSeconds: LOGIN.windowMinutes * 60 } };
    }
    const attempt = Number(db.prepare("insert into login_attempts (at, ip, email, ok) values (?, ?, ?, 0)").run(at, network, email).lastInsertRowid);
    const state = db.prepare("select failures, locked_until from login_state where email = ?").get(email) as { failures: number; locked_until: string | null } | undefined;
    if (state?.locked_until && state.locked_until > at) {
      // Once for a lock, not once for each attempt made while it lasts.
      if (!db.prepare("select 1 from audit_log where action = 'sign-in.locked' and actor = ? and at >= ? limit 1").get(email || "unknown", iso(new Date(now.getTime() - LOGIN.lockMaxMinutes * 60_000)))) audit(db, { actor: email || "unknown", action: "sign-in.locked", ip });
      return { refuse: { ok: false, reason: "locked", retryAfterSeconds: Math.ceil((new Date(state.locked_until).getTime() - now.getTime()) / 1000) } };
    }
    // No lock is longer than `lockMaxMinutes`: someone who only knows an
    // address can still cause a lock (that is what a lock is), but not one
    // that keeps its owner out for a day, and an admin can lift it.
    const failures = (state?.failures ?? 0) + 1;
    const lockMinutes = failures >= LOGIN.lockAfter ? Math.min(LOGIN.lockMinutes * 2 ** (failures - LOGIN.lockAfter), LOGIN.lockMaxMinutes) : 0;
    const lockedUntil = lockMinutes ? iso(new Date(now.getTime() + lockMinutes * 60_000)) : null;
    db.prepare("insert into login_state (email, failures, locked_until, last_failure_at) values (?, ?, ?, ?) on conflict(email) do update set failures = excluded.failures, locked_until = excluded.locked_until, last_failure_at = excluded.last_failure_at").run(email, failures, lockedUntil, at);
    const account = db.prepare("select id, password_hash, disabled_at from users where email = ?").get(email) as Account | undefined;
    return { attempt, failures, lockedUntil, lockMinutes, lockedBefore: state?.locked_until ?? null, account };
  });
  if ("refuse" in reserved) return reserved.refuse;
  const { account } = reserved;

  // 2. The slow part. Each failure in a row makes the next answer slower,
  // and an unknown address costs the same work as a wrong password.
  // The wait is not counted as checking: it costs the server nothing, and a
  // few slow answers must not use up everybody's turns.
  if (options.delay !== false && reserved.failures > 1) await sleep(Math.min((reserved.failures - 1) * LOGIN.delayStepMs, 5000));
  await startChecking();
  let good: boolean;
  let nobodys: string;
  let rehash: string | null;
  try {
    dummyHash ??= hashPassword(randomBytes(24).toString("base64url"));
    nobodys = await dummyHash;
    good = await verifyPassword(input.password, account?.password_hash ?? nobodys);
    rehash = good && account && !hashIsCurrent(account.password_hash) ? await hashPassword(input.password) : null;
  } finally {
    doneChecking();
  }

  // 3. Settle, again without a pause. The account is read again: a password
  // changed or an account disabled while this sign-in was being checked
  // ends it here, so "every session ends" cannot be outrun.
  return transaction(db, (): LoginResult => {
    const current = account ? (db.prepare("select password_hash, disabled_at, access_until from users where id = ?").get(account.id) as { password_hash: string; disabled_at: string | null; access_until: string | null } | undefined) : undefined;
    const known = good && account && current && !current.disabled_at && current.password_hash === account.password_hash;
    // Said only to whoever knows the password: to anybody else it is a wrong one.
    const ended = Boolean(known && accessEnded(current, now));
    // Never set up, and the time for it is over: the password alone opens nothing any more.
    const late = Boolean(known && !ended && setupOver(getUser(db, account.id)!, now));
    const right = known && !ended && !late;
    // The second step. Only a right password gets this far. Whoever has not set it up gets a session for that alone (01.gate.ts).
    const asksForCode = right && getUser(db, account.id)!.two_step === 1;
    if (asksForCode && !input.code?.trim()) {
      // Not a failure, and not yet a sign-in: the count is put back as it
      // was, and not cleared, or typing the password again between two
      // guesses at the code would take the limit on guesses away.
      db.prepare("update login_state set failures = failures - 1, locked_until = case when locked_until is ? then ? else locked_until end where email = ?").run(reserved.lockedUntil, reserved.lockedBefore, email);
      db.prepare("update login_attempts set ok = 2 where id = ?").run(reserved.attempt);
      // Written down once in a window for each network (networkOf): every sign-in in two steps passes here, but so does
      // whoever has learned the password and has no code, and its owner should be able to see that.
      const since = iso(new Date(now.getTime() - LOGIN.windowMinutes * 60_000));
      const from = db.prepare("select distinct ip from audit_log where action = 'sign-in.code-asked' and user_id = ? and at >= ?").all(account.id, since) as { ip: string | null }[];
      if (!from.some((row) => networkOf(row.ip ?? "") === network)) audit(db, { userId: account.id, actor: email, action: "sign-in.code-asked", detail: { step: "the password was right, and no code was given yet" }, ip });
      if (!usedFrom(db, account.id, network, now)) tellOwner(db, account.id, "password-typed", ip, now);
      return { ok: false, reason: "code-needed" };
    }
    const used = asksForCode ? useCode(db, account.id, input.code!, now) : null;
    if (!right || (asksForCode && !used)) {
      if (known && !usedFrom(db, account.id, network, now)) tellOwner(db, account.id, "password-typed", ip, now);
      if (right && wrongCode(db, account.id, now)) {
        // Somebody who knows this password has been guessing codes for days. It stops working for good, as a password
        // nobody knows would: the owner gets a link for a new one. Who is signed in stays so.
        db.prepare("update users set password_hash = ?, password_ended_at = ? where id = ?").run(nobodys, at, account.id);
        forgetWrongCodes(db, account.id);
        audit(db, { userId: account.id, actor: email, action: "account.password-ended", detail: { reason: "too many wrong codes after the right password" }, ip });
        db.prepare("insert into notices (at, kind, message) values (?, 'lockout', ?)").run(at, `The password of ${email} no longer works: ${config.accounts.twoStep.wrongCodesMost} wrong codes were typed after it in ${config.accounts.twoStep.wrongCodesDays} days, so somebody else may know it. Make a link for a new password under Admin → People, once the request is known to come from its owner.`);
      }
      if (reserved.lockedUntil) {
        audit(db, { userId: account?.id ?? null, actor: email || "unknown", action: "account.locked", detail: { failures: reserved.failures, minutes: reserved.lockMinutes }, ip });
        if (account) db.prepare("insert into notices (at, kind, message) values (?, 'lockout', ?)").run(at, `${email} was locked for ${reserved.lockMinutes} minutes after ${reserved.failures} failed sign-ins in a row.`);
      }
      audit(db, { userId: account?.id ?? null, actor: email || "unknown", action: "sign-in.failed", ...(right ? { detail: { step: "the password was right, the code was not" } } : ended ? { detail: { step: "the password was right, and the access of this account has ended" } } : late ? { detail: { step: "the password was right, and the time to set up two-step sign-in is over" } } : {}), ip });
      // The same answer whether the address or the password was wrong.
      return { ok: false, reason: right ? "wrong-code" : ended ? "ended" : late ? "setup-over" : "invalid" };
    }
    if (rehash) db.prepare("update users set password_hash = ? where id = ? and password_hash = ?").run(rehash, account.id, account.password_hash);
    db.prepare("delete from login_state where email = ?").run(email);
    db.prepare("update login_attempts set ok = 1 where id = ?").run(reserved.attempt);
    const newNetwork = !usedFrom(db, account.id, network, now);
    signedInAfterAll(db, account.id, network);
    // In the same step as the session: there is none without its message.
    if (newNetwork) tellOwner(db, account.id, "sign-in", ip, now);
    const session = createSession(db, account.id, { ip, userAgent: input.userAgent ?? null }, now);
    audit(db, { userId: account.id, actor: email, action: "sign-in", ...(used ? { detail: { with: used === "app" ? "password and a code from the app" : "password and a backup code" } } : {}), ip });
    return { ok: true, ...session, user: getUser(db, account.id)!, newNetwork };
  });
}

export function createSession(db: Db, userId: number, client: { ip?: string | null; userAgent?: string | null } = {}, now: Date = new Date()): { token: string; csrf: string; expiresAt: string } {
  const token = newToken();
  const csrf = newToken();
  const expiresAt = iso(new Date(now.getTime() + SESSION.absoluteDays * 86_400_000));
  db.prepare("insert into sessions (token_hash, user_id, csrf, created_at, last_seen_at, expires_at, ip, user_agent) values (?, ?, ?, ?, ?, ?, ?, ?)").run(sha256(token), userId, csrf, iso(now), iso(now), expiresAt, client.ip ?? null, (client.userAgent ?? "").slice(0, 300) || null);
  return { token, csrf, expiresAt };
}

export interface Session {
  id: number;
  csrf: string;
  user: User;
  expiresAt: string;
}

/**
 * Is this session still good, and whose is it now? For something that stays
 * open (the live status stream): it reads the account afresh, and does not
 * count as a visit, so an open tab does not keep a session alive.
 */
export function sessionAlive(db: Db, session: { id: number; csrf: string; user: { id: number } }, now: Date = new Date()): User | null {
  // The row must be the very session that was signed in with: a row id can be
  // used again once its session is gone, so the id alone does not say that.
  const row = db.prepare("select user_id, csrf, last_seen_at, expires_at from sessions where id = ?").get(session.id) as { user_id: number; csrf: string; last_seen_at: string; expires_at: string } | undefined;
  if (!row || row.user_id !== session.user.id || row.csrf !== session.csrf) return null;
  if (row.expires_at <= iso(now) || row.last_seen_at < iso(new Date(now.getTime() - SESSION.idleMinutes * 60_000))) return null;
  const user = getUser(db, row.user_id);
  return user && !shut(user, now) && !setupOver(user, now) ? user : null;
}

/** The session this token names, if it is still good. Seeing it keeps it alive. */
export function sessionFor(db: Db, token: string | undefined | null, now: Date = new Date()): Session | null {
  if (!token || token.length > 200) return null;
  const row = db.prepare("select id, user_id, csrf, last_seen_at, expires_at from sessions where token_hash = ?").get(sha256(token)) as { id: number; user_id: number; csrf: string; last_seen_at: string; expires_at: string } | undefined;
  if (!row) return null;
  const idleLimit = iso(new Date(now.getTime() - SESSION.idleMinutes * 60_000));
  if (row.expires_at <= iso(now) || row.last_seen_at < idleLimit) {
    db.prepare("delete from sessions where id = ?").run(row.id);
    return null;
  }
  const user = getUser(db, row.user_id);
  if (!user || shut(user, now) || setupOver(user, now)) {
    db.prepare("delete from sessions where id = ?").run(row.id);
    return null;
  }
  // Written at most once a minute: a page that loads twenty things is one visit.
  if (row.last_seen_at < iso(new Date(now.getTime() - 60_000))) db.prepare("update sessions set last_seen_at = ? where id = ?").run(iso(now), row.id);
  return { id: row.id, csrf: row.csrf, user, expiresAt: row.expires_at };
}

export function endSession(db: Db, sessionId: number): void {
  db.prepare("delete from sessions where id = ?").run(sessionId);
}

/**
 * "Sign out everywhere." Returns how many sessions ended. The links this
 * person made and nobody has used end with them, invitations and links for a
 * new password: whoever else had one of the sessions may have made them, to
 * come back by.
 */
export function endAllSessions(db: Db, userId: number, options: { except?: number } = {}): number {
  const at = iso();
  const invitations = Number(db.prepare("update invitations set revoked_at = ? where created_by = ? and accepted_at is null and revoked_at is null and expires_at > ?").run(at, userId, at).changes);
  const passwordLinks = Number(db.prepare("update password_resets set ended_at = ? where created_by = ? and ended_at is null and expires_at > ?").run(at, userId, at).changes);
  if (invitations || passwordLinks) audit(db, { userId, actor: getUser(db, userId)?.email ?? "unknown", action: "account.links-ended", target: `user:${userId}`, detail: { invitations, passwordLinks } });
  return Number(db.prepare("delete from sessions where user_id = ? and id != ?").run(userId, options.except ?? -1).changes);
}

export function pruneSessions(db: Db, now: Date = new Date()): void {
  db.prepare("delete from sessions where expires_at <= ? or last_seen_at < ?").run(iso(now), iso(new Date(now.getTime() - SESSION.idleMinutes * 60_000)));
}

// --------------------------------------------------------------- invitations

export const INVITATION_DAYS: number = config.accounts.invitationDays;

export interface InvitationRow {
  id: number;
  email: string;
  role: Role;
  site_ids: string;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  /** days of access, from the day it is accepted; null: no end */
  access_days: number | null;
  /** the title the account gets */
  title: string | null;
}

/** Make an invitation. The token is returned once, to be put in a link and copied; it is not stored. */
export function invite(db: Db, input: { email: string; role: Role; siteIds?: number[]; createdBy: number; /** null: no end; left out: the usual time */ accessDays?: number | null; title?: string | null }, now: Date = new Date()): { token: string; invitation: InvitationRow } {
  const email = normalEmail(input.email);
  if (!ROLES.includes(input.role)) throw new Error("That is not a role.");
  if (db.prepare("select 1 from users where email = ?").get(email)) throw new Error("There is already an account with that email address.");
  const days = accessDays(input.role, input.accessDays);
  const title = titleOf(input.title);
  const token = newToken();
  return transaction(db, () => {
    const by = getUser(db, input.createdBy);
    if (!by || shut(by, now) || !mayManage(by.role, input.role)) throw new Error("Only a superadmin can invite an admin or a superadmin.");
    // A new invitation replaces any earlier one for the same address, which must be theirs to end.
    const waiting = db.prepare(`select ${ROLE_SQL} from invitations where email = ? and accepted_at is null and revoked_at is null and expires_at > ?`).all(email, iso(now)) as { role: Role }[];
    if (waiting.some((w) => !mayManage(by.role, w.role))) throw new Error("A superadmin has already invited this address as an admin or a superadmin.");
    db.prepare("update invitations set revoked_at = ? where email = ? and accepted_at is null and revoked_at is null").run(iso(now), email);
    const id = Number(
      db.prepare("insert into invitations (token_hash, email, role, superadmin, site_ids, created_by, created_at, expires_at, access_days, title) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(sha256(token), email, ...stored(input.role), JSON.stringify(input.siteIds ?? []), input.createdBy, iso(now), iso(new Date(now.getTime() + INVITATION_DAYS * 86_400_000)), days, title).lastInsertRowid,
    );
    return { token, invitation: db.prepare(`select id, email, ${ROLE_SQL}, site_ids, created_at, expires_at, accepted_at, revoked_at, access_days, title from invitations where id = ?`).get(id) as unknown as InvitationRow };
  });
}

export function listInvitations(db: Db): InvitationRow[] {
  return db.prepare(`select id, email, ${ROLE_SQL}, site_ids, created_at, expires_at, accepted_at, revoked_at, access_days, title from invitations order by id desc limit 200`).all() as unknown as InvitationRow[];
}

export function getInvitation(db: Db, id: number): InvitationRow | null {
  return (db.prepare(`select id, email, ${ROLE_SQL}, site_ids, created_at, expires_at, accepted_at, revoked_at, access_days, title from invitations where id = ?`).get(id) as InvitationRow | undefined) ?? null;
}

export function revokeInvitation(db: Db, id: number): boolean {
  return db.prepare("update invitations set revoked_at = ? where id = ? and accepted_at is null and revoked_at is null").run(iso(), id).changes > 0;
}

/** The invitation a token names, if it can still be used. */
export function invitationFor(db: Db, token: string | undefined | null, now: Date = new Date()): InvitationRow | null {
  if (!token || token.length > 200) return null;
  const row = db.prepare(`select id, email, ${ROLE_SQL}, site_ids, created_at, expires_at, accepted_at, revoked_at, access_days, title, created_by from invitations where token_hash = ?`).get(sha256(token)) as (InvitationRow & { created_by: number | null }) | undefined;
  if (!row || row.accepted_at || row.revoked_at || row.expires_at <= iso(now)) return null;
  // Good only while the person who made it can sign in and may still invite somebody with this role.
  const inviter = row.created_by === null ? null : getUser(db, row.created_by);
  if (!inviter || shut(inviter, now) || !mayManage(inviter.role, row.role)) return null;
  const { created_by: _inviter, ...invitation } = row;
  return invitation;
}

/**
 * Why a link no longer works, for whoever holds it: an invitation, or a link
 * for a new password. Null: no such link was ever made, or its record is gone.
 * It says nothing of the account, and only the link itself gets the answer.
 */
export function linkEnd(db: Db, kind: "invitation" | "reset", token: string | undefined | null, now: Date = new Date()): { why: "used" | "expired" | "ended"; until: string } | null {
  if (!token || token.length > 200) return null;
  const row = (
    kind === "invitation"
      ? db.prepare("select expires_at, accepted_at is not null as used, revoked_at as ended_at from invitations where token_hash = ?").get(sha256(token))
      : db.prepare("select expires_at, 0 as used, ended_at from password_resets where token_hash = ?").get(sha256(token))
  ) as { expires_at: string; used: number; ended_at: string | null } | undefined;
  if (!row) return null;
  return { why: row.used ? "used" : !row.ended_at && row.expires_at <= iso(now) ? "expired" : "ended", until: row.expires_at };
}

// ---------------------------------------------------------- forgotten password

export const RESET_HOURS: number = config.accounts.passwordResetHours;
const RESET_INVALID = "This link is not valid. It works once, for a day, and only the newest one does. Ask a superadmin for a new one.";
const endResets = (db: Db, userId: number, at: string) => db.prepare("update password_resets set ended_at = ? where user_id = ? and ended_at is null").run(at, userId);

/** A link with which one person chooses a new password. The token is returned once; only its hash is kept. `by` null: made on the server. */
export function resetLink(db: Db, input: { userId: number; by: number | null }, now: Date = new Date()): { token: string; expiresAt: string } {
  const user = getUser(db, input.userId);
  if (!user) throw new Error("No such user.");
  if (user.disabled_at) throw new Error("This account is disabled. Enable it first.");
  if (accessEnded(user, now)) throw new Error("The access of this account has ended. Give it a new end first.");
  const token = newToken();
  const expiresAt = iso(new Date(now.getTime() + RESET_HOURS * 3_600_000));
  transaction(db, () => {
    endResets(db, user.id, iso(now)); // only the newest works
    db.prepare("insert into password_resets (token_hash, user_id, created_by, created_at, expires_at) values (?, ?, ?, ?, ?)").run(sha256(token), user.id, input.by, iso(now), expiresAt);
  });
  return { token, expiresAt };
}

/** Did too many wrong codes end this password? Then only a link that a superadmin, or the server, made gives a new one. */
const passwordEnded = (db: Db, userId: number): boolean => Boolean(db.prepare("select 1 from users where id = ? and password_ended_at is not null").get(userId));

/**
 * Somebody on the sign-in page asks for such a link. Null: none is made,
 * because there is no such account, it is shut, it has had its links for the
 * day, or it has no second step: the link alone would then open it.
 * An earlier link stays good, or anybody could end the one its owner has.
 */
export function askReset(db: Db, input: { email: string }, now: Date = new Date()): { userId: number; email: string; token: string; expiresAt: string; timeZone: string | null; /** the last one of the day */ last: boolean; /** where it is counted */ ask: number } | null {
  const { linkMinutes, aDay, keptDays } = config.accounts.forgotten;
  return transaction(db, () => {
    const found = db.prepare("select id from users where email = ?").get(input.email.trim().toLowerCase()) as { id: number } | undefined;
    const user = found && getUser(db, found.id);
    if (!user) return null;
    // Counted before anything is refused: the owner sees every time that was worked on, not only those that sent an email.
    const dayAgo = iso(new Date(now.getTime() - 86_400_000));
    db.prepare("delete from password_asks where last_at < ?").run(iso(new Date(now.getTime() - keptDays * 86_400_000)));
    let ask = (db.prepare("select id from password_asks where user_id = ? and first_at > ? order by id desc limit 1").get(user.id, dayAgo) as { id: number } | undefined)?.id;
    if (ask) db.prepare("update password_asks set times = times + 1, last_at = ? where id = ?").run(iso(now), ask);
    else ask = Number(db.prepare("insert into password_asks (user_id, first_at, last_at) values (?, ?, ?)").run(user.id, iso(now), iso(now)).lastInsertRowid);
    if (shut(user, now) || user.two_step !== 1 || passwordEnded(db, user.id)) return null;
    const lately = db.prepare("select count(*) as n from password_resets where user_id = ? and asked = 1 and created_at > ?").get(user.id, dayAgo) as { n: number };
    if (lately.n >= aDay) return null;
    const token = newToken();
    const expiresAt = iso(new Date(now.getTime() + linkMinutes * 60_000));
    db.prepare("insert into password_resets (token_hash, user_id, created_by, created_at, expires_at, asked) values (?, ?, null, ?, ?, 1)").run(sha256(token), user.id, iso(now), expiresAt);
    return { userId: user.id, email: user.email, token, expiresAt, timeZone: user.time_zone, last: lately.n + 1 >= aDay, ask };
  });
}

/** The email with the link went out. */
export function askEmailed(db: Db, ask: number): void {
  db.prepare("update password_asks set emails = emails + 1 where id = ?").run(ask);
}

export interface PasswordAsk { id: number; first_at: string; last_at: string; times: number; emails: number }

/** When a new password was asked for on the sign-in page for this account, newest first. */
export function passwordAsks(db: Db, userId: number, now: Date = new Date()): PasswordAsk[] {
  return db.prepare("select id, first_at, last_at, times, emails from password_asks where user_id = ? and last_at >= ? order by id desc").all(userId, iso(new Date(now.getTime() - config.accounts.forgotten.keptDays * 86_400_000))) as unknown as PasswordAsk[];
}

/** Whose password this link may change, if it still works. */
export function resetFor(db: Db, token: string | undefined | null, now: Date = new Date()): User | null {
  if (!token || token.length > 200) return null;
  const row = db.prepare("select user_id, created_by, asked from password_resets where token_hash = ? and ended_at is null and expires_at > ?").get(sha256(token), iso(now)) as { user_id: number; created_by: number | null; asked: number } | undefined;
  if (!row) return null;
  // Good only while the person who made it is still a superadmin who can sign in, as an invitation is.
  if (row.created_by !== null) {
    const maker = getUser(db, row.created_by);
    if (!maker || shut(maker, now) || maker.role !== "superadmin") return null;
  }
  const user = getUser(db, row.user_id);
  // One that was asked for proves the mailbox and no more. Without a second step, that would be all there is.
  if (row.asked && (user?.two_step !== 1 || passwordEnded(db, row.user_id))) return null;
  return user && !shut(user, now) ? user : null;
}

/**
 * Choose the new password. Every session of the person ends and a lock is
 * lifted. It signs nobody in, and leaves two-step sign-in as it is: whoever
 * holds the link alone does not get past the second step.
 */
export async function resetPassword(db: Db, token: string, password: string, now: Date = new Date(), ip: string | null = null): Promise<User> {
  const first = resetFor(db, token, now);
  if (!first) throw new Error(RESET_INVALID);
  const problems = passwordProblems(password, first);
  if (problems.length) throw new Error(problems.join(" ")); // the link still works
  const hash = await hashPassword(password);
  // Looked up again, without a pause: it may have been used or ended meanwhile.
  return transaction(db, () => {
    const user = resetFor(db, token, now);
    if (!user || user.id !== first.id) throw new Error(RESET_INVALID);
    const asked = (db.prepare("select asked from password_resets where token_hash = ?").get(sha256(token)) as { asked: number }).asked === 1;
    endResets(db, user.id, iso(now));
    db.prepare("update users set password_hash = ?, password_changed_at = ? where id = ?").run(hash, iso(now), user.id);
    // Whoever reads the mailbox could otherwise go on guessing codes, with a new link each time the guesses run out.
    if (!asked) {
      forgetWrongCodes(db, user.id);
      db.prepare("update users set password_ended_at = null where id = ?").run(user.id);
    }
    // Whoever has not set up two-step sign-in gets the time for it again: a superadmin has just vouched for them with the link.
    if (user.two_step !== 1) openSetup(db, user.id, now);
    // A lock ends with it, as whoever forgot a password may have tried many. Not when codes were guessed after a right
    // password and the link was only asked for: whoever reads the mailbox could end each lock and guess on.
    if (!asked || !db.prepare("select 1 from wrong_codes where user_id = ?").get(user.id)) db.prepare("delete from login_state where email = ?").run(user.email);
    endAllSessions(db, user.id);
    audit(db, { userId: user.id, actor: user.email, action: "account.password-reset", target: `user:${user.id}`, ip });
    tellOwner(db, user.id, "password", ip, now);
    return user;
  });
}

const INVITATION_INVALID = "This invitation link is not valid. It may have expired or been used already. Ask for a new one.";

/** Accept an invitation: the account is created and the link stops working. */
export async function acceptInvitation(db: Db, token: string, input: { name: string; password: string }, now: Date = new Date(), ip: string | null = null): Promise<User> {
  const first = invitationFor(db, token, now);
  if (!first) throw new Error(INVITATION_INVALID);
  // The slow part comes first and writes nothing. A refused password leaves
  // the link as it was.
  const prepared = await prepareUser({ email: first.email, name: input.name, role: first.role, password: input.password });
  // Then, without a pause: the invitation is read again (it may have been
  // revoked, its inviter demoted, or a site of its taken away meanwhile),
  // claimed, and the account made from what it says now.
  return transaction(db, () => {
    const invitation = invitationFor(db, token, now);
    if (!invitation || invitation.email !== prepared.email) throw new Error(INVITATION_INVALID);
    db.prepare("update invitations set accepted_at = ? where id = ?").run(iso(now), invitation.id);
    const user = insertUser(db, { ...prepared, role: invitation.role, title: invitation.title }, JSON.parse(invitation.site_ids) as number[], accessEnd(invitation.access_days, now), now);
    audit(db, { userId: user.id, actor: user.email, action: "invitation.accepted", target: `user:${user.id}`, ip });
    // To the address that was invited: somebody else may have had the link.
    tellOwner(db, user.id, "account", ip, now);
    return user;
  });
}

// ---------------------------------------------------------------------- setup

export const SETUP_MINUTES: number = config.accounts.setupMinutes;

/**
 * First run (§10.3): when there is no account yet, make the one-time setup
 * token and return it, to be printed in the web container's log as a link.
 * Returns null when the instance is already set up. Asking again while a
 * token is still good replaces it: only the newest link works.
 */
export function beginSetup(db: Db, now: Date = new Date()): string | null {
  if (userCount(db) > 0) return null;
  const token = newToken();
  db.prepare("insert into setup_token (id, token_hash, expires_at, used_at) values (1, ?, ?, null) on conflict(id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at, used_at = null").run(sha256(token), iso(new Date(now.getTime() + SETUP_MINUTES * 60_000)));
  return token;
}

export type SetupState = "done" | "pending";

/** `pending`: no account exists yet; only someone with the setup link can make the first. */
export function setupState(db: Db): SetupState {
  return userCount(db) > 0 ? "done" : "pending";
}

export function setupTokenValid(db: Db, token: string | undefined | null, now: Date = new Date()): boolean {
  if (!token || token.length > 200 || userCount(db) > 0) return false;
  const row = db.prepare("select token_hash, expires_at, used_at from setup_token where id = 1").get() as { token_hash: string; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at || row.expires_at <= iso(now)) return false;
  const given = Buffer.from(sha256(token));
  const stored = Buffer.from(row.token_hash);
  return given.length === stored.length && timingSafeEqual(given, stored);
}

/** Create the first admin and destroy the token. */
export async function completeSetup(db: Db, token: string, input: { email: string; name: string; password: string }, now: Date = new Date(), ip: string | null = null): Promise<User> {
  const invalid = "This setup link is not valid. It works once, for 60 minutes. Restart the web container to get a new one.";
  if (!setupTokenValid(db, token, now)) throw new Error(invalid);
  const prepared = await prepareUser({ ...input, role: "superadmin" });
  // Checked again and used in one step: two people with the link cannot
  // both become the admin, and a refused password does not use it up.
  return transaction(db, () => {
    if (!setupTokenValid(db, token, now)) throw new Error(invalid);
    db.prepare("update setup_token set used_at = ? where id = 1").run(iso(now));
    const user = insertUser(db, prepared, [], null, now);
    audit(db, { userId: user.id, actor: user.email, action: "setup.completed", target: `user:${user.id}`, ip });
    return user;
  });
}

// ----------------------------------------------------------- shared reports
// A report on one site, open to anyone who holds its link (design §10.6).

export const SHARED_REPORT_DAYS: number = config.accounts.sharedReportDays;
export const SHARED_REPORTS = ["images", "others"] as const;
export type SharedReportKind = (typeof SHARED_REPORTS)[number];

export interface SharedReport {
  id: number;
  siteId: number;
  report: SharedReportKind;
  by: string;
  createdAt: string;
  expiresAt: string;
}

const SHARED = "select id, site_id as siteId, report, created_by as \"by\", created_at as createdAt, expires_at as expiresAt from shared_reports";

/** Make a link to a report. The token is returned once, to be put in the link; only its hash is kept. */
export function shareReport(db: Db, input: { siteId: number; report: SharedReportKind; by: string }, now: Date = new Date()): { token: string; shared: SharedReport } {
  if (!SHARED_REPORTS.includes(input.report)) throw new Error("There is no such report.");
  if (sitePassword(db, input.siteId)) throw new Error("This site stands behind a password, so its reports cannot be shared by a link: anyone who has the link could read what the password keeps back. Download the report and send that instead.");
  const token = newToken();
  const id = Number(
    db.prepare("insert into shared_reports (token_hash, site_id, report, created_by, created_at, expires_at) values (?, ?, ?, ?, ?, ?)").run(sha256(token), input.siteId, input.report, input.by, iso(now), iso(new Date(now.getTime() + SHARED_REPORT_DAYS * 86_400_000))).lastInsertRowid,
  );
  return { token, shared: { ...(db.prepare(`${SHARED} where id = ?`).get(id) as unknown as SharedReport) } };
}

/** A site's links that still work, newest first. */
export function sharedReports(db: Db, siteId: number, now: Date = new Date()): SharedReport[] {
  return (db.prepare(`${SHARED} where site_id = ? and ended_at is null and expires_at > ? order by id desc`).all(siteId, iso(now)) as unknown as SharedReport[]).map((r) => ({ ...r }));
}

/** What a link opens, if it still works. Who made it is not said: the reader is anyone. */
export function sharedReportFor(db: Db, token: string | undefined | null, now: Date = new Date()): Omit<SharedReport, "by" | "createdAt"> | null {
  if (!token) return null;
  const row = db.prepare("select id, site_id as siteId, report, expires_at as expiresAt from shared_reports where token_hash = ? and ended_at is null and expires_at > ?").get(sha256(token), iso(now)) as Omit<SharedReport, "by" | "createdAt"> | undefined;
  // What stands behind a site's password is not shown to whoever has a link (design §17.4).
  return row && !sitePassword(db, row.siteId) ? { ...row } : null;
}

/** Turn a site's link off. False when it is not that site's, or no longer works. */
export function endSharedReport(db: Db, siteId: number, id: number, now: Date = new Date()): boolean {
  return db.prepare("update shared_reports set ended_at = ? where id = ? and site_id = ? and ended_at is null").run(iso(now), id, siteId).changes > 0;
}

export { addNote, allNotes, carryNoteEntries, carryNotes, noteEntries, exportNotes, NOTE_MAX, NOTE_OUTCOME_WORDS, NOTE_OUTCOMES, noteCounts, notesNotShown, notesOn, siteNotes, verifyNotes } from "./notes.ts";
export type { NewNote, Note, NoteAbout, NoteEntry, NoteOutcome, NotesCheck, NoteSite } from "./notes.ts";
export { archiveServers, ownFileServers, setArchiveServers, setOwnFileServers } from "./file-servers.ts";
export { removeSitePassword, scanPictureIsPublic, sitePassword, sitesWithPassword, SITE_PASSWORD_LONGEST } from "./site-password.ts";
export type { SitePassword } from "./site-password.ts";
export { beginRebuild, buildEnded, buildsLeft, rebuildPlaces, cancelRebuild, rebuildsWaiting, forgetRebuilds, keepRebuild, rebuildHook, rebuildOf, rebuildProject, removeRebuildHook, rebuildsUnderWay, setRebuildHook } from "./rebuilds.ts";
export type { BuildLeft, Rebuild } from "./rebuilds.ts";
export { ownPicture, ownPictureAt, ownPicturesAt, removeOwnPicture, setOwnPicture } from "./own-picture.ts";
export { ownerMailDone, ownerMailDue, pruneOwnerMail, tellOwner } from "./owner-mail.ts";
export type { OwnerMailDue, OwnerMailKind } from "./owner-mail.ts";
export { beginTwoStep, carrySignInState, codeAt, confirmTwoStep, endTwoStep, mustSetUpTwoStep, newBackupCodes, setupOver, signInState, twoStepAddress, twoStepState, useCode } from "./two-step.ts";
