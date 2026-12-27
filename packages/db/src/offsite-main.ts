import { constants, setPriority } from "node:os";
import config from "../../../a11yblick.config.ts";
import { nightlyFolder, takeNightly } from "./nightly.ts";
import { noteOffsiteFailure, offsitePlace, sendOffsite } from "./offsite.ts";

// One copy to the second place, in a process of its own, as the nightly backup
// is. With `--fresh` a backup is taken first, so that what has been written
// until now goes with it. The web app starts this (apps/web/server/utils/backups.ts).

const say = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
const folder = nightlyFolder(process.env.A11YBLICK_BACKUPS?.trim() || config.paths.container.backups);
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  // A courtesy; the copy matters more.
}
try {
  const place = offsitePlace(process.env);
  if (!place) throw new Error("no second place is set up");
  if (process.argv.includes("--fresh")) await takeNightly({ db: process.env.A11YBLICK_DB?.trim() || config.paths.container.db, accounts: process.env.A11YBLICK_ACCOUNTS_DB?.trim() || undefined, to: folder });
  say({ event: "offsite-sent", ...(await sendOffsite({ folder, place })) });
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  say({ event: "offsite-failed", reason });
  try {
    noteOffsiteFailure(folder, reason);
  } catch {
    // The folder itself cannot be written; whoever started this sees the exit status.
  }
  process.exitCode = 1;
}
