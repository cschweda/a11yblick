import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface WorkerPlace {
  /** is the lock still the file it was taken on? Deleted or replaced, it keeps nobody out any more. */
  held(): boolean;
  leave(): void;
}

/** The database's own path, whatever link it was reached by, also before it exists. */
function truePath(dbPath: string): string {
  try {
    return realpathSync(dbPath);
  } catch {
    return join(realpathSync(dirname(dbPath)), basename(dbPath));
  }
}

/**
 * The one worker's place. The limit on scans at once is kept by the worker,
 * so a second worker on the same database would double it. Whoever holds the
 * lock on this small file is the worker; the operating system lets it go the
 * moment that process ends, however it ends, so nothing is left to clear up.
 * Null: another worker has it. Throws, saying why, when the file cannot be
 * locked at all: a worker that is not sure does not scan.
 */
export function takeWorkerPlace(dbPath: string): WorkerPlace | null {
  const path = `${truePath(dbPath)}.worker-lock`;
  const wrong = (why: string) => new Error(`the scanner's lock ${path} cannot be used: ${why}. Remove it while no scanner runs, and start again`);
  let inode: number;
  try {
    // Made here if need be. A file that can only be read would be "locked" by everybody at once. The scanner,
    // which opens unknown pages, can write to this folder: a link it left is not followed, nor a pipe waited for.
    const { O_RDWR, O_CREAT, O_NOFOLLOW, O_NONBLOCK } = constants;
    const file = openSync(path, O_RDWR | O_CREAT | O_NOFOLLOW | O_NONBLOCK, 0o600);
    const facts = fstatSync(file);
    closeSync(file);
    if (!facts.isFile()) throw new Error("it is not a file");
    inode = facts.ino;
  } catch (error) {
    throw wrong(error instanceof Error ? error.message : String(error));
  }
  const lock = new DatabaseSync(path);
  try {
    lock.exec("pragma busy_timeout = 0; begin exclusive");
  } catch (error) {
    lock.close();
    const message = error instanceof Error ? error.message : String(error);
    if (/locked|busy/i.test(message)) return null;
    throw wrong(message);
  }
  const held = () => {
    try {
      const now = lstatSync(path);
      return now.isFile() && now.ino === inode;
    } catch {
      return false;
    }
  };
  if (!held()) {
    lock.close();
    throw wrong("it was replaced while it was opened");
  }
  return { held, leave: () => lock.close() };
}
