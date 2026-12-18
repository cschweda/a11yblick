import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { backupDb, loadMigrations, migrate, openDb } from "../src/index.ts";

const dir = mkdtempSync(join(tmpdir(), "a11yblick-db-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("migrations", () => {
  it("are numbered from 1 without gaps", () => {
    const migrations = loadMigrations();
    expect(migrations.length).toBeGreaterThan(0);
    expect(migrations.map((m) => m.version)).toEqual(migrations.map((_, i) => i + 1));
  });

  it("apply once, and applying again does nothing", () => {
    const db = openDb(":memory:", { migrate: false });
    expect(migrate(db)).toEqual(loadMigrations().map((m) => m.version));
    expect(migrate(db)).toEqual([]);
    const tables = (db.prepare("select name from sqlite_master where type = 'table' order by name").all() as { name: string }[]).map((t) => t.name);
    for (const table of ["sites", "scans", "pages", "page_attempts", "page_results", "checks", "issues", "occurrences", "review_items", "module_runs", "module_findings"]) expect(tables).toContain(table);
  });

  it("roll back a migration that fails, leaving the database as it was", () => {
    const db = openDb(":memory:", { migrate: false });
    const bad = [...loadMigrations(), { version: loadMigrations().length + 1, name: "bad", sql: "create table half_done (a integer) strict; this is not sql;" }];
    expect(() => migrate(db, bad)).toThrow(/bad failed and was rolled back/);
    expect(db.prepare("select name from sqlite_master where name = 'half_done'").get()).toBeUndefined();
    expect((db.prepare("select max(version) as v from schema_migrations").get() as { v: number }).v).toBe(loadMigrations().length);
  });

  it("refuse a database that is ahead of this build", () => {
    const db = openDb(":memory:");
    db.prepare("insert into schema_migrations (version, name, applied_at) values (9999, 'from-the-future', 'x')").run();
    expect(() => migrate(db)).toThrow(/Restore the pre-update backup/);
  });
});

describe("the database file", () => {
  it("uses WAL, waits for a busy writer, and enforces foreign keys", () => {
    const db = openDb(join(dir, "a.db"));
    expect((db.prepare("pragma journal_mode").get() as { journal_mode: string }).journal_mode).toBe("wal");
    expect((db.prepare("pragma busy_timeout").get() as { timeout: number }).timeout).toBe(5000);
    expect((db.prepare("pragma foreign_keys").get() as { foreign_keys: number }).foreign_keys).toBe(1);
    expect(() => db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (42, 'x', 'x', 'x')").run()).toThrow();
    db.close();
  });

  it("can be read by one connection while another writes", () => {
    const writer = openDb(join(dir, "b.db"));
    const reader = openDb(join(dir, "b.db"));
    writer.exec("begin immediate");
    writer.prepare("insert into sites (name, base_url, created_at) values ('a', 'https://a.example/', 'x')").run();
    expect((reader.prepare("select count(*) as n from sites").get() as { n: number }).n).toBe(0);
    writer.exec("commit");
    expect((reader.prepare("select count(*) as n from sites").get() as { n: number }).n).toBe(1);
    writer.close();
    reader.close();
  });

  it("backs up to a file that opens with the same data", async () => {
    const db = openDb(join(dir, "c.db"));
    db.prepare("insert into sites (name, base_url, created_at) values ('a', 'https://a.example/', 'x')").run();
    await backupDb(db, join(dir, "c-backup.db"));
    const copy = openDb(join(dir, "c-backup.db"));
    expect(copy.prepare("select name, base_url from sites").all()).toEqual([{ name: "a", base_url: "https://a.example/" }]);
    expect(migrate(copy)).toEqual([]);
    db.close();
    copy.close();
  });
});
