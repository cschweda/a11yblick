import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { auth, backupDb, createSite, nightlyDue, nightlyFiles, nightlyReport, noteNightlyFailure, openDb, takeNightly } from "../src/index.ts";

// The nightly backup (design §13.3): what is copied, what is checked before
// it is called a backup, what is kept, and when the next one is due.

const { hour, minute, staleHours, retryMinutes } = config.retention.nightly;
let dir: string;
let db: string;
let accounts: string;
let to: string;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "a11yblick-nightly-"));
  db = join(dir, "a11yblick.db");
  accounts = join(dir, "accounts.db");
  to = join(dir, "backups", "nightly");
  const scans = openDb(db);
  createSite(scans, { name: "Site A", baseUrl: "https://a.example.org/" });
  scans.close();
  const people = auth.openAuthDb(accounts);
  await auth.createUser(people, { email: "ada@example.org", name: "Ada", role: "superadmin", password: "orchard kettle violin 41 meadow" });
  people.close();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const take = (options: { keep?: number; now?: Date } = {}) => takeNightly({ db, accounts, to, ...options });
const day = (n: number) => new Date(2026, 0, n, hour, minute, 5);
/** What is in a compressed copy, read as a database. */
function within<T>(file: string, read: (copy: DatabaseSync) => T): T {
  const plain = join(dir, "opened.db");
  writeFileSync(plain, gunzipSync(readFileSync(file)));
  const copy = new DatabaseSync(plain);
  try {
    return read(copy);
  } finally {
    copy.close();
    for (const end of ["", "-wal", "-shm"]) rmSync(`${plain}${end}`, { force: true });
  }
}

describe("a copy of a database that is being written to", () => {
  it("is finished although another process never stops writing", async () => {
    const file = join(dir, "busy.db");
    const busy = new DatabaseSync(file);
    busy.exec("pragma journal_mode = wal; create table filler (id integer primary key, b blob); create table beat (at integer); insert into beat values (0)");
    busy.exec("begin");
    const add = busy.prepare("insert into filler (b) values (randomblob(4000))");
    for (let i = 0; i < 12_000; i++) add.run();
    busy.exec("commit");
    const writer = spawn(process.execPath, ["-e", `const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(${JSON.stringify(file)}); d.exec("pragma busy_timeout = 5000"); const s = d.prepare("update beat set at = at + 1"); setInterval(() => s.run(), 2); setTimeout(() => process.exit(), 30000)`], { stdio: "ignore" });
    try {
      const beat = () => (busy.prepare("select at from beat").get() as { at: number }).at;
      while (beat() < 3) await new Promise((done) => setTimeout(done, 20));
      const finished = await Promise.race([backupDb(busy, join(dir, "copy.db")).then(() => "finished"), new Promise((done) => setTimeout(() => done("still starting over"), 8000))]);
      expect(finished).toBe("finished");
      // And the connection is as it was: it is not left inside a transaction.
      expect(busy.isTransaction).toBe(false);
    } finally {
      writer.kill();
    }
  }, 30_000);
});

describe("the nightly backup", () => {
  it("copies both databases, compressed, and says what the copy holds", async () => {
    const made = await take();
    expect(made.holds).toEqual({ sites: 1, scans: 0, pages: 0, ledgerEntries: 0, accounts: 1 });
    expect(within(join(to, made.file), (copy) => copy.prepare("select name from sites").all().map((r) => r.name))).toEqual(["Site A"]);
    expect(within(join(to, made.accountsFile!), (copy) => copy.prepare("select email from users").all().map((r) => r.email))).toEqual(["ada@example.org"]);
    expect(made.bytes).toBe(statSync(join(to, made.file)).size + statSync(join(to, made.accountsFile!)).size);
  });

  it("holds what was committed a moment ago and is still only in the journal", async () => {
    const open = openDb(db);
    open.exec("pragma wal_autocheckpoint = 0");
    createSite(open, { name: "Site B", baseUrl: "https://b.example.org/" });
    const made = await take();
    open.close();
    expect(made.holds.sites).toBe(2);
  });

  it("leaves two files and its own note, readable by this account of the server alone", async () => {
    const was = process.umask(0o022);
    try {
      const made = await take();
      expect(readdirSync(to).sort()).toEqual([made.accountsFile, made.file, "last-backup.json"].sort());
      const mode = (path: string) => (statSync(path).mode & 0o777).toString(8);
      expect(mode(to)).toBe("700");
      expect(readdirSync(to).map((name) => mode(join(to, name)))).toEqual(["600", "600", "600"]);
    } finally {
      process.umask(was);
    }
  });

  it("fails on a missing database, and does not make one", async () => {
    rmSync(db);
    await expect(take()).rejects.toThrow(/no database at/);
    expect(existsSync(db)).toBe(false);
    expect(existsSync(to) ? nightlyFiles(to) : []).toEqual([]);
  });

  it("fails on a database that is not a11yblick's, and leaves nothing that looks like a backup", async () => {
    rmSync(db);
    const other = new DatabaseSync(db);
    other.exec("create table recipes (id integer primary key)");
    other.close();
    await expect(take()).rejects.toThrow(/no such table/);
    expect(nightlyFiles(to)).toEqual([]);
    expect(readdirSync(to).filter((name) => name.startsWith("a11yblick-"))).toEqual([]);
  });

  it("keeps the newest few and removes only its own files", async () => {
    mkdirSync(to, { recursive: true });
    writeFileSync(join(to, "notes.txt"), "mine");
    for (const n of [1, 2, 3, 4]) await take({ keep: 2, now: day(n) });
    expect(nightlyFiles(to).map((f) => f.at.getDate())).toEqual([4, 3]);
    expect(readdirSync(to).filter((name) => name.startsWith("a11yblick-accounts-"))).toHaveLength(2);
    expect(existsSync(join(to, "notes.txt"))).toBe(true);
  });

  it("does not count a damaged copy among those kept, so it never pushes out a good one", async () => {
    await take({ keep: 2, now: day(1) });
    const second = await take({ keep: 2, now: day(2) });
    truncateSync(join(to, second.file), 40);
    const third = await take({ keep: 2, now: day(3) });
    expect(third.damaged).toEqual([second.file]);
    expect(nightlyFiles(to).map((f) => f.at.getDate())).toEqual([3, 2, 1]);
  });

  it("removes nothing when it fails", async () => {
    await take({ keep: 1, now: day(1) });
    copyFileSync(db, `${db}.kept`);
    rmSync(db);
    await expect(take({ keep: 1, now: day(2) })).rejects.toThrow();
    expect(nightlyFiles(to).map((f) => f.at.getDate())).toEqual([1]);
  });

  it("clears away what a run that was killed left behind, but not what another is writing now", async () => {
    mkdirSync(to, { recursive: true });
    const old = join(to, "a11yblick-20260101T073005Z.db.partial");
    const young = join(to, "a11yblick-20260102T073005Z.db.gz.partial");
    writeFileSync(old, "x");
    writeFileSync(young, "x");
    utimesSync(old, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000));
    await take();
    expect(existsSync(old)).toBe(false);
    expect(existsSync(young)).toBe(true);
  });
});

describe("when the next one is due", () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 0, d, h, m);

  it("is due at once on an instance that has none", () => {
    expect(nightlyDue(to, at(5, 14))).toBe(true);
  });

  it("is due at its hour each night, once", async () => {
    await take({ now: at(5, hour, minute) });
    expect(nightlyDue(to, at(5, 14))).toBe(false);
    expect(nightlyDue(to, new Date(at(6, hour, minute).getTime() - 60_000))).toBe(false);
    expect(nightlyDue(to, at(6, hour, minute))).toBe(true);
  });

  it("is made up for when the server was off at the hour", async () => {
    await take({ now: at(5, hour, minute) });
    expect(nightlyDue(to, at(6, 9))).toBe(true);
  });

  it("is tried again after a failure, but not every minute", async () => {
    await take({ now: at(5, hour, minute) });
    noteNightlyFailure(to, "disk full", at(6, hour, minute));
    expect(nightlyDue(to, new Date(at(6, hour, minute).getTime() + (retryMinutes - 1) * 60_000))).toBe(false);
    expect(nightlyDue(to, new Date(at(6, hour, minute).getTime() + retryMinutes * 60_000))).toBe(true);
  });
});

describe("what the status page is told", () => {
  it("none yet, then working, then late", async () => {
    expect(nightlyReport(to, day(1))).toMatchObject({ state: "none", last: null, kept: 0 });
    const made = await take({ now: day(1) });
    expect(nightlyReport(to, day(1))).toMatchObject({ state: "ok", last: { file: made.file }, failure: null, kept: 1 });
    const hours = (n: number) => new Date(new Date(made.finishedAt).getTime() + n * 3_600_000);
    expect(nightlyReport(to, hours(staleHours - 1)).state).toBe("ok");
    expect(nightlyReport(to, hours(staleHours + 1)).state).toBe("late");
  });

  it("failing, with the reason, until one works again", async () => {
    await take({ now: day(1) });
    noteNightlyFailure(to, "disk full", day(2));
    expect(nightlyReport(to, day(2))).toMatchObject({ state: "failing", failure: { reason: "disk full" } });
    await take({ now: day(3) });
    expect(nightlyReport(to, day(3))).toMatchObject({ state: "ok", failure: null });
  });

  it("says a note that cannot be read is no backup, and never that all is well", async () => {
    await take({ now: day(1) });
    writeFileSync(join(to, "last-backup.json"), "{ half a no");
    expect(nightlyReport(to, day(1)).state).toBe("none");
  });

  it("says when the next one will be", async () => {
    await take({ now: day(1) });
    const next = new Date(nightlyReport(to, day(1)).nextAt);
    expect([next.getDate(), next.getHours(), next.getMinutes()]).toEqual([2, hour, minute]);
  });

  it("says it will try again within the hour after a failure, not tomorrow", async () => {
    await take({ now: day(1) });
    noteNightlyFailure(to, "disk full", day(2));
    const soon = new Date(day(2).getTime() + 60_000);
    expect(nightlyReport(to, soon).nextAt).toBe(new Date(day(2).getTime() + config.retention.nightly.retryMinutes * 60_000).toISOString());
    // None at all, and nothing has gone wrong: it is due now.
    expect(nightlyReport(join(to, "never"), soon).nextAt).toBe(soon.toISOString());
  });

  it("does not give away where the files are", async () => {
    await take({ now: day(1) });
    expect(JSON.stringify(nightlyReport(to, day(1)))).not.toContain(dir);
  });
});

describe("the program the web app starts", () => {
  const main = fileURLToPath(new URL("../src/nightly-main.ts", import.meta.url));
  const run = (env: Record<string, string>) =>
    new Promise<{ code: number | null; out: string }>((resolve) => {
      const child = spawn(process.execPath, [main], { env: { PATH: process.env.PATH ?? "", ...env } });
      let out = "";
      for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk: Buffer) => (out += chunk.toString()));
      child.on("close", (code) => resolve({ code, out }));
    });

  it("takes one backup and says so in a line of JSON", async () => {
    const { code, out } = await run({ A11YBLICK_DB: db, A11YBLICK_ACCOUNTS_DB: accounts, A11YBLICK_BACKUPS: join(dir, "backups") });
    expect(code, out).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ event: "backup-taken", holds: { sites: 1, accounts: 1 } });
    expect(nightlyReport(to).state).toBe("ok");
  });

  it("keeps the reason when it fails", async () => {
    mkdirSync(to, { recursive: true });
    chmodSync(db, 0o600);
    rmSync(db);
    const { code } = await run({ A11YBLICK_DB: db, A11YBLICK_ACCOUNTS_DB: accounts, A11YBLICK_BACKUPS: join(dir, "backups") });
    expect(code).toBe(1);
    expect(nightlyReport(to)).toMatchObject({ state: "failing", failure: { reason: expect.stringMatching(/no database/) } });
  });
});
