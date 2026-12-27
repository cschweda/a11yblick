import type { ServerResponse } from "node:http";

// Work that holds the server while it is done (a whole site's results are read
// and worked out in one go) is taken in turns: one piece at a time, with every
// other request answered between two pieces, and only so many waiting for one
// account. Without this, one person asking for the same screen sixty times at
// once held up everybody for half a minute.

export class TooMany extends Error {}

export function turns(perAccount: number) {
  const waiting = new Map<number, number>();
  let last: Promise<unknown> = Promise.resolve();
  // `account` null: work already let in (the next part of a download), which waits its turn and is never refused.
  return async function take<T>(account: number | null, work: () => T | Promise<T>): Promise<T> {
    if (account !== null) {
      const mine = waiting.get(account) ?? 0;
      if (mine >= perAccount) throw new TooMany();
      waiting.set(account, mine + 1);
    }
    const before = last;
    let done = () => {};
    last = new Promise<void>((resolve) => (done = resolve));
    try {
      await before;
      // Let what arrived meanwhile be answered first.
      await new Promise((resolve) => setImmediate(resolve));
      return await work();
    } finally {
      done();
      if (account !== null) {
        const left = (waiting.get(account) ?? 1) - 1;
        if (left > 0) waiting.set(account, left);
        else waiting.delete(account);
      }
    }
  };
}

/**
 * Places for each account, or for each link that opens without one: `enter` waits for one and answers with how to give
 * it back. Past `waiting` it refuses.
 */
export function places(atOnce: number, waiting: number) {
  const accounts = new Map<number | string, { inside: number; queue: (() => void)[] }>();
  return async function enter(account: number | string): Promise<() => void> {
    const mine = accounts.get(account) ?? { inside: 0, queue: [] };
    accounts.set(account, mine);
    if (mine.inside < atOnce) mine.inside++;
    else {
      if (mine.queue.length >= waiting) throw new TooMany();
      // The place is handed over by the one who leaves: `inside` stays as it is.
      await new Promise<void>((resolve) => mine.queue.push(resolve));
    }
    let left = false;
    return () => {
      if (left) return;
      left = true;
      const next = mine.queue.shift();
      if (next) return void setImmediate(next);
      if (--mine.inside === 0) accounts.delete(account);
    };
  };
}

/**
 * End an answer that has not been read to its end after `ms`. The connection
 * is closed, so the memory it held is free before its place is given to the
 * next: a place given back while the answer is still held would limit nothing.
 */
export function endAfter(response: ServerResponse, ms: number): void {
  const longest = setTimeout(() => response.destroy(), ms);
  longest.unref();
  response.once("close", () => clearTimeout(longest));
}
