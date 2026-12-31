import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, heartbeat, markIssue, nightlyFolder, noteNightlyFailure, openDb, siteScore, takeNightly, workerStarted, workerStopped } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { backup, createAdmin, doctor, doctorText, listBackups, notesCsv, passwordLink, restore, status, twoStepOff } from "../src/ops.ts";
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

describe("admin reset-password", () => {
  it("prints a link that works, and says so in the audit log without the link", async () => {
    const folder = mkdtempSync(join(tmpdir(), "a11yblick-reset-"));
    const file = join(folder, "accounts.db");
    try {
      await createAdmin({ accounts: file, email: "ada@example.org", name: "Ada Quill" });
      expect(() => passwordLink({ accounts: file, email: "bo@example.org", env: {} })).toThrow(/no account/);
      const said = passwordLink({ accounts: file, email: "ada@example.org", env: { A11YBLICK_DOMAIN: "app.example.org" } });
      const token = /https:\/\/app\.example\.org\/reset\/([\w-]{43})/.exec(said)![1]!;
      const db = auth.openAuthDb(file);
      expect(auth.resetFor(db, token)?.email).toBe("ada@example.org");
      expect(JSON.stringify(auth.auditLog(db))).toContain("user.password-link");
      expect(JSON.stringify(auth.auditLog(db))).not.toContain(token);
      db.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("admin two-step-off", () => {
  it("turns it off for someone who lost the phone, ends their sessions, and says so in the audit log", async () => {
    const folder = mkdtempSync(join(tmpdir(), "a11yblick-two-step-"));
    const file = join(folder, "accounts.db");
    try {
      await createAdmin({ accounts: file, email: "ada@example.org", name: "Ada Quill" });
      const db = auth.openAuthDb(file);
      const { secret } = auth.beginTwoStep(db, 1);
      auth.confirmTwoStep(db, 1, auth.codeAt(secret, new Date()));
      auth.createSession(db, 1);
      expect(() => twoStepOff({ accounts: file, email: "bo@example.org" })).toThrow(/no account/);
      expect(twoStepOff({ accounts: file, email: "Ada@example.org" })).toMatch(/is off for ada@example.org/);
      expect(auth.getUser(db, 1)!.two_step).toBe(0);
      expect(db.prepare("select count(*) as n from sessions").get()).toEqual({ n: 0 });
      expect(auth.auditLog(db)[0]).toMatchObject({ actor: "command line", action: "user.two-step-off" });
      expect(twoStepOff({ accounts: file, email: "ada@example.org" })).toMatch(/Nothing was changed/);
      db.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

// Backup, restore and doctor (design §13.2, §13.3; §16 Phase 4): a round
// trip on an instance with data in it, and an update that went wrong.

/** As the app does it: the note, and its hash in the audit log. */
function writeNote(accounts: Db, body: string): void {
  const kept = auth.addNote(accounts, { site: { id: 1, name: "Demo", address: site.origin, createdAt: "2020-01-01T00:00:00.000Z" }, by: { name: "Admin", email: "admin@example.org" }, about: { kind: "site", id: "", what: "The site as a whole", check: null, pageUrl: null, foundAt: null }, outcome: "will-not-fix", person: "Dana", body });
  auth.audit(accounts, { actor: "admin@example.org", action: "note.added", target: "site:1", detail: { note: kept.seq, hash: kept.hash } });
}

let browser: Browser;
let site: TestSite;
let dir: string;
let dbFile: string;
let accountsFile: string;
let backups: string;
let session = "";
let shared = "";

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
  auth.setPublicSettings(accounts, { enabled: true, contactName: "Ada", contactEmail: "ada@example.org" });
  shared = auth.shareReport(accounts, { siteId: 1, report: "images", by: "admin@example.org" }).token;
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

  const codesLeft = (file: string) => {
    const db = auth.openAuthDb(file);
    try {
      return (db.prepare("select count(*) as n from backup_codes where used_at is null").get() as { n: number }).n;
    } finally {
      db.close();
    }
  };
  it("does not let a code that was used since work again, and names whose password is the old one", async () => {
    const folder = join(dir, "codes");
    const accountsHere = join(folder, "accounts.db");
    mkdirSync(folder);
    const now = new Date();
    const open = auth.openAuthDb(accountsHere);
    const { id } = await auth.createUser(open, { email: "bo@example.org", name: "Bo", role: "admin", password: "lantern pebble harbor 77 quilt" });
    const { secret } = auth.beginTwoStep(open, id, new Date(now.getTime() - 300_000));
    const codes = auth.confirmTwoStep(open, id, auth.codeAt(secret, new Date(now.getTime() - 300_000)), new Date(now.getTime() - 300_000)) as unknown as string[] | { codes: string[] };
    const [first, second] = Array.isArray(codes) ? codes : codes.codes;
    const from = await backup({ db: dbFile, to: folder, accounts: accountsHere });
    const code = auth.codeAt(secret, now);
    expect(auth.useCode(open, id, code, now)).toBe("app");
    expect(auth.useCode(open, id, first!, now)).toBe("backup");
    open.prepare("update users set password_hash = 'changed since' where id = ?").run(id);
    open.close();
    const said = await restore({ db: join(folder, "scans.db"), from, accounts: accountsHere });
    expect(said.join("\n")).toMatch(/OLD PASSWORDS: bo@example\.org/);
    expect(said.join("\n")).not.toMatch(/OLD TWO-STEP/);
    const back = auth.openAuthDb(accountsHere);
    expect(auth.useCode(back, id, code, now)).toBeNull();
    expect(auth.useCode(back, id, first!, now)).toBeNull();
    expect(auth.useCode(back, id, second!, now)).toBe("backup");
    // Codes replaced since, and a phone changed since: the old codes stay dead, and the person is named.
    expect(auth.endTwoStep(back, id)).toBe(true);
    back.close();
    const again = await restore({ db: join(folder, "scans.db"), from, accounts: accountsHere, force: true });
    expect(again.join("\n")).toMatch(/OLD TWO-STEP SIGN-IN: bo@example\.org/);
    const third = codesLeft(accountsHere);
    expect(third).toBe(0);
    // Nothing to compare with: no backup code is trusted.
    rmSync(accountsHere);
    expect((await restore({ db: join(folder, "scans.db"), from, accounts: accountsHere, force: true })).join("\n")).toMatch(/No backup code works any more/);
    expect(codesLeft(accountsHere)).toBe(0);
  });

  it("takes back no phone connected since the backup, and no end of a password whose codes were guessed", async () => {
    const folder = join(dir, "since");
    const accountsHere = join(folder, "accounts.db");
    mkdirSync(folder);
    const now = new Date();
    const early = new Date(now.getTime() - 300_000);
    const open = auth.openAuthDb(accountsHere);
    const make = async (email: string) => (await auth.createUser(open, { email, name: email, role: "admin", password: "lantern pebble harbor 77 quilt" })).id;
    const [bo, cy] = [await make("bo@example.org"), await make("cy@example.org")];
    const from = await backup({ db: dbFile, to: folder, accounts: accountsHere });
    const { secret } = auth.beginTwoStep(open, bo, early);
    auth.confirmTwoStep(open, bo, auth.codeAt(secret, early), early);
    open.prepare("insert into wrong_codes (user_id, at) values (?, ?)").run(bo, early.toISOString());
    open.prepare("update users set password_hash = 'nobody knows it', password_ended_at = ? where id = ?").run(early.toISOString(), cy);
    const left = auth.signInState(open).find((p) => p.id === bo)!.codes.length;
    open.close();
    const said = (await restore({ db: join(folder, "scans.db"), from, accounts: accountsHere })).join("\n");
    expect(said).toMatch(/ENDED PASSWORDS: cy@example\.org/);
    expect(said).not.toMatch(/OLD PASSWORDS|OLD TWO-STEP/);
    const back = auth.openAuthDb(accountsHere);
    try {
      const state = auth.signInState(back);
      expect(state.find((p) => p.id === bo)).toMatchObject({ secret, wrong: [early.toISOString()] });
      expect(state.find((p) => p.id === bo)!.codes).toHaveLength(left);
      expect(state.find((p) => p.id === cy)).toMatchObject({ password_hash: "nobody knows it", ended: early.toISOString() });
      // The code of this moment is not taken, as it may have been used; the next one is.
      expect(auth.useCode(back, bo, auth.codeAt(secret, now), now)).toBeNull();
      const next = new Date(now.getTime() + 90_000);
      expect(auth.useCode(back, bo, auth.codeAt(secret, next), next)).toBe("app");
    } finally {
      back.close();
    }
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
    // Someone answers, and it is written down. Notes are kept for good, whatever is restored.
    writeNote(accounts, "We will not fix this.");
    accounts.close();
    expect(picture(dbFile)).not.toBe(before);
    expect(withDb((db) => siteScore(db, 1).score)).not.toBe(scoreBefore);

    // Someone is signed in and an invitation is open when the backup is put back; the summary was public then and is not now.
    // While the app still has the accounts open, however idle, what it writes next would be lost.
    const open = auth.openAuthDb(accountsFile);
    withDb((db) => workerStopped(db));
    await expect(restore({ db: dbFile, from: taken, accounts: accountsFile })).rejects.toThrow(/accounts database is in use/);
    open.close();
    const said = await restore({ db: dbFile, from: taken, accounts: accountsFile });
    expect(said.join("\n")).toMatch(/Everyone is signed out/);
    expect(picture(dbFile)).toBe(before);
    expect(withDb((db) => siteScore(db, 1).score)).toBe(scoreBefore);
    const restored = auth.openAuthDb(accountsFile);
    expect(auth.listUsers(restored).map((u) => u.email)).toEqual(["admin@example.org"]);
    // Nor do the public pages: they are off until someone turns them on.
    expect(auth.publicSettings(restored).enabled).toBe(false);
    expect(said.join("\n")).toMatch(/public summary was on/);
    // A session and an invitation that were in the backup do not come back to life.
    expect(auth.sessionFor(restored, session)).toBeNull();
    expect(auth.sharedReportFor(restored, shared)).toBeNull();
    expect(auth.allNotes(restored).map((n) => n.body)).toEqual(["We will not fix this."]);
    expect(said.join("\n")).toMatch(/1 note written since the backup was kept/);
    expect([...notesCsv(accountsFile)].join("")).toContain("We will not fix this.");
    expect(doctorText(doctor({ db: dbFile, accounts: accountsFile }))).toMatch(/1 note, each as it was written/);
    // One carried over is missed too, should it be taken away later.
    expect(auth.verifyNotes(restored)).toMatchObject({ ok: true, notes: 1 });
    expect(said.join("\n")).toMatch(/1 link to a shared report/);
    expect(restored.prepare("select count(*) as n from invitations where accepted_at is null and revoked_at is null").get()).toEqual({ n: 0 });
    restored.close();
    // And the instance works on from there.
    const result = await withDbAsync((db) => scan(db));
    expect(result.fixed).toBeGreaterThan(0);
  });

  it("vouches for no note that was changed or taken away before it", async () => {
    const accounts = auth.openAuthDb(accountsFile);
    for (const body of ["First.", "Second.", "Third."]) writeNote(accounts, body);
    const { seq } = auth.allNotes(accounts).at(-1)!;
    // Someone with the file in hand: one is rewritten, the newest is gone.
    accounts.exec(`drop trigger notes_no_change; drop trigger notes_no_delete; update notes set body = 'Another second.' where seq = ${seq - 1}; delete from notes where seq = ${seq}`);
    accounts.close();
    withDb((db) => workerStopped(db));
    const said = (await restore({ db: dbFile, from: taken, accounts: accountsFile })).join("\n");
    expect(said).toMatch(/NOTES CHANGED BEFORE THIS RESTORE/);
    const restored = auth.openAuthDb(accountsFile);
    expect(auth.verifyNotes(restored)).toMatchObject({ ok: false, missing: expect.arrayContaining([seq]) });
    restored.close();
    expect(doctorText(doctor({ db: dbFile, accounts: accountsFile }))).toMatch(/audit log says that notes were added/);
    // For the tests that follow: the accounts as the backup had them.
    for (const end of ["", "-wal", "-shm"]) rmSync(accountsFile + end, { force: true });
    await restore({ db: dbFile, from: taken, accounts: accountsFile, force: true });
  });

  it("refuses while the worker is running, and refuses a file that is not a good database", async () => {
    withDb((db) => heartbeat(db));
    await expect(restore({ db: dbFile, from: taken })).rejects.toThrow(/Stop the app first/);
    // A worker that has just stopped in good order is known to be stopped: no waiting, no --force.
    withDb((db) => workerStopped(db));
    expect((await restore({ db: dbFile, from: taken })).length).toBeGreaterThan(0);
    withDb((db) => heartbeat(db));
    await expect(restore({ db: dbFile, from: taken })).rejects.toThrow(/Stop the app first/);
    await expect(restore({ db: dbFile, from: join(backups, "a11yblick-19990101T000000Z.db"), force: true })).rejects.toThrow(/no backup/);
  });

  it("puts a nightly, compressed backup back, accounts and all", async () => {
    const nightly = nightlyFolder(backups);
    const made = await takeNightly({ db: dbFile, accounts: accountsFile, to: nightly });
    const then = picture(dbFile);
    withDb((db) => db.prepare("update sites set name = 'Renamed since'").run());
    const accounts = auth.openAuthDb(accountsFile);
    accounts.prepare("update users set name = 'Renamed since'").run();
    accounts.close();

    const said = await restore({ db: dbFile, from: join(nightly, made.file), accounts: accountsFile, force: true });
    expect(said.join("\n")).toMatch(/Everyone is signed out/);
    expect(picture(dbFile)).toBe(then);
    const restored = auth.openAuthDb(accountsFile);
    expect(auth.listUsers(restored).map((u) => u.name)).toEqual(["Ada"]);
    restored.close();
    // Nothing half done is left beside the databases.
    expect([...readdirSync(join(dir, "data")), ...readdirSync(join(dir, "private"))].filter((name) => name.includes("restoring"))).toEqual([]);
  });

  it("leaves everything as it was when a compressed backup is damaged", async () => {
    const nightly = join(dir, "damaged");
    const made = await takeNightly({ db: dbFile, accounts: accountsFile, to: nightly });
    truncateSync(join(nightly, made.accountsFile!), 100);
    const then = picture(dbFile);
    const files = readdirSync(join(dir, "data")).filter((name) => !/-(wal|shm)$/.test(name));
    await expect(restore({ db: dbFile, from: join(nightly, made.file), accounts: accountsFile, force: true })).rejects.toThrow(/cannot be read; nothing was restored/);
    expect(picture(dbFile)).toBe(then);
    expect(readdirSync(join(dir, "data")).filter((name) => !/-(wal|shm)$/.test(name))).toEqual(files);
  });
});

// What a worker that was taken over could leave in the folder it shares (audit 4).
describe("a data folder someone has tampered with", () => {
  it("does not take the accounts for a scan database, from a link or from a backup", async () => {
    const folder = join(dir, "linked");
    mkdirSync(folder);
    const link = join(folder, "a11yblick.db");
    symlinkSync(accountsFile, link);
    const to = join(folder, "backups");
    await expect(backup({ db: link, to, accounts: accountsFile })).rejects.toThrow(/not a plain file/);
    expect(existsSync(to) ? readdirSync(to) : []).toEqual([]);
    // The same content without the link: swapped in after the look at the file.
    await expect(backup({ db: accountsFile, to })).rejects.toThrow(/did not make/);
    expect(readdirSync(to)).toEqual([]);
    const target = join(folder, "target.db");
    await expect(restore({ db: target, from: accountsFile, force: true })).rejects.toThrow(/did not make/);
    expect(existsSync(target)).toBe(false);
  });

  it("refuses an empty file as a backup, and does not call a copy a backup before it is one", async () => {
    const folder = join(dir, "empty");
    mkdirSync(folder);
    const empty = join(folder, "a11yblick-20261224T000000Z.db");
    writeFileSync(empty, "");
    expect(listBackups(folder)).toEqual([]);
    const then = picture(dbFile);
    await expect(restore({ db: dbFile, from: empty, force: true })).rejects.toThrow(/nothing was restored/);
    expect(picture(dbFile)).toBe(then);
  });

  it("restores over a folder planted where the journal goes, and over a file that is no database", async () => {
    const from = await backup({ db: dbFile, to: join(dir, "good") });
    const folder = join(dir, "planted");
    mkdirSync(join(folder, "a11yblick.db-wal", "deep"), { recursive: true });
    mkdirSync(join(folder, "a11yblick.db.restoring"), { recursive: true });
    const target = join(folder, "a11yblick.db");
    writeFileSync(target, "this is no database, and long enough for SQLite to say so");
    await restore({ db: target, from });
    expect(picture(target)).toBe(picture(dbFile));
  });

  it("restores over a database whose tables were replaced, and never reads them", async () => {
    const from = await backup({ db: dbFile, to: join(dir, "good2") });
    const folder = join(dir, "views");
    mkdirSync(folder);
    const target = join(folder, "a11yblick.db");
    await restore({ db: target, from });
    const db = openDb(target);
    db.exec("drop table worker_state; create view worker_state as with recursive c(x) as (select 1 union all select x + 1 from c) select x as id, 'x' as heartbeat_at, '' as info from c where x < 0");
    db.close();
    await expect(backup({ db: target, to: folder })).rejects.toThrow(/did not make/);
    await expect(takeNightly({ db: target, to: join(folder, "nightly") })).rejects.toThrow(/did not make/);
    await restore({ db: target, from });
    expect(picture(target)).toBe(picture(dbFile));
  });

  it("prints no control characters from the database", async () => {
    const file = await backup({ db: dbFile, to: join(dir, "loud") });
    const db = openDb(file);
    db.prepare("update sites set name = ?").run("Site\u001b[2J\u202e\nNothing to deal with.");
    db.prepare("insert into alerts (kind, message, created_at) values ('stalled', ?, '2026-12-24')").run("\u001b]0;x\u0007\u009b31m");
    db.prepare("update scans set state = ?").run("completed");
    db.close();
    const said = `${status({ db: file })}\n${doctorText([{ ok: false, what: "a\u001b[31m\nok      all well", fix: "one\n      two" }])}`;
    expect(said).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e]/);
    expect(said).not.toMatch(/^Nothing to deal with/m);
    expect(said).not.toMatch(/^ok      all well/m);
    expect(said).toContain("one\n      two");
  });
});

describe("doctor", () => {
  const look = (now?: Date) => doctor({ db: dbFile, accounts: accountsFile, backups, ...(now ? { now } : {}) });

  it("finds nothing wrong with a healthy instance", async () => {
    withDb((db) => heartbeat(db));
    await takeNightly({ db: dbFile, accounts: accountsFile, to: nightlyFolder(backups) });
    const findings = look();
    expect(findings.filter((f) => !f.ok).map((f) => f.what)).toEqual([]);
    expect(findings.map((f) => f.what).join("\n")).toMatch(/nightly backup: .*\.db\.gz/);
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
    await restore({ db: dbFile, from: taken, accounts: accountsFile, force: true });
    openDb(dbFile).close();
    withDb((db) => heartbeat(db));
    expect(look().filter((f) => !f.ok)).toEqual([]);
  });

  it("says when the nightly backup is failing, why, and how to take one by hand", () => {
    const folder = join(dir, "never");
    const findings = (backups: string) => doctor({ db: dbFile, accounts: accountsFile, backups }).filter((f) => !f.ok && /nightly backup/.test(f.what));
    expect(findings(folder)[0]?.what).toMatch(/no nightly backup yet/);
    noteNightlyFailure(nightlyFolder(folder), "disk full");
    const [failing] = findings(folder);
    expect(failing?.what).toMatch(/disk full/);
    expect(failing?.fix).toMatch(/a11yblick backup --nightly/);
  });

  it("notices a stopped worker, a late backup, and an instance nobody can administer", () => {
    const later = new Date(Date.now() + 10 * 86_400_000 + 3_600_000);
    const what = look(later).filter((f) => !f.ok).map((f) => f.what).join("\n");
    expect(what).toMatch(/the worker last reported/);
    expect(what).toMatch(/nightly backup: .*10 days old/);
    const accounts = auth.openAuthDb(accountsFile);
    accounts.prepare("update users set disabled_at = ?").run(new Date().toISOString());
    accounts.close();
    const none = look().find((f) => /nobody can administer/.test(f.what));
    expect(none?.fix).toMatch(/a11yblick admin create/);
  });
});
