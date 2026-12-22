import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, heartbeat, markIssue, openDb, siteScore, workerStarted, workerStopped } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { backup, createAdmin, doctor, doctorText, listBackups, restore } from "../src/ops.ts";
import { scanSite } from "../src/scan-site.ts";
import { testSite } from "./site.ts";
import type { TestSite } from "./site.ts";

describe("admin create", () => {
  it("records the role the account was given", async () => {
    const folder = mkdtempSync(join(tmpdir(), "a11yblick-admin-"));
    const file = join(folder, "accounts.db");
    try {
      await createAdmin({ accounts: file, email: "ada@example.org", name: "Ada Quill" });
      const db = auth.openAuthDb(file);
      const user = db.prepare("select role, superadmin from users").get() as { role: string; superadmin: number };
      const entry = db.prepare("select detail from audit_log where action = 'user.created'").get() as { detail: string };
      db.close();
      expect({ ...user }).toEqual({ role: "admin", superadmin: 1 }); // how a superadmin is stored
      expect((JSON.parse(entry.detail) as { role: string }).role).toBe("superadmin");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

// Backup, restore and doctor (design §13.2, §13.3; §16 Phase 4): a round
// trip on an instance with data in it, and an update that went wrong.

let browser: Browser;
let site: TestSite;
let dir: string;
let dbFile: string;
let accountsFile: string;
let backups: string;
let session = "";

const TABLES = ["sites", "scans", "pages", "page_attempts", "page_results", "issues", "occurrences", "review_items", "score_history", "schema_migrations"];
/** Everything in the scan database, as text: two databases with the same picture hold the same data. */
function picture(file: string): string {
  const db = openDb(file, { migrate: false });
  try {
    return JSON.stringify(TABLES.map((table) => [table, db.prepare(`select * from ${table} order by 1, 2`).all()]));
  } finally {
    db.close();
  }
}
const withDb = <T>(work: (db: Db) => T): T => {
  const db = openDb(dbFile);
  try {
    return work(db);
  } finally {
    db.close();
  }
};
const withDbAsync = async <T>(work: (db: Db) => Promise<T>): Promise<T> => {
  const db = openDb(dbFile);
  try {
    return await work(db);
  } finally {
    db.close();
  }
};
const scan = (db: Db) => scanSite(db, browser, { baseUrl: `${site.origin}/`, sitemap: site.url("/sitemap.xml"), allowPrivateHosts: true });

beforeAll(async () => {
  browser = await chromium.launch();
  site = await testSite({ "/": { templateDefect: true }, "/about/": { templateDefect: true }, "/contact/": { templateDefect: true, unlabeledField: true } });
  dir = mkdtempSync(join(tmpdir(), "a11yblick-ops-"));
  dbFile = join(dir, "data", "a11yblick.db");
  accountsFile = join(dir, "private", "accounts.db");
  backups = join(dir, "backups");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dir, "data"));
  mkdirSync(join(dir, "private"));
  const db = openDb(dbFile);
  await scan(db);
  workerStarted(db, {});
  db.close();
  const accounts = auth.openAuthDb(accountsFile);
  const admin = await auth.createUser(accounts, { email: "admin@example.org", name: "Ada", role: "superadmin", password: "orchard kettle violin 41 meadow" });
  session = auth.createSession(accounts, admin.id, {}).token;
  auth.invite(accounts, { email: "new@example.org", role: "viewer", siteIds: [], createdBy: admin.id });
  expect(auth.sessionFor(accounts, session)).not.toBeNull();
  accounts.close();
}, 120_000);
afterAll(async () => {
  await site.close();
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("backup and restore", () => {
  let taken = "";
  let before = "";
  let scoreBefore: number | null = null;

  it("takes a checked copy of both databases while the instance is open", async () => {
    const open = openDb(dbFile);
    taken = await backup({ db: dbFile, to: backups, accounts: accountsFile });
    open.close();
    before = picture(dbFile);
    scoreBefore = withDb((db) => siteScore(db, 1).score);
    expect(picture(taken)).toBe(before);
    const [newest] = listBackups(backups);
    expect(newest!.file).toBe(taken);
    expect(newest!.accounts).not.toBeNull();
  });

  it("makes the folder and every copy readable by this account of the server alone", async () => {
    const folder = join(dir, "new-backups");
    const was = process.umask(0o022);
    try {
      const file = await backup({ db: dbFile, to: folder, accounts: accountsFile });
      const mode = (path: string) => (statSync(path).mode & 0o777).toString(8);
      expect(mode(folder)).toBe("700");
      expect(mode(file)).toBe("600");
      expect(readdirSync(folder).map((name) => mode(join(folder, name)))).toEqual(["600", "600"]);
    } finally {
      process.umask(was);
    }
  });

  it("brings back exactly what was there, after the instance has moved on", async () => {
    // Life goes on: a page is fixed and rescanned, an issue is set aside, an account is added.
    site.pages.set("/contact/", { templateDefect: true });
    await withDbAsync(async (db) => {
      await scan(db);
      const issue = db.prepare("select id from issues where state = 'open' limit 1").get() as { id: number };
      markIssue(db, issue.id, "false-positive", "Set aside for the test.", "admin@example.org");
    });
    const accounts = auth.openAuthDb(accountsFile);
    await auth.createUser(accounts, { email: "later@example.org", name: "Later", role: "viewer", password: "lantern pebble harbor 77 quilt" });
    accounts.close();
    expect(picture(dbFile)).not.toBe(before);
    expect(withDb((db) => siteScore(db, 1).score)).not.toBe(scoreBefore);

    // Someone is signed in and an invitation is open when the backup is put back.
    const said = restore({ db: dbFile, from: taken, accounts: accountsFile, force: true });
    expect(said.join("\n")).toMatch(/Everyone is signed out/);
    expect(picture(dbFile)).toBe(before);
    expect(withDb((db) => siteScore(db, 1).score)).toBe(scoreBefore);
    const restored = auth.openAuthDb(accountsFile);
    expect(auth.listUsers(restored).map((u) => u.email)).toEqual(["admin@example.org"]);
    // A session and an invitation that were in the backup do not come back to life.
    expect(auth.sessionFor(restored, session)).toBeNull();
    expect(restored.prepare("select count(*) as n from invitations where accepted_at is null and revoked_at is null").get()).toEqual({ n: 0 });
    restored.close();
    // And the instance works on from there.
    const result = await withDbAsync((db) => scan(db));
    expect(result.fixed).toBeGreaterThan(0);
  });

  it("refuses while the worker is running, and refuses a file that is not a good database", () => {
    withDb((db) => heartbeat(db));
    expect(() => restore({ db: dbFile, from: taken })).toThrow(/Stop the app first/);
    // A worker that has just stopped in good order is known to be stopped: no waiting, no --force.
    withDb((db) => workerStopped(db));
    expect(restore({ db: dbFile, from: taken }).length).toBeGreaterThan(0);
    withDb((db) => heartbeat(db));
    expect(() => restore({ db: dbFile, from: taken })).toThrow(/Stop the app first/);
    expect(() => restore({ db: dbFile, from: join(backups, "a11yblick-19990101T000000Z.db"), force: true })).toThrow(/no backup/);
  });
});

describe("doctor", () => {
  const look = (now?: Date) => doctor({ db: dbFile, accounts: accountsFile, backups, ...(now ? { now } : {}) });

  it("finds nothing wrong with a healthy instance", () => {
    withDb((db) => heartbeat(db));
    const findings = look();
    expect(findings.filter((f) => !f.ok).map((f) => f.what)).toEqual([]);
    expect(doctorText(findings)).toMatch(/Nothing to deal with\./);
  });

  it("an update that changed the database and was rolled back: says so, and how to get back", async () => {
    const taken = await backup({ db: dbFile, to: backups, accounts: accountsFile });
    withDb((db) => db.prepare("insert into schema_migrations (version, name, applied_at) values (99, '0099_from_the_future', ?)").run(new Date().toISOString()));
    // The previous version cannot open it…
    expect(() => openDb(dbFile).close()).toThrow(/only knows up to/);
    // …and doctor, which changes nothing, says what to do.
    const problem = look().find((f) => !f.ok && /migration 99/.test(f.what));
    expect(problem?.fix).toContain(`a11yblick restore --from ${taken}`);
    expect(problem?.fix).toMatch(/stop web worker/);
    restore({ db: dbFile, from: taken, accounts: accountsFile, force: true });
    openDb(dbFile).close();
    withDb((db) => heartbeat(db));
    expect(look().filter((f) => !f.ok)).toEqual([]);
  });

  it("notices a stopped worker, old backups, and an instance nobody can administer", () => {
    const later = new Date(Date.now() + 10 * 86_400_000);
    const what = look(later).filter((f) => !f.ok).map((f) => f.what).join("\n");
    expect(what).toMatch(/the worker last reported/);
    expect(what).toMatch(/newest backup: .*\(10 days old/);
    const accounts = auth.openAuthDb(accountsFile);
    accounts.prepare("update users set disabled_at = ?").run(new Date().toISOString());
    accounts.close();
    const none = look().find((f) => /nobody can administer/.test(f.what));
    expect(none?.fix).toMatch(/a11yblick admin create/);
  });
});
