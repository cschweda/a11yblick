import config from "../../../a11yblick.config.ts";
import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { auth, backupDb, loadMigrations, openDb, siteScore, siteStatus, workerRunning } from "@a11yblick/db";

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
  const dir = resolve(options.to);
  // A folder made here, and every copy, is for this account of the server alone.
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const copyOf = async (source: string, file: string) => {
    // Closed to others before anything is in it, not after.
    writeFileSync(file, "", { mode: 0o600, flag: "wx" });
    // Opened without migrating: a backup is of the database as it is.
    const db = openDb(source, { migrate: false });
    try {
      await backupDb(db, file);
    } finally {
      db.close();
    }
    // Checked before it is called a backup.
    const copy = openDb(file, { migrate: false });
    try {
      const check = copy.prepare("pragma integrity_check").get() as { integrity_check: string };
      if (check.integrity_check !== "ok") throw new Error(`the copy of ${source} failed its integrity check: ${check.integrity_check}`);
    } finally {
      copy.close();
    }
  };
  const file = join(dir, `a11yblick-${stamp}.db`);
  await copyOf(options.db, file);
  // Accounts, sessions and the audit log are a second database (design
  // §10.1). Its copy sits beside the first, with the same time in its name,
  // and holds password hashes: the folder is the instance's own.
  if (options.accounts && existsSync(options.accounts)) {
    const accountsFile = join(dir, `a11yblick-accounts-${stamp}.db`);
    await copyOf(options.accounts, accountsFile);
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

/** A plain-text account of every site: its score, its last and next scan, what is in progress. */
export function status(options: { db: string }): string {
  if (!existsSync(options.db)) throw new Error(`no database at ${options.db}`);
  const db = openDb(options.db, { migrate: false });
  try {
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
        lines.push(`  in progress: ${c.type} scan ${c.scanId}, ${c.state}, ${c.pagesDone} of ${c.pagesFound} pages${c.pagesPerHour ? `, ${c.pagesPerHour} pages an hour` : ""}${left}${c.pauseReason ? `\n    ${c.pauseReason}` : ""}`);
      }
      if (s.queued) lines.push(`  next in line: ${s.queued.type} scan, asked for by ${s.queued.requestedBy.join(", ")}`);
      if (s.lastProblem) lines.push(`  the last scan to end badly: scan ${s.lastProblem.scanId}, ${s.lastProblem.state}`);
    }
    const unseen = db.prepare("select kind, message, created_at from alerts where seen_at is null order by id desc limit 10").all() as { kind: string; message: string; created_at: string }[];
    if (unseen.length) lines.push("", "Alerts:");
    for (const a of unseen) lines.push(`  ${when(a.created_at)}  ${a.kind}: ${a.message}`);
    return lines.join("\n");
  } finally {
    db.close();
  }
}

const STAMP = /^a11yblick-(\d{8}T\d{6}Z)\.db$/;
const stampNow = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

/** The backups in a folder, newest first, each with the accounts copy taken with it, if there is one. */
export function listBackups(dir: string): { file: string; accounts: string | null; at: Date; size: number }[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => STAMP.exec(name))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => {
      const file = join(dir, m[0]);
      const accounts = join(dir, `a11yblick-accounts-${m[1]}.db`);
      const s = m[1]!;
      const at = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`);
      return { file, accounts: existsSync(accounts) ? accounts : null, at, size: statSync(file).size };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

function checkedCopy(file: string): void {
  if (!existsSync(file)) throw new Error(`no backup at ${file}`);
  const copy = openDb(file, { migrate: false });
  try {
    const check = copy.prepare("pragma integrity_check").get() as { integrity_check: string };
    if (check.integrity_check !== "ok") throw new Error(`${file} fails its integrity check (${check.integrity_check}); it is not restored`);
  } finally {
    copy.close();
  }
}

function putBack(backupFile: string, target: string, stamp: string): string | null {
  mkdirSync(dirname(target), { recursive: true });
  let aside: string | null = null;
  if (existsSync(target)) {
    aside = `${target}.before-restore-${stamp}`;
    renameSync(target, aside);
  }
  // The journal belongs to the database that was there, not to the one coming back.
  for (const suffix of ["-wal", "-shm"]) rmSync(`${target}${suffix}`, { force: true });
  copyFileSync(backupFile, target);
  return aside;
}

/**
 * Put a backup back (design §13.3). The app and the worker must be stopped:
 * a running one would write over it. What was there is kept beside it, with
 * `.before-restore-<time>` on its name, until someone removes it.
 */
export function restore(options: { db: string; from: string; accounts?: string | undefined; accountsFrom?: string | undefined; force?: boolean }): string[] {
  const done: string[] = [];
  checkedCopy(options.from);
  // The accounts copy taken with this backup, unless another was named.
  const m = STAMP.exec(options.from.split("/").pop() ?? "");
  const paired = m ? join(dirname(options.from), `a11yblick-accounts-${m[1]}.db`) : null;
  const accountsFrom = options.accountsFrom ?? (paired && existsSync(paired) ? paired : null);
  if (accountsFrom) checkedCopy(accountsFrom);
  if (existsSync(options.db) && !options.force) {
    const live = openDb(options.db, { migrate: false });
    try {
      if (workerRunning(live, 60)) throw new Error("the worker was running less than a minute ago. Stop the app first (docker compose stop web worker), or pass --force if it is stopped.");
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("the worker was running")) throw error;
      // A database too damaged to read is exactly what a restore is for.
    } finally {
      live.close();
    }
  }
  const stamp = stampNow();
  const aside = putBack(options.from, options.db, stamp);
  done.push(`restored ${options.db} from ${options.from}${aside ? ` (what was there is kept as ${aside})` : ""}`);
  if (accountsFrom && options.accounts) {
    const asideAccounts = putBack(accountsFrom, options.accounts, stamp);
    chmodSync(options.accounts, 0o600);
    // Nothing that was signed in or invited when the backup was taken comes
    // back to life: a session ended since, or an invitation withdrawn since,
    // would otherwise work again.
    const restored = openDb(options.accounts, { migrate: false });
    try {
      restored.exec("delete from sessions");
      restored.prepare("update invitations set revoked_at = ? where accepted_at is null and revoked_at is null").run(new Date().toISOString());
    } finally {
      restored.close();
    }
    done.push(`restored ${options.accounts} from ${accountsFrom}${asideAccounts ? ` (what was there is kept as ${asideAccounts})` : ""}`);
    done.push("Everyone is signed out and open invitations are withdrawn. Accounts are as they were when the backup was taken: anyone disabled, removed, demoted or taken off a site since then has that undone. Check Admin → People before letting people back in.");
  } else if (options.accounts) done.push(`accounts were left as they are: no accounts copy was taken with this backup`);
  return done;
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
  const backups = options.backups ? listBackups(options.backups) : [];
  const newest = backups[0];
  const restoreSteps = newest
    ? `${compose} stop web worker\n      ${compose} run --rm --no-deps web a11yblick restore --from ${newest.file}\n      ${compose} up -d`
    : "there is no backup to restore; take one as soon as the instance runs: ./rebuild.sh takes one before every update";

  // The scan database.
  if (!existsSync(options.db)) out.push({ ok: false, what: `no database at ${options.db}`, fix: `If this is a new instance, start it: it makes the database. Otherwise restore a backup:\n      ${restoreSteps}` });
  else {
    try {
      const db = openDb(options.db, { migrate: false });
      try {
        const integrity = (db.prepare("pragma integrity_check").get() as { integrity_check: string }).integrity_check;
        out.push(integrity === "ok" ? { ok: true, what: `database ${options.db}: intact, ${(statSync(options.db).size / 1048576).toFixed(1)} MB` } : { ok: false, what: `database fails its integrity check: ${integrity}`, fix: `Restore the newest backup:\n      ${restoreSteps}` });
        const known = loadMigrations().length;
        const at = ((db.prepare("select max(version) as v from schema_migrations").get() as { v: number | null }).v ?? 0);
        if (at > known)
          out.push({
            ok: false,
            what: `the database is at migration ${at}; this version of a11yblick knows only up to ${known}`,
            fix: `An update changed the database and was then rolled back. Either run the newer version again (./rebuild.sh), or go back to the backup taken before the update:\n      ${restoreSteps}`,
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
    if (!newest) out.push({ ok: false, what: `no backup in ${options.backups}`, fix: `${compose} exec web a11yblick backup --to /backups --keep 14, and copy the folder off this server on a schedule.` });
    else {
      const days = (now.getTime() - newest.at.getTime()) / 86_400_000;
      const said = `newest backup: ${newest.file} (${days < 1 ? "today" : `${Math.floor(days)} day${Math.floor(days) === 1 ? "" : "s"} old`}, ${(newest.size / 1048576).toFixed(1)} MB${newest.accounts ? ", with accounts" : ", WITHOUT accounts"}); ${backups.length} kept`;
      out.push(days > config.retention.backupStaleDays ? { ok: false, what: said, fix: `Backups are only taken by ./rebuild.sh unless you schedule them. Take one now: ${compose} exec web a11yblick backup --to /backups --keep 14` } : { ok: true, what: said });
    }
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
    fix: newest
      ? `rebuild.sh has already started the previous images. If they do not start either, the update changed the database: put back the backup it took first, with the previous images, then start again.\n      ${restoreSteps.replaceAll(compose, previous + compose)}\n      and return the checkout to the version that was running: git checkout <the commit rebuild.sh named>`
      : "rebuild.sh has already started the previous images. There is no backup here to go back to if they do not start: rebuild.sh takes one before every update once the instance runs.",
  });
  return out;
}

export function doctorText(findings: Finding[]): string {
  const lines: string[] = [];
  for (const f of findings) {
    lines.push(`${f.ok ? (f.fix ? "note   " : "ok     ") : "PROBLEM"}  ${f.what}`);
    if (f.fix) lines.push(`      ${f.fix}`);
  }
  const problems = findings.filter((f) => !f.ok).length;
  lines.push("", problems ? `${problems} thing${problems === 1 ? "" : "s"} to deal with.` : "Nothing to deal with.");
  return lines.join("\n");
}
