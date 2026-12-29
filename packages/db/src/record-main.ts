import { constants, setPriority } from "node:os";
import config from "../../../a11yblick.config.ts";
import * as auth from "./auth.ts";
import { foreignSchema, openDb } from "./open.ts";
import { checkRecord } from "./record.ts";

// The scores compared with the ledger, once a day, in a process of its own:
// it reads every page's result, and the web app has people to answer. The web
// app starts it (apps/web/server/utils/record-check.ts).

const say = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  // A courtesy.
}
try {
  const db = openDb(process.env.A11YBLICK_DB?.trim() || config.paths.container.db, { migrate: false });
  if (foreignSchema(db).length) throw new Error("the scan database holds something a11yblick did not make");
  const accounts = auth.openAuthDb(process.env.A11YBLICK_ACCOUNTS_DB?.trim() || config.paths.container.accounts);
  const { check, ledger, compared } = await checkRecord(db, accounts);
  say({ event: "record-checked", ...check, brokenAt: ledger.brokenAt, checkpointMismatch: ledger.checkpointMismatch, differ: compared.differ.slice(0, 5) });
  db.close();
  accounts.close();
} catch (error) {
  say({ event: "record-not-checked", reason: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
}
