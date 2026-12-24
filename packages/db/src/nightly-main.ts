import { constants, setPriority } from "node:os";
import config from "../../../a11yblick.config.ts";
import { nightlyFolder, noteNightlyFailure, takeNightly } from "./nightly.ts";

// One nightly backup, in a process of its own: checking a database holds the
// thread it runs on, and the web app has people to answer. The web app starts
// this (apps/web/server/utils/backups.ts); it gives way to everything else.

const say = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
const to = nightlyFolder(process.env.A11YBLICK_BACKUPS?.trim() || config.paths.container.backups);
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  // A courtesy; the backup matters more.
}
try {
  say({ event: "backup-taken", ...(await takeNightly({ db: process.env.A11YBLICK_DB?.trim() || config.paths.container.db, accounts: process.env.A11YBLICK_ACCOUNTS_DB?.trim() || undefined, to })) });
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  say({ event: "backup-failed", reason });
  try {
    noteNightlyFailure(to, reason);
  } catch {
    // The folder itself cannot be written; whoever started this sees the exit status.
  }
  process.exitCode = 1;
}
