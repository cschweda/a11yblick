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
  const db = lib.openDb(dbPath);
  const accounts = lib.auth.openAuthDb(accountsPath);
  return { lib, auth: lib.auth, db, accounts, shots: lib.shotRoot(dbPath), files: { library: whereIs("@a11yblick/db"), db: dbPath, accounts: accountsPath } };
}

export function core(): Promise<Core> {
  return (loaded ??= load());
}
