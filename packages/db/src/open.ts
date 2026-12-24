import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, backup } from "node:sqlite";
import { fileURLToPath } from "node:url";

// One SQLite file, shared by web and worker (design §4). Node's built-in
// driver: nothing native to compile in the image, and Nitro can use the same
// module from the web app.

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

export type Db = DatabaseSync;

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/** Numbered files, `0001_name.sql`, in order. */
export function loadMigrations(dir: string = MIGRATIONS_DIR): Migration[] {
  const migrations = readdirSync(dir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort()
    .map((file) => ({ version: Number(file.slice(0, 4)), name: file.replace(/\.sql$/, ""), sql: readFileSync(`${dir}/${file}`, "utf8") }));
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`migrations must be numbered without gaps: expected ${i + 1}, found ${m.name}`);
  });
  return migrations;
}

/**
 * Apply every migration the database has not seen, each in its own
 * transaction. Forward-only: there is no down. A database that is ahead of
 * this code (an older build after an update was rolled back without restoring
 * the backup) is refused instead of guessed at.
 */
export function migrate(db: Db, migrations: Migration[] = loadMigrations()): number[] {
  db.exec("create table if not exists schema_migrations (version integer primary key, name text not null, applied_at text not null) strict");
  const applied = (db.prepare("select version from schema_migrations order by version").all() as { version: number }[]).map((r) => r.version);
  const newest = migrations.length;
  const ahead = applied.filter((v) => v > newest);
  if (ahead.length) throw new Error(`the database is at migration ${Math.max(...ahead)}, but this build only knows up to ${newest}. Restore the pre-update backup or run the newer build.`);
  const ran: number[] = [];
  for (const migration of migrations) {
    if (applied.includes(migration.version)) continue;
    db.exec("begin immediate");
    try {
      db.exec(migration.sql);
      db.prepare("insert into schema_migrations (version, name, applied_at) values (?, ?, ?)").run(migration.version, migration.name, new Date().toISOString());
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw new Error(`migration ${migration.name} failed and was rolled back: ${error instanceof Error ? error.message : String(error)}`);
    }
    ran.push(migration.version);
  }
  return ran;
}

export interface OpenOptions {
  /** apply pending migrations (default true) */
  migrate?: boolean;
  /** the migrations of this database (default: the main database's) */
  migrations?: Migration[];
}

/** Open (and by default migrate) a database file, or ":memory:". */
export function openDb(path: string, options: OpenOptions = {}): Db {
  const db = new DatabaseSync(path);
  // WAL so the web app can read while the worker writes; a writer waits up to
  // five seconds for the other instead of failing.
  if (path !== ":memory:") db.exec("pragma journal_mode = wal");
  db.exec("pragma busy_timeout = 5000; pragma foreign_keys = on; pragma synchronous = normal");
  if (options.migrate !== false) migrate(db, options.migrations);
  return db;
}

/**
 * A consistent copy of a live database, by SQLite's backup API (§13.3).
 *
 * The copy is made a few pages at a time, and SQLite starts it again from the
 * first page whenever another connection has written in between. The worker
 * writes every two seconds, so a database that takes longer than that to copy
 * would never be finished. Reading inside one transaction holds the database
 * still for this connection, and for no other: everyone goes on writing.
 */
export async function backupDb(db: Db, to: string): Promise<void> {
  const mine = !db.isTransaction;
  if (mine) db.exec("begin");
  try {
    db.prepare("select count(*) from sqlite_master").get(); // the transaction begins with its first read
    await backup(db, to);
  } finally {
    if (mine) db.exec("commit");
  }
}

/** Run `work` in one transaction; anything thrown rolls all of it back. */
export function transaction<T>(db: Db, work: () => T): T {
  // Inside another transaction this is part of it: it commits or rolls back
  // with the outer one.
  if (db.isTransaction) return work();
  db.exec("begin immediate");
  try {
    const result = work();
    db.exec("commit");
    return result;
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}
