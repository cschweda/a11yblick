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

type OffsiteReport = Library.OffsiteReport;

const { lookEverySeconds, timeoutMinutes, retryMinutes } = config.retention.nightly;
const offsite = config.retention.offsite;

export interface KeeperOptions {
  due: () => boolean;
  /** what was last noted as having gone wrong, if nothing has worked since */
  failure: () => NightlyReport["failure"];
  noteFailure: (reason: string) => void;
  /** take one; `reason` says how the program ended when it did not work */
  run: (asked: boolean) => Promise<{ ok: boolean; reason: string }>;
  raise: (alert: { kind: string; message: string }) => void;
  /** what is raised when they begin to fail */
  alert: (reason: string) => { kind: string; message: string };
}

/** Starts a backup when one is due, one at a time, and raises an alert when they begin to fail. */
export class BackupKeeper {
  running = false;
  private readonly options: KeeperOptions;

  constructor(options: KeeperOptions) {
    this.options = options;
  }

  /** `asked`: a person asked for one, so it is not waited for until it is due. */
  async look(asked = false): Promise<void> {
    const { due, failure, noteFailure, run, raise, alert } = this.options;
    if (this.running || (!asked && !due())) return;
    this.running = true;
    try {
      const before = failure();
      const { ok, reason } = await run(asked);
      if (ok) return;
      // The program notes its own failure, unless it was stopped before it could.
      if (failure()?.at === before?.at) noteFailure(reason);
      if (!before) raise(alert(failure()?.reason ?? reason));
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

/** Whether any part of a second place is set: half of it is a fault to report, and not "off". */
const offsiteSet = (lib: Lib): boolean => lib.OFFSITE_SETTINGS.some((name) => process.env[name]?.trim());

let offsiteKeeper: BackupKeeper | null = null;

/** The copies in the second place, for an admin's status page; null where none is set up. `sending`: one is on its way. */
export function copiesReport(lib: Lib): (OffsiteReport & { sending: boolean }) | null {
  const root = backupsRoot();
  return root && offsiteSet(lib) ? { ...lib.offsiteReport(lib.nightlyFolder(root)), sending: offsiteKeeper?.running ?? false } : null;
}

/** Take a backup and send it now. False when there is no second place, or one is on its way. */
export function sendCopyNow(): boolean {
  if (!offsiteKeeper || offsiteKeeper.running) return false;
  void offsiteKeeper.look(true).catch(() => {}); // it notes its own failure, and the page shows it
  return true;
}

/** See to the backups for as long as the web app runs. `library` is where @a11yblick/db was found. */
export function keepBackups(options: { lib: Lib; library: string; db: string; accounts: string; raise: KeeperOptions["raise"]; say: (event: Record<string, unknown>) => void }): () => void {
  const root = backupsRoot();
  if (!root) return () => {};
  const { lib, say } = options;
  const folder = lib.nightlyFolder(root);
  const running = new Set<() => void>();
  // Each has only what it needs: the keys of the second place go to the program that sends, and to no other.
  const start = (program: string, args: string[], keys: Record<string, string>, minutes: number) =>
    new Promise<{ ok: boolean; reason: string }>((resolve) => {
      const child = spawn(process.execPath, [join(dirname(options.library), program), ...args], {
        env: { PATH: process.env.PATH ?? "", TZ: process.env.TZ ?? "", A11YBLICK_DB: options.db, A11YBLICK_ACCOUNTS_DB: options.accounts, A11YBLICK_BACKUPS: root, ...keys },
        stdio: ["ignore", "inherit", "inherit"],
        timeout: minutes * 60_000,
        killSignal: "SIGKILL",
      });
      const stop = () => void child.kill("SIGKILL");
      running.add(stop);
      child.on("error", (error) => (running.delete(stop), resolve({ ok: false, reason: `it could not be started: ${error.message}` })));
      child.on("close", (code, signal) => (running.delete(stop), resolve({ ok: code === 0, reason: signal ? `it was stopped before it was done (${signal})` : `it ended with status ${code}` })));
    });
  const nightly = new BackupKeeper({
    due: () => lib.nightlyDue(folder),
    failure: () => lib.nightlyReport(folder).failure,
    noteFailure: (reason) => lib.noteNightlyFailure(folder, reason),
    raise: options.raise,
    alert: (reason) => ({ kind: "backup-failed", message: `The nightly backup failed: ${reason}. It is tried again every ${retryMinutes} minutes. The Status page says when one has worked.` }),
    run: () => start("nightly-main.ts", [], {}, timeoutMinutes),
  });
  const keepers = [nightly];
  if (offsiteSet(lib)) {
    offsiteKeeper = new BackupKeeper({
      due: () => !nightly.running && lib.offsiteDue(folder),
      failure: () => lib.offsiteReport(folder).failure,
      noteFailure: (reason) => lib.noteOffsiteFailure(folder, reason),
      raise: options.raise,
      alert: (reason) => ({ kind: "offsite-failed", message: `The weekly copy of the backups in a second place failed: ${reason}. It is tried again every ${offsite.retryMinutes} minutes. The Status page says when one has worked.` }),
      run: (asked) => start("offsite-main.ts", asked ? ["--fresh"] : [], Object.fromEntries(lib.OFFSITE_SETTINGS.map((name) => [name, process.env[name] ?? ""])), offsite.timeoutMinutes),
    });
    keepers.push(offsiteKeeper);
  }
  const look = () => {
    for (const keeper of keepers) keeper.look().catch((error: unknown) => say({ event: "backup-not-kept", reason: error instanceof Error ? error.message : String(error) }));
  };
  look();
  const timer = setInterval(look, lookEverySeconds * 1000);
  timer.unref();
  return () => {
    clearInterval(timer);
    for (const stop of running) stop();
  };
}
