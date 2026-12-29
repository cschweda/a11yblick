// Development only: an admin account, and the demo site with a scan asked
// for. With the demo site and a worker running beside the app, the screens
// have real data. Everything listens on this machine only.
//
//   DEMO_HOST=127.0.0.1 DEMO_PORT=4801 node apps/demo-site/src/main.ts
//   node apps/web/dev/seed.ts
//   env -i PATH="$PATH" HOME="$HOME" A11YBLICK_DB=apps/web/.data/a11yblick.db \
//     A11YBLICK_ALLOW_DIRECT=1 A11YBLICK_ALLOW_PRIVATE=1 A11YBLICK_ALLOW_NO_SANDBOX=1 \
//     node apps/worker/src/main.ts
//   pnpm --filter @a11yblick/web dev
//
// (`env -i`: the worker refuses to start when its environment holds anything
// that looks like a secret, and a developer's shell usually does.)
// The password comes from A11YBLICK_DEV_PASSWORD, or is made up and printed.

import config from "../../../a11yblick.config.ts";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { auth, createSite, openDb, requestScan, updateSite } from "@a11yblick/db";

const here = resolve(import.meta.dirname, "..");
const dbPath = resolve(process.env.A11YBLICK_DB ?? `${here}/.data/a11yblick.db`);
const accountsPath = resolve(process.env.A11YBLICK_ACCOUNTS_DB ?? `${here}/.data/accounts.db`);
for (const path of [dbPath, accountsPath]) mkdirSync(dirname(path), { recursive: true });
const db = openDb(dbPath);
const accounts = auth.openAuthDb(accountsPath);

const email = process.env.A11YBLICK_DEV_EMAIL ?? "admin@example.org";
if (auth.userCount(accounts) === 0) {
  const password = process.env.A11YBLICK_DEV_PASSWORD ?? randomBytes(12).toString("base64url");
  await auth.createUser(accounts, { email, name: "Dev Admin", role: "superadmin", password });
  // Two-step sign-in is set up at the first sign-in, as everywhere: there is no way to leave it out.
  console.log(`admin: ${email}${process.env.A11YBLICK_DEV_PASSWORD ? "" : `  password: ${password}`}`);
} else console.log("accounts exist already; none made");

const demo = process.env.DEMO_URL ?? `http://localhost:${config.ports.demoSite.dev}/`;
const existing = db.prepare("select id from sites where base_url = ?").get(demo) as { id: number } | undefined;
if (!existing) {
  const site = createSite(db, { name: "Demo site", baseUrl: demo });
  updateSite(db, site.id, { schedules: { full: { every: "week", weekday: 0, hour: 2 }, incremental: { every: "day", hour: 3 } } });
  requestScan(db, site.id, { type: "full", trigger: "user", by: email });
  console.log(`site ${site.id}: ${demo} (a full scan is waiting for a worker)`);
} else console.log(`site ${existing.id} exists already`);
