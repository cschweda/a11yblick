import config from "../../../a11yblick.config.ts";
import { randomBytes } from "node:crypto";
import { chmodSync, createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { auth, backupDb, checkCopy, loadMigrations, nightlyFolder, nightlyReport, OFFSITE_SETTINGS, offsiteReport, openDb, siteScore, siteStatus, refuseForeign, takeWorkerPlace, workerRunning } from "@a11yblick/db";
import type { WorkerPlace } from "@a11yblick/db";

// Operations commands: what the person who keeps an instance running uses.
// In an installed instance they run inside the web container
// (`docker compose exec web a11yblick <command>`), so the host needs only
// Docker (design §13.1).

export const defaultDb = () => process.env.A11YBLICK_DB ?? "a11yblick.db";

/**
 * A consistent copy of the database, taken with SQLite's backup API while
 * everything keeps running (design §13.3). Prints the file it wrote.
 */
export async function backup(options: { db: string; to: string; keep?: number; accounts?: string | undefined }): Promise<string> {
  if (!existsSync(options.db)) throw new Error(`no database at ${options.db}`);
  // The worker can write the folder this file is in. A link there could lead
  // to the accounts, and their copy would go by a scan backup's name.
  if (!lstatSync(options.db).isFile()) throw new Error(`${options.db} is not a plain file. Nothing was copied. Find out what put it there before anything else.`);
  const dir = resolve(options.to);
  // A folder made here, and every copy, is for this account of the server alone.
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  // Under another name until it is checked: a run cut short leaves nothing that looks like a backup.
  const copyOf = async (source: string, name: string, kind: "scan" | "accounts") => {
    const file = `${name}.partial`;
    // Closed to others before anything is in it, not after.
    writeFileSync(file, "", { mode: 0o600, flag: "wx" });
    // Opened without migrating: a backup is of the database as it is.
    const db = openDb(source, { migrate: false });
    try {
      await backupDb(db, file);
    } finally {
      db.close();
    }
    // Checked before it is called a backup, and checked to be what it is called.
    try {
      checkCopy(file, kind);
    } catch (error) {
      throw new Error(`the copy of ${source} is no backup: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const file = join(dir, `a11yblick-${stamp}.db`);
  // Accounts, sessions and the audit log are a second database (design
  // §10.1). Its copy sits beside the first, with the same time in its name,
  // and holds password hashes: the folder is the instance's own.
  const accountsFile = options.accounts && existsSync(options.accounts) ? join(dir, `a11yblick-accounts-${stamp}.db`) : null;
  try {
    await copyOf(options.db, file, "scan");
    if (accountsFile) await copyOf(options.accounts!, accountsFile, "accounts");
    // The accounts first: a scan copy with its name is one that is whole.
    if (accountsFile) renameSync(`${accountsFile}.partial`, accountsFile);
    renameSync(`${file}.partial`, file);
  } finally {
    for (const name of [file, ...(accountsFile ? [accountsFile] : [])]) discard(`${name}.partial`);
  }
  if (options.keep && options.keep > 0) {
    for (const pattern of [/^a11yblick-\d{8}T\d{6}Z\.db$/, /^a11yblick-accounts-\d{8}T\d{6}Z\.db$/]) {
      const old = readdirSync(dir)
        .filter((name) => pattern.test(name))
        .sort()
        .reverse()
        .slice(options.keep);
      for (const name of old) rmSync(join(dir, name));
    }
  }
  return file;
}

/**
 * Make an admin account from the command line: the way back in when the
 * setup link was missed or every admin is locked out (design §10.3). It
 * needs a shell on the server, which is the proof of who is asking. The
 * password is made here and shown once.
 */
export async function createAdmin(options: { accounts: string; email: string; name: string }): Promise<{ email: string; password: string }> {
  const db = auth.openAuthDb(options.accounts);
  try {
    const password = randomBytes(18).toString("base64url");
    const user = await auth.createUser(db, { email: options.email, name: options.name, role: "superadmin", password });
    auth.audit(db, { userId: user.id, actor: "command line", action: "user.created", target: `user:${user.id}`, detail: { email: user.email, role: "superadmin", by: "a11yblick admin create" } });
    return { email: user.email, password };
  } finally {
    db.close();
  }
}

/** For a superadmin who has forgotten the password, with nobody else to make the link. */
export function passwordLink(options: { accounts: string; email: string; env?: NodeJS.ProcessEnv }): string {
  if (!existsSync(options.accounts)) throw new Error(`no accounts database at ${options.accounts}`);
  const env = options.env ?? process.env;
  const base = (env.A11YBLICK_URL ?? (env.A11YBLICK_DOMAIN ? `https://${env.A11YBLICK_DOMAIN}` : "")).replace(/\/$/, "");
  const db = auth.openAuthDb(options.accounts);
  try {
    const user = auth.listUsers(db).find((u) => u.email === options.email.trim().toLowerCase());
    if (!user) throw new Error(`There is no account for ${options.email}.`);
    const { token } = auth.resetLink(db, { userId: user.id, by: null });
    auth.audit(db, { actor: "command line", action: "user.password-link", target: `user:${user.id}`, detail: { email: user.email, by: "a11yblick admin reset-password" } });
    return `Open this link to choose a new password for ${user.email}. It works once, for ${auth.RESET_HOURS} hours, and cancels any earlier one:\n\n  ${base || "<the address of the app>"}/reset/${token}\n${user.two_step ? "\nTwo-step sign-in stays on: a code from the app, or a backup code, is still asked for." : ""}`;
  } finally {
    db.close();
  }
}

/** For someone who has lost the phone and the backup codes. Whoever can run this can already read the database. */
export function twoStepOff(options: { accounts: string; email: string }): string {
  if (!existsSync(options.accounts)) throw new Error(`no accounts database at ${options.accounts}`);
  const db = auth.openAuthDb(options.accounts);
  try {
    const user = auth.listUsers(db).find((u) => u.email === options.email.trim().toLowerCase());
    if (!user) throw new Error(`There is no account for ${options.email}.`);
    if (!auth.endTwoStep(db, user.id)) return `Two-step sign-in was not on for ${user.email}. Nothing was changed.`;
    auth.endAllSessions(db, user.id);
    auth.audit(db, { actor: "command line", action: "user.two-step-off", target: `user:${user.id}`, detail: { email: user.email, by: "a11yblick admin two-step-off" } });
    return `Two-step sign-in is off for ${user.email}, and every session of theirs has ended. It is required, so nothing but their own account page opens until they have set it up again there, within ${config.accounts.twoStep.setupHours} hours.`;
  } finally {
    db.close();
  }
}

/**
 * One line for a terminal. Names, addresses and messages in the database can
 * come from a scanned page, and control characters would let them move the
 * cursor, recolour the screen or write a line of their own.
 */
const line = (value: string) => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ");

/** A plain-text account of every site: its score, its last and next scan, what is in progress. */
export function status(options: { db: string }): string {
  if (!existsSync(options.db)) throw new Error(`no database at ${options.db}`);
  const db = openDb(options.db, { migrate: false });
  try {
    try {
      refuseForeign(db);
    } catch (error) {
      throw new Error(line(`${options.db} was not read: ${error instanceof Error ? error.message : String(error)}. Run a11yblick doctor.`));
    }
    const lines: string[] = [];
    const worker = db.prepare("select heartbeat_at, info from worker_state where id = 1").get() as { heartbeat_at: string; info: string } | undefined;
    const age = worker ? Math.round((Date.now() - new Date(worker.heartbeat_at).getTime()) / 1000) : null;
    lines.push(worker ? `Worker: last heard from ${age} s ago${age !== null && age > 60 ? " (NOT RUNNING?)" : ""}` : "Worker: has never run against this database");
    lines.push(`Database: ${options.db}, ${(statSync(options.db).size / 1024 / 1024).toFixed(1)} MB`);
    const sites = db.prepare("select id, name, base_url from sites order by name").all() as { id: number; name: string; base_url: string }[];
    if (sites.length === 0) lines.push("No sites yet.");
    const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : "never");
    for (const site of sites) {
      const s = siteStatus(db, site.id);
      const score = siteScore(db, site.id);
      lines.push("", `${site.name}  ${site.base_url}`);
      lines.push(`  Automated WCAG 2.1 AA score: ${score.score === null ? `— (${score.why})` : `${score.score.toFixed(1)} (${score.pagesIncluded} pages)${score.provisional ? ` PROVISIONAL: ${score.pagesNotRead} more could not be read` : ""}${score.pagesSetAside ? `; ${score.pagesSetAside} set aside by an admin` : ""}`}`);
      lines.push(`  last scanned: ${s.lastScan ? `${when(s.lastScan.finishedAt)} (${s.lastScan.type}, ${s.lastScan.pages} pages)` : "never"}`);
      lines.push(`  next scheduled scan: ${s.nextScheduled ? `${when(s.nextScheduled.at)} (${s.nextScheduled.type})` : "no schedule"}`);
      if (s.current) {
        const c = s.current;
        const left = c.secondsLeft === null ? "" : `, about ${Math.max(1, Math.round(c.secondsLeft / 60))} min left`;
        lines.push(`  in progress: ${c.type} scan ${c.scanId}, ${c.state}, ${c.pagesDone} of ${c.pagesFound} pages${c.pagesPerHour ? `, ${c.pagesPerHour} pages an hour` : ""}${left}`);
        if (c.pauseReason) lines.push(`    ${c.pauseReason}`);
      }
      if (s.queued) lines.push(`  next in line: ${s.queued.type} scan, asked for by ${s.queued.requestedBy.join(", ")}`);
      if (s.lastProblem) lines.push(`  the last scan to end badly: scan ${s.lastProblem.scanId}, ${s.lastProblem.state}`);
    }
    const unseen = db.prepare("select kind, message, created_at from alerts where seen_at is null order by id desc limit 10").all() as { kind: string; message: string; created_at: string }[];
    if (unseen.length) lines.push("", "Alerts:");
    for (const a of unseen) lines.push(`  ${when(a.created_at)}  ${a.kind}: ${a.message}`);
    return lines.map(line).join("\n");
  } finally {
    db.close();
  }
}

/** A backup's name: plain when `backup --to` took it, `.gz` when the nightly run did. */
const STAMP = /^a11yblick-(\d{8}T\d{6}Z)\.db(\.gz)?$/;
const stampNow = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

/** The backups in a folder, newest first, each with the accounts copy taken with it, if there is one. */
export function listBackups(dir: string): { file: string; accounts: string | null; at: Date; size: number }[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => STAMP.exec(name))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => {
      const file = join(dir, m[0]);
      const accounts = join(dir, `a11yblick-accounts-${m[1]}.db${m[2] ?? ""}`);
      const s = m[1]!;
      const at = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`);
      return { file, accounts: existsSync(accounts) ? accounts : null, at, size: statSync(file).size };
    })
    // An empty one is what an older version left when it was cut short.
    .filter((b) => b.size > 0)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

/**
 * The backup as a plain database beside the one it will replace, checked. On
 * the same disk, so that putting it in place is a change of name; not in /tmp,
 * which in the container is memory.
 */
async function ready(file: string, target: string, kind: "scan" | "accounts"): Promise<string> {
  if (!existsSync(file)) throw new Error(`no backup at ${file}`);
  mkdirSync(dirname(target), { recursive: true });
  const plain = `${target}.restoring`;
  discard(plain);
  try {
    writeFileSync(plain, "", { mode: 0o600, flag: "wx" });
    await (file.endsWith(".gz") ? pipeline(createReadStream(file), createGunzip(), createWriteStream(plain)) : pipeline(createReadStream(file), createWriteStream(plain)));
    checkCopy(plain, kind);
  } catch (error) {
    discard(plain);
    throw new Error(`${file} cannot be read; nothing was restored: ${error instanceof Error ? error.message : String(error)}`);
  }
  return plain;
}

function discard(plain: string): void {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(`${plain}${suffix}`, { force: true, recursive: true });
}

function putBack(plain: string, target: string, stamp: string): string | null {
  let aside: string | null = null;
  // The journal belongs to the database that was there, not to the one coming
  // back. It goes with it; and whatever else stands under those names (the
  // worker can write here) is out of the way before anything is replaced.
  const sides = ["-wal", "-shm", "-journal"];
  if (lstatSync(target, { throwIfNoEntry: false })) {
    aside = `${target}.before-restore-${stamp}`;
    for (const suffix of sides) if (lstatSync(`${target}${suffix}`, { throwIfNoEntry: false })?.isFile()) renameSync(`${target}${suffix}`, `${aside}${suffix}`);
  }
  for (const suffix of sides) rmSync(`${target}${suffix}`, { force: true, recursive: true });
  if (aside) renameSync(target, aside);
  renameSync(plain, target);
  discard(plain);
  return aside;
}

/**
 * Whether another program has this database open, however idle: SQLite gives
 * up its journal only to one that has the file to itself. A file that is
 * missing, or too damaged to say, is not in use.
 */
function inUse(file: string): boolean {
  if (!existsSync(file)) return false;
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(file, { timeout: 0 });
    db.exec("pragma journal_mode = delete");
    return false;
  } catch (error) {
    return error instanceof Error && /locked|busy/i.test(error.message);
  } finally {
    db?.close();
  }
}

/**
 * Put a backup back (design §13.3). The app and the worker must be stopped:
 * a running one would write over it. What was there is kept beside it, with
 * `.before-restore-<time>` on its name, until someone removes it.
 */
export async function restore(options: RestoreOptions): Promise<string[]> {
  // A worker that says nothing can still be alive, and would go on writing into the file that was put aside: the lock tells.
  let place: WorkerPlace | null = null;
  if (existsSync(options.from) && existsSync(options.db)) {
    try {
      place = takeWorkerPlace(options.db);
    } catch (error) {
      if (!options.force) throw error;
    }
    if (!place && !options.force) throw new Error("the worker still holds this database, even if it has said nothing for a while. Stop the app first (docker compose stop web worker).");
  }
  try {
    return await restoreFiles(options);
  } finally {
    place?.leave();
  }
}

type RestoreOptions = { db: string; from: string; accounts?: string | undefined; accountsFrom?: string | undefined; force?: boolean };

async function restoreFiles(options: RestoreOptions): Promise<string[]> {
  const done: string[] = [];
  if (!existsSync(options.from)) throw new Error(`no backup at ${options.from}`);
  // The accounts copy taken with this backup, unless another was named.
  const m = STAMP.exec(basename(options.from));
  const paired = m ? join(dirname(options.from), `a11yblick-accounts-${m[1]}.db${m[2] ?? ""}`) : null;
  const accountsFrom = options.accountsFrom ?? (paired && existsSync(paired) ? paired : null);
  if (existsSync(options.db) && !options.force) {
    let live: ReturnType<typeof openDb> | null = null;
    try {
      live = openDb(options.db, { migrate: false });
      refuseForeign(live); // then its word about the worker is worth nothing, and it is as good as damaged
      if (workerRunning(live, 60)) throw new Error("the worker was running less than a minute ago. Stop the app first (docker compose stop web worker), or pass --force if it is stopped.");
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("the worker was running")) throw error;
      // A database too damaged to read is exactly what a restore is for.
    } finally {
      live?.close();
    }
  }
  if (accountsFrom && options.accounts && !options.force && inUse(options.accounts)) throw new Error("the accounts database is in use, so what is written to it now would be lost. Stop the app first (docker compose stop web worker), or pass --force if it is stopped.");
  // Both are unpacked and checked before either is touched.
  const plain = await ready(options.from, options.db, "scan");
  let plainAccounts: string | null = null;
  try {
    if (accountsFrom && options.accounts) plainAccounts = await ready(accountsFrom, options.accounts, "accounts");
  } catch (error) {
    discard(plain);
    throw error;
  }
  // Notes are kept for good: those written since the backup are read now and put back after it.
  let notes: auth.Note[] = [];
  let logged: auth.NoteEntry[] = [];
  let sound = true;
  let unread = false;
  // Codes used since the backup must not work again, and a password changed since is said to be the old one again.
  // Null until it has been read: then no backup code is trusted.
  let steps: auth.SignInState[] | null = null;
  const none = Boolean(plainAccounts && options.accounts && !existsSync(options.accounts));
  if (plainAccounts && options.accounts && existsSync(options.accounts)) {
    try {
      const live = openDb(options.accounts, { migrate: false });
      try {
        if (live.prepare("select 1 from sqlite_master where name = 'notes'").get()) {
          notes = auth.allNotes(live);
          logged = auth.noteEntries(live);
          sound = auth.verifyNotes(live).ok;
        }
      } finally {
        live.close();
      }
    } catch {
      unread = true;
    }
    // Read apart from the notes, so that trouble with the one does not lose the other.
    try {
      const live = openDb(options.accounts, { migrate: false });
      try {
        steps = auth.signInState(live);
      } finally {
        live.close();
      }
    } catch {
      steps = null;
    }
  }
  const stamp = stampNow();
  const aside = putBack(plain, options.db, stamp);
  done.push(`restored ${options.db} from ${options.from}${aside ? ` (what was there is kept as ${aside})` : ""}`);
  if (plainAccounts && options.accounts) {
    const asideAccounts = putBack(plainAccounts, options.accounts, stamp);
    chmodSync(options.accounts, 0o600);
    // Nothing that was signed in or invited when the backup was taken comes
    // back to life: a session ended since, or an invitation withdrawn since,
    // would otherwise work again.
    // A backup from before 1.0.40 has nowhere to put a note until it is brought up to date.
    const restored = notes.length || logged.length ? auth.openAuthDb(options.accounts) : openDb(options.accounts, { migrate: false });
    try {
      const where = asideAccounts ? ` They are in ${asideAccounts}: keep that file.` : "";
      try {
        const carried = auth.carryNotes(notes, restored);
        if (carried) done.push(`${carried} note${carried === 1 ? "" : "s"} written since the backup ${carried === 1 ? "was" : "were"} kept.`);
      } catch (error) {
        done.push(`NOTES NOT CARRIED OVER: ${error instanceof Error ? error.message : String(error)}.${where}`);
      }
      // The log went back with the backup. What it said of notes since then is put back as it was written, and nothing is
      // vouched for anew: one changed or taken away before this restore is missed after it too.
      auth.carryNoteEntries(logged, restored);
      if (!sound) done.push(`NOTES CHANGED BEFORE THIS RESTORE: the notes in the database that was replaced were not all as they were written, or some were missing. The doctor command names them.${where}`);
      if (unread) done.push(`NOTES NOT CARRIED OVER: the accounts database that was replaced could not be read. Any notes written since the backup are missing here.${where}`);
      if (none) done.push(`There was no accounts database at ${options.accounts} to read notes from. Any notes written after this backup was taken are missing here: look for them in a newer backup before anyone adds another.`);
      restored.exec("delete from sessions");
      const older = auth.carrySignInState(steps, restored);
      const remake = "Make each of them a link for a new password: a11yblick admin reset-password --email <address>.";
      if (older.passwords.length) done.push(`OLD PASSWORDS: ${older.passwords.join(", ")}. Each was changed after the backup was taken, and the one from before works again. ${remake}`);
      if (older.ended.length) done.push(`ENDED PASSWORDS: ${older.ended.join(", ")}. Each was ended after the backup was taken, because codes were guessed after it. It stays ended. ${remake}`);
      if (older.phones.length) done.push(`OLD TWO-STEP SIGN-IN: ${older.phones.join(", ")}. It was turned off after the backup was taken, and the phone from before works again. If a phone was lost, turn it off: a11yblick admin two-step-off --email <address>.`);
      if (!steps) done.push(`The accounts that were replaced could not be read, so it is not known whose password was changed since the backup, nor which backup codes were used. No backup code works any more: each person makes new ones under Your account. Where a password was changed because someone else knew it, change it again. ${remake}`);
      restored.prepare("update invitations set revoked_at = ? where accepted_at is null and revoked_at is null").run(new Date().toISOString());
      // A backup from before 1.0.39 has no such links.
      if (restored.prepare("select 1 from sqlite_master where name = 'password_resets'").get()) restored.prepare("update password_resets set ended_at = ? where ended_at is null").run(new Date().toISOString());
      const links = !restored.prepare("select 1 from sqlite_master where name = 'shared_reports'").get() ? 0 : Number(restored.prepare("update shared_reports set ended_at = ? where ended_at is null").run(new Date().toISOString()).changes);
      if (links) done.push(`${links} link${links === 1 ? "" : "s"} to a shared report ${links === 1 ? "was" : "were"} turned off, as ${links === 1 ? "it" : "any of them"} may have been turned off since the backup. Make new ones on the site's own screens, and send them again.`);
      if (auth.publicSettings(restored).enabled) {
        auth.setPublicSettings(restored, { enabled: false });
        done.push("The public summary was on when the backup was taken. It is off now, as it may have been turned off since: turn it on again under Admin → Public summary if it should be. First check, in each site’s settings, whether the names of its files may be public: that setting is as it was when the backup was taken.");
      }
    } finally {
      restored.close();
    }
    done.push(`restored ${options.accounts} from ${accountsFrom}${asideAccounts ? ` (what was there is kept as ${asideAccounts})` : ""}`);
    done.push("Everyone is signed out and open invitations are withdrawn. Accounts are as they were when the backup was taken: anyone disabled, removed, demoted or taken off a site since then has that undone, and so have a password changed and two-step sign-in turned off since. A phone connected since stays connected. Check Admin → People before letting people back in.");
  } else if (options.accounts) done.push(`accounts were left as they are: no accounts copy was taken with this backup`);
  return done;
}

/** Every note there is, of deleted sites too, as CSV (design §10.7). It changes nothing. */
export function* notesCsv(accounts: string): Generator<string> {
  if (!existsSync(accounts)) throw new Error(`no accounts database at ${accounts}`);
  const db = openDb(accounts, { migrate: false });
  try {
    yield* auth.exportNotes(db.prepare("select 1 from sqlite_master where name = 'notes'").get() ? auth.allNotes(db) : [], "all sites").lines;
  } finally {
    db.close();
  }
}

export interface Finding {
  ok: boolean;
  what: string;
  /** what to do about it */
  fix?: string;
}

/**
 * Look the instance over and say, for each thing, whether it is in order and
 * what to do if it is not (design §13.2). It changes nothing.
 */
export function doctor(options: { db: string; accounts?: string | undefined; backups?: string | undefined; now?: Date }): Finding[] {
  const now = options.now ?? new Date();
  const out: Finding[] = [];
  const compose = "docker compose --project-directory deploy -f deploy/$A11YBLICK_COMPOSE";
  const beforeUpdates = options.backups ? listBackups(options.backups) : [];
  const nightly = options.backups ? listBackups(nightlyFolder(options.backups)) : [];
  const [newest] = [...beforeUpdates, ...nightly].sort((a, b) => b.at.getTime() - a.at.getTime());
  const stepsWith = (backup: { file: string } | undefined) =>
    backup
      ? `${compose} stop web worker\n      ${compose} run --rm --no-deps web a11yblick restore --from ${backup.file}\n      ${compose} up -d`
      : "there is no backup to restore; take one as soon as the instance runs: ./rebuild.sh takes one before every update";
  const restoreSteps = stepsWith(newest);
  // What goes back past an update is the copy taken before it, not last night's.
  const beforeUpdate = beforeUpdates[0] ?? newest;

  // The scan database.
  if (!existsSync(options.db)) out.push({ ok: false, what: `no database at ${options.db}`, fix: `If this is a new instance, start it: it makes the database. Otherwise restore a backup:\n      ${restoreSteps}` });
  else {
    try {
      const db = openDb(options.db, { migrate: false });
      try {
        refuseForeign(db);
        const integrity = (db.prepare("pragma integrity_check").get() as { integrity_check: string }).integrity_check;
        out.push(integrity === "ok" ? { ok: true, what: `database ${options.db}: intact, ${(statSync(options.db).size / 1048576).toFixed(1)} MB` } : { ok: false, what: `database fails its integrity check: ${integrity}`, fix: `Restore the newest backup:\n      ${restoreSteps}` });
        const known = loadMigrations().length;
        const at = ((db.prepare("select max(version) as v from schema_migrations").get() as { v: number | null }).v ?? 0);
        if (at > known)
          out.push({
            ok: false,
            what: `the database is at migration ${at}; this version of a11yblick knows only up to ${known}`,
            fix: `An update changed the database and was then rolled back. Either run the newer version again (./rebuild.sh), or go back to the backup taken before the update:\n      ${stepsWith(beforeUpdate)}`,
          });
        else if (at < known) out.push({ ok: true, what: `migrations ${at + 1} to ${known} are waiting; they run when the web container starts` });
        else out.push({ ok: true, what: `database is at migration ${at}, as this version expects` });

        const worker = db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined;
        const age = worker ? Math.round((now.getTime() - new Date(worker.heartbeat_at).getTime()) / 1000) : null;
        if (age === null) out.push({ ok: false, what: "the worker has never run against this database", fix: `${compose} up -d worker; then ${compose} logs worker` });
        else if (age > 90) out.push({ ok: false, what: `the worker last reported ${Math.round(age / 60)} minutes ago`, fix: `${compose} ps; ${compose} logs --tail 50 worker. It refuses to start without the egress proxy and Chromium's sandbox, and says so in its log.` });
        else out.push({ ok: true, what: "the worker is running" });

        const stuck = db.prepare("select id, site_id, state from scans where state in ('stalled', 'paused')").all() as { id: number; site_id: number; state: string }[];
        for (const scan of stuck)
          out.push({ ok: false, what: `scan ${scan.id} of site ${scan.site_id} is ${scan.state}`, fix: scan.state === "paused" ? "The site was blocking the scanner. Ask for the scanner's address to be allowed, then press Resume on the site's page; or cancel the scan there." : "It resumes by itself when the worker is running. If the worker is running and it stays stalled, cancel it on the site's page and request a new one." });
        const alerts = (db.prepare("select count(*) as n from alerts where seen_at is null").get() as { n: number }).n;
        out.push(alerts ? { ok: false, what: `${alerts} alert${alerts === 1 ? "" : "s"} nobody has looked at`, fix: "Admin → System in the app lists them; `a11yblick status` prints the latest." } : { ok: true, what: "no unread alerts" });
      } finally {
        db.close();
      }
    } catch (error) {
      out.push({ ok: false, what: `the database cannot be read: ${error instanceof Error ? error.message : String(error)}`, fix: `Restore the newest backup:\n      ${restoreSteps}` });
    }
  }

  // Accounts.
  if (options.accounts) {
    if (!existsSync(options.accounts)) out.push({ ok: true, what: "no accounts yet: the web container prints a one-time setup link in its log when it starts" });
    else {
      try {
        const accounts = openDb(options.accounts, { migrate: false });
        try {
          const admins = (accounts.prepare("select count(*) as n from users where role = 'admin' and superadmin = 1 and disabled_at is null").get() as { n: number }).n;
          const anyone = (accounts.prepare("select count(*) as n from users").get() as { n: number }).n;
          if (!anyone) out.push({ ok: true, what: "no accounts yet: the web container prints a one-time setup link in its log when it starts", fix: `${compose} logs web | grep -A4 "no accounts yet"   (restart web for a new link if the hour has passed)` });
          else out.push(admins ? { ok: true, what: `${admins} admin account${admins === 1 ? "" : "s"}` } : { ok: false, what: "nobody can administer the instance: there is no enabled admin account", fix: `${compose} exec web a11yblick admin create --email <address> --name "<name>"` });
          if (admins && accounts.prepare("select 1 from sqlite_master where name = 'two_step'").get()) {
            const of = accounts.prepare("select count(*) as n, coalesce(sum(id not in (select user_id from two_step where confirmed_at is not null)), 0) as without from users where disabled_at is null").get() as { n: number; without: number };
            out.push({ ok: true, what: of.without ? `${of.without} of ${of.n} account${of.n === 1 ? "" : "s"} still to set up two-step sign-in: nothing but their own account page opens until then` : `${of.n === 1 ? "the one account has" : `all ${of.n} accounts have`} two-step sign-in` });
          }
          if (accounts.prepare("select 1 from sqlite_master where name = 'notes'").get()) {
            const kept = auth.verifyNotes(accounts);
            const named = (list: number[]) => `${list.length === 1 ? "note" : "notes"} ${list.slice(0, 20).join(", ")}${list.length > 20 ? ` and ${list.length - 20} more` : ""} ${list.length === 1 ? "is" : "are"}`;
            const compare = "Compare them with those in an earlier backup: a11yblick notes prints every note of the database A11YBLICK_ACCOUNTS_DB names.";
            if (kept.wrong.length) out.push({ ok: false, what: `the notes have been changed from outside the app: ${named(kept.wrong)} not as written, or one before is missing`, fix: compare });
            if (kept.missing.length) out.push({ ok: false, what: `the audit log says that notes were added which are not here as they were: ${named(kept.missing)} missing or changed`, fix: compare });
            if (!kept.guarded) out.push({ ok: false, what: "the rules by which the accounts database refuses to change or delete a note are missing or altered", fix: `Somebody has changed the database from outside the app. Restore a backup from before that:\n      ${restoreSteps}` });
            if (!kept.ok) {
              // said above
            }
            else if (kept.notes) out.push({ ok: true, what: `${kept.notes} note${kept.notes === 1 ? "" : "s"}, each as it was written` });
          }
        } finally {
          accounts.close();
        }
      } catch (error) {
        out.push({ ok: false, what: `the accounts database cannot be read: ${error instanceof Error ? error.message : String(error)}`, fix: `Restore it with the newest backup:\n      ${restoreSteps}` });
      }
    }
  }

  // Backups.
  if (options.backups) {
    const size = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
    const age = (at: Date) => {
      const days = Math.floor((now.getTime() - at.getTime()) / 86_400_000);
      return days < 1 ? "less than a day old" : `${days} day${days === 1 ? "" : "s"} old`;
    };
    const report = nightlyReport(nightlyFolder(options.backups), now);
    const why = report.failure ? `; the last try, at ${report.failure.at}, failed: ${report.failure.reason}` : "";
    const byHand = `The web app takes it by itself every night and tries again after a failure; ${compose} logs web | grep backup says how that went. Take one now: ${compose} exec web a11yblick backup --nightly`;
    const last = nightly[0];
    if (!last) out.push({ ok: false, what: `no nightly backup yet${why}`, fix: byHand });
    else {
      const said = `nightly backup: ${last.file} (${age(last.at)}, ${size(last.size)}${last.accounts ? ", with accounts" : ", WITHOUT accounts"}); ${nightly.length} kept${why}`;
      out.push(report.state === "ok" ? { ok: true, what: said } : { ok: false, what: said, fix: byHand });
    }
    if (OFFSITE_SETTINGS.some((name) => process.env[name]?.trim())) {
      const there = offsiteReport(nightlyFolder(options.backups), now);
      const said = `off-site copy: ${there.last ? `${there.last.file} (sent ${there.last.finishedAt}, ${size(there.last.bytes)}); ${there.last.kept} kept there` : "none yet"}${there.failure ? `; the last try, at ${there.failure.at}, failed: ${there.failure.reason}` : ""}`;
      out.push(there.state === "ok" || there.state === "none" ? { ok: true, what: said } : { ok: false, what: said, fix: `The web app sends one every week and tries again after a failure. Send one now: ${compose} exec web a11yblick backup --offsite` });
    } else out.push({ ok: true, what: "no off-site copy is set up: these backups are on the server they protect", fix: "Unless your provider backs up the whole server, set one up: ./deploy/offsite.sh (docs/operations.md, section 2)" });
    if (beforeUpdates[0]) out.push({ ok: true, what: `backup before the last update: ${beforeUpdates[0].file} (${age(beforeUpdates[0].at)}, ${size(beforeUpdates[0].size)}${beforeUpdates[0].accounts ? ", with accounts" : ", WITHOUT accounts"}); ${beforeUpdates.length} kept` });
  }

  // Room.
  try {
    const fs = statfsSync(dirname(resolve(options.db)));
    const free = (Number(fs.bavail) * Number(fs.bsize)) / 1073741824;
    out.push(free < 2 ? { ok: false, what: `${free.toFixed(1)} GB free where the database lives`, fix: "A rebuild needs about 4 GB. Remove old images (docker image prune) and old backups; lower A11YBLICK_KEEP_SCANS if the database itself is large." } : { ok: true, what: `${free.toFixed(1)} GB free where the database lives` });
  } catch {
    // Not every filesystem answers; nothing to report then.
  }

  // Always printed: how to get back from an update that went wrong.
  const previous = "A11YBLICK_TAG=previous ";
  out.push({
    ok: true,
    what: "if an update went wrong (./rebuild.sh said the new version did not come up)",
    fix: beforeUpdate
      ? `rebuild.sh has already started the previous images. If they do not start either, the update changed the database: put back the backup it took first, with the previous images, then start again.\n      ${stepsWith(beforeUpdate).replaceAll(compose, previous + compose)}\n      and return the checkout to the version that was running: git checkout <the commit rebuild.sh named>`
      : "rebuild.sh has already started the previous images. There is no backup here to go back to if they do not start: rebuild.sh takes one before every update once the instance runs.",
  });
  return out;
}

export function doctorText(findings: Finding[]): string {
  const lines: string[] = [];
  for (const f of findings) {
    lines.push(`${f.ok ? (f.fix ? "note   " : "ok     ") : "PROBLEM"}  ${line(f.what)}`);
    if (f.fix) lines.push(...`      ${f.fix}`.split("\n").map(line));
  }
  const problems = findings.filter((f) => !f.ok).length;
  lines.push("", problems ? `${problems} thing${problems === 1 ? "" : "s"} to deal with.` : "Nothing to deal with.");
  return lines.join("\n");
}
