import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { auth, backupDb, openDb, siteScore, siteStatus } from "@a11yblick/db";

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
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const copyOf = async (source: string, file: string) => {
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
    chmodSync(accountsFile, 0o600);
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
    const user = await auth.createUser(db, { email: options.email, name: options.name, role: "admin", password });
    auth.audit(db, { userId: user.id, actor: "command line", action: "user.created", target: `user:${user.id}`, detail: { email: user.email, role: "admin", by: "a11yblick admin create" } });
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
      lines.push(`  Automated WCAG 2.1 AA score: ${score.score === null ? `— (${score.why})` : `${score.score.toFixed(1)} (${score.pagesIncluded} pages)`}`);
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
