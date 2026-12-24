import config from "../../../../a11yblick.config.ts";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type * as Library from "@a11yblick/db";

// The app's two databases and the library that reads them.
//
// @a11yblick/db is not bundled into the server. It runs as it is, from the
// workspace, because it and scan-core read files that sit beside them (the
// migrations, the rule map, the password list). The name is kept out of the
// bundler's sight so that Node resolves it when the server starts.

export type Lib = typeof Library;
export type Db = Library.Db;

export interface Core {
  lib: Lib;
  auth: Lib["auth"];
  /** scan data: shared with the worker */
  db: Db;
  /** accounts, sessions, audit log: this container only (design §10.1) */
  accounts: Db;
  /** folder of page pictures, written by the worker */
  shots: string;
  /** the files behind all this, for the nightly backup */
  files: { library: string; db: string; accounts: string };
}

let loaded: Promise<Core> | null = null;

/**
 * Load one of the workspace's own packages as Node finds it from the app's
 * folder, at run time. The address is worked out here, not written as an
 * import, so the bundler leaves the package where it is.
 */
export function workspace<T>(name: string): Promise<T> {
  return import(/* @vite-ignore */ pathToFileURL(whereIs(name)).href) as Promise<T>;
}

const whereIs = (name: string) => createRequire(join(resolve(process.env.A11YBLICK_APP_DIR ?? process.cwd()), "package.json")).resolve(name);

async function load(): Promise<Core> {
  const lib = await workspace<Lib>("@a11yblick/db");
  const dbPath = resolve(process.env.A11YBLICK_DB ?? config.paths.dev.db);
  const accountsPath = resolve(process.env.A11YBLICK_ACCOUNTS_DB ?? config.paths.dev.accounts);
  for (const path of [dbPath, accountsPath]) mkdirSync(dirname(path), { recursive: true });
  // Looked at before it is brought up to date: that reads it too. One that
  // holds something that is not ours is left as it is, and `core` refuses it.
  const db = lib.openDb(dbPath, { migrate: false });
  if (!lib.foreignSchema(db).length) lib.migrate(db);
  const accounts = lib.auth.openAuthDb(accountsPath);
  return { lib, auth: lib.auth, db, accounts, shots: lib.shotRoot(dbPath), files: { library: whereIs("@a11yblick/db"), db: dbPath, accounts: accountsPath } };
}

/** Both databases, whatever is in them: for the start of the app and its own watch. Requests use `core`. */
export function opened(): Promise<Core> {
  return (loaded ??= load());
}

/**
 * For a request. The worker can write the scan database; when that holds
 * something no migration of ours made, nothing is read from it: a view that
 * never ends would keep the app from answering anyone (`foreignSchema`).
 */
export async function core(): Promise<Core> {
  const all = await opened();
  if (all.lib.foreignSchema(all.db).length) throw createError({ statusCode: 503, statusMessage: "The scan database was changed by something other than a11yblick, and is not being read. An admin has to look: a11yblick doctor." });
  return all;
}
