import { DatabaseSync } from "node:sqlite";

/**
 * The one worker's place. The limit on scans at once is kept by the worker,
 * so a second worker on the same database would double it. Whoever holds the
 * lock on this small file is the worker; the operating system lets it go the
 * moment that process ends, however it ends, so nothing is left to clear up.
 * Null: another worker has it. The answer gives the place back.
 */
export function takeWorkerPlace(dbPath: string): (() => void) | null {
  const lock = new DatabaseSync(`${dbPath}.worker-lock`);
  try {
    lock.exec("pragma busy_timeout = 0; begin exclusive");
  } catch (error) {
    lock.close();
    if (/locked|busy/i.test(error instanceof Error ? error.message : "")) return null;
    throw error;
  }
  return () => lock.close();
}
