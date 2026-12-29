import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import type * as Library from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

const { everyHours, retryMinutes, firstAfterSeconds, lookEverySeconds, timeoutMinutes } = config.recordCheck;

/**
 * Once a day the results that the scores are made of are compared with the
 * ledger, and the ledger with its checkpoints (packages/db/src/record-main.ts).
 * What differs raises an alert, whoever asked for the comparison, once until
 * one finds all well again; and so does a comparison that could not be made.
 */
export function keepRecordChecked({ auth, accounts, files, raise, say }: { auth: typeof Library.auth; accounts: Library.Db; files: { library: string; db: string; accounts: string }; raise: (alert: { kind: string; message: string }) => void; say: (event: Record<string, unknown>) => void }): () => void {
  let stop: (() => void) | null = null;
  let failing = false;
  let notBefore = Date.now() + firstAfterSeconds * 1000;
  const look = () => {
    const last = auth.recordCheck(accounts);
    if (stop || Date.now() < notBefore || (last && Date.now() - Date.parse(last.at) < everyHours * 3_600_000)) return;
    notBefore = Date.now() + retryMinutes * 60_000;
    const child = spawn(process.execPath, [join(dirname(files.library), "record-main.ts")], {
      env: { PATH: process.env.PATH ?? "", TZ: process.env.TZ ?? "", A11YBLICK_DB: files.db, A11YBLICK_ACCOUNTS_DB: files.accounts },
      stdio: ["ignore", "inherit", "inherit"],
      timeout: timeoutMinutes * 60_000,
      killSignal: "SIGKILL",
    });
    stop = () => void child.kill("SIGKILL");
    const ended = (reason: string | null) => {
      if (!stop) return;
      stop = null;
      if (reason === null) return void (failing = false);
      say({ event: "record-not-checked", reason });
      if (!failing) raise({ kind: "record-not-checked", message: `The stored results could not be compared with the scan ledger: ${reason}. It is tried again every ${retryMinutes} minutes.` });
      failing = true;
    };
    child.on("error", (error) => ended(error.message));
    child.on("close", (code, signal) => ended(code === 0 ? null : signal ? `it was stopped before it was done (${signal})` : `it ended with status ${code}`));
  };
  const announce = () => {
    const now = auth.recordCheck(accounts);
    if (!now || now.ok || now.alerted) return;
    raise({ kind: "record-differs", message: `${now.differing} of ${now.pages} stored page results are not what their scan recorded${now.ledgerOk ? "" : ", and the scan ledger does not verify"}. Somebody or something changed the database. Admin, Answers for auditors, says which; scores cannot be relied on until this is explained.` });
    auth.keepRecordCheck(accounts, { ...now, alerted: true });
  };
  const timer = setInterval(() => {
    try {
      announce();
      look();
    } catch (error) {
      say({ event: "record-not-checked", reason: error instanceof Error ? error.message : String(error) });
    }
  }, Math.min(lookEverySeconds, firstAfterSeconds) * 1000);
  timer.unref();
  return () => {
    clearInterval(timer);
    stop?.();
  };
}
