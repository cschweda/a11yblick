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

let ours: Set<string> | null = null;

/**
 * Names of what no migration of ours made as it stands (design §10.4). The
 * worker can write the scan database, and a worker that was taken over could
 * put a view that never ends where a table was, or a column that is worked
 * out for hours each time it is read: whoever read it would never answer
 * again. So everything in it must be, word for word, what our migrations make.
 *
 * At any version: a backup from before an update is ours too. The version is
 * not asked of the database, which could say what it likes.
 */
export function foreignSchema(db: Db): string[] {
  const made = (from: Db) =>
    (from.prepare("select name, type || ' ' || name || ' ' || tbl_name as called, sql from sqlite_master where sql is not null").all() as { name: string; called: string; sql: string }[])
      // SQLite puts a table's name in quotation marks once it has been renamed, and back.
      .map((o) => ({ name: o.name, made: `${o.called} ${o.sql.replace(/^(CREATE TABLE )"(\w+)"/i, "$1$2")}` }));
  if (!ours) {
    ours = new Set();
    const fresh = new DatabaseSync(":memory:");
    const migrations = loadMigrations();
    for (let n = 0; n <= migrations.length; n++) {
      migrate(fresh, migrations.slice(0, n));
      for (const o of made(fresh)) ours.add(o.made);
    }
    fresh.close();
  }
  return made(db).filter((o) => !ours!.has(o.made)).map((o) => o.name);
}

/** Throws when the scan database holds something that is not ours. */
export function refuseForeign(db: Db): void {
  const foreign = foreignSchema(db);
  if (foreign.length) throw new Error(`it holds something a11yblick did not make (${foreign.slice(0, 5).join(", ").slice(0, 200)})`);
}

/** What a copy must hold to be the database it is said to be. */
const HOLDS = { scan: ["sites", "scans", "pages"], accounts: ["users", "sessions"] } as const;

/** Throws unless the file is a sound database of the kind named. It is only read. */
export function checkCopy(file: string, kind: keyof typeof HOLDS): void {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    // Before anything in it is read: a view could keep the reader for ever.
    if (kind === "scan") refuseForeign(db);
    const { integrity_check: said } = db.prepare("pragma integrity_check").get() as { integrity_check: string };
    if (said !== "ok") throw new Error(`it fails its integrity check: ${said}`);
    const tables = new Set((db.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((t) => t.name));
    if (!HOLDS[kind].every((name) => tables.has(name))) throw new Error(`it is not ${kind === "scan" ? "a scan" : "an accounts"} database of a11yblick`);
  } finally {
    db.close();
  }
}

/**
 * Everything read until the end of the block that holds this is of one
 * moment: `using _ = oneState(db)`. Without it each statement sees the
 * database as it is by then, and the worker writes at the same time. It takes
 * no lock a writer waits for. Never hold it across an `await`: the connection
 * is everybody's. Inside a transaction there is nothing to do.
 */
export function oneState(db: Db): Disposable {
  if (db.isTransaction) return { [Symbol.dispose]() {} };
  db.exec("begin");
  return {
    [Symbol.dispose]() {
      if (db.isTransaction) db.exec("commit");
    },
  };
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
