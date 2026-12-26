import type { StatementSync } from "node:sqlite";
import type { Db } from "./open.ts";

// A screen that shows several things of a site works each of them out from
// the same pages. Inside `oneRead` the functions that read those pages do it
// once and are then answered from memory. No caller holds or passes on what
// was read, so none can use it for another site or after it is out of date.

interface Reading {
  written: StatementSync;
  /** what the connection had written when the reading began */
  before: number;
  kept: Map<string, unknown>;
}
const now = new WeakMap<Db, Reading>();
const writes = (statement: StatementSync) => (statement.get() as { n: number }).n;

/**
 * Do `work`, which only reads and is done when it returns, on one state of
 * the database, whatever the worker writes meanwhile; it takes no lock that a
 * writer waits for. Everything remembered is dropped at the end: nothing goes
 * from one request to the next.
 */
export function oneRead<T>(db: Db, work: () => T): T {
  if (now.has(db)) return work();
  const mine = !db.isTransaction;
  if (mine) db.exec("begin");
  try {
    const written = db.prepare("select total_changes() as n");
    now.set(db, { written, before: writes(written), kept: new Map() });
    const made = work();
    if (typeof (made as { then?: unknown } | null | undefined)?.then === "function") {
      (made as unknown as Promise<unknown>).then(undefined, () => {}); // refused below, so its own failure is nobody's
      throw new Error("oneRead() was given work that waits for something: read in one go.");
    }
    return made;
  } finally {
    now.delete(db);
    if (mine && db.isTransaction) db.exec("commit");
  }
}

/**
 * What `read` gives for this site: inside `oneRead` it is read the first time
 * and remembered, anywhere else it is read every time. Once this connection
 * has written anything, nothing is remembered any more, not even what was
 * read since: that write can still be rolled back. What it gives is shared,
 * so nobody may change it: a list put in another order in place throws.
 */
export function once<T>(db: Db, siteId: number, what: string, read: () => T): T {
  const reading = now.get(db);
  if (!reading || writes(reading.written) !== reading.before) return read();
  const key = `${what} ${siteId}`;
  if (!reading.kept.has(key)) reading.kept.set(key, Object.freeze(read()));
  return reading.kept.get(key) as T;
}
