import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type * as Library from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// The nightly backup (design §13.3). The web app sees to it because it is the
// one part that can read both databases and write to the backups, and because
// then it runs on every install, with nothing to set up on the server. The
// work is done in a process of its own (packages/db/src/nightly-main.ts):
// checking a database holds a thread for as long as it takes.

type Lib = typeof Library;
type NightlyReport = Library.NightlyReport;

const { lookEverySeconds, timeoutMinutes, retryMinutes } = config.retention.nightly;

export interface KeeperOptions {
  due: () => boolean;
  /** what was last noted as having gone wrong, if nothing has worked since */
  failure: () => NightlyReport["failure"];
  noteFailure: (reason: string) => void;
  /** take one; `reason` says how the program ended when it did not work */
  run: () => Promise<{ ok: boolean; reason: string }>;
  raise: (alert: { kind: string; message: string }) => void;
}

/** Starts a backup when one is due, one at a time, and raises an alert when they begin to fail. */
export class NightlyKeeper {
  private running = false;
  private readonly options: KeeperOptions;

  constructor(options: KeeperOptions) {
    this.options = options;
  }

  async look(): Promise<void> {
    const { due, failure, noteFailure, run, raise } = this.options;
    if (this.running || !due()) return;
    this.running = true;
    try {
      const before = failure();
      const { ok, reason } = await run();
      if (ok) return;
      // The program notes its own failure, unless it was stopped before it could.
      if (failure()?.at === before?.at) noteFailure(reason);
      if (!before) raise({ kind: "backup-failed", message: `The nightly backup failed: ${failure()?.reason ?? reason}. It is tried again every ${retryMinutes} minutes. The Status page says when one has worked.` });
    } finally {
      this.running = false;
    }
  }
}

/** Where backups are kept, or null on a machine that has no such place (development). */
export function backupsRoot(): string | null {
  const container = config.paths.container.backups;
  return process.env.A11YBLICK_BACKUPS?.trim() || (existsSync(container) ? container : null);
}

/** For an admin's status page; null where no backups are kept. */
export function backupReport(lib: Lib): NightlyReport | null {
  const root = backupsRoot();
  return root ? lib.nightlyReport(lib.nightlyFolder(root)) : null;
}

/** See to the nightly backup for as long as the web app runs. `library` is where @a11yblick/db was found. */
export function keepBackups(options: { lib: Lib; library: string; db: string; accounts: string; raise: KeeperOptions["raise"]; say: (event: Record<string, unknown>) => void }): () => void {
  const root = backupsRoot();
  if (!root) return () => {};
  const { lib, say } = options;
  const folder = lib.nightlyFolder(root);
  let stop = () => {};
  const keeper = new NightlyKeeper({
    due: () => lib.nightlyDue(folder),
    failure: () => lib.nightlyReport(folder).failure,
    noteFailure: (reason) => lib.noteNightlyFailure(folder, reason),
    raise: options.raise,
    run: () =>
      new Promise((resolve) => {
        // Only what it needs: no key of the web app's goes with it.
        const child = spawn(process.execPath, [join(dirname(options.library), "nightly-main.ts")], {
          env: { PATH: process.env.PATH ?? "", TZ: process.env.TZ ?? "", A11YBLICK_DB: options.db, A11YBLICK_ACCOUNTS_DB: options.accounts, A11YBLICK_BACKUPS: root },
          stdio: ["ignore", "inherit", "inherit"],
          timeout: timeoutMinutes * 60_000,
          killSignal: "SIGKILL",
        });
        stop = () => child.kill("SIGKILL");
        child.on("error", (error) => resolve({ ok: false, reason: `it could not be started: ${error.message}` }));
        child.on("close", (code, signal) => resolve({ ok: code === 0, reason: signal ? `it was stopped before it was done (${signal})` : `it ended with status ${code}` }));
      }),
  });
  const look = () => void keeper.look().catch((error: unknown) => say({ event: "backup-not-kept", reason: error instanceof Error ? error.message : String(error) }));
  look();
  const timer = setInterval(look, lookEverySeconds * 1000);
  timer.unref();
  return () => {
    clearInterval(timer);
    stop();
  };
}
