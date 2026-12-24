import type { JSHandle } from "playwright";

// How an answer leaves a page. What is refused on the scanner's side has
// already filled its memory, so the size is held to in the page; and a page
// can change every function and method there is, but not what an operator does.
//
//   - The answer is written out as one text, each part of it read once and
//     counted as it is added, and that text is what is sent: there is nothing
//     to show to the count and change afterwards.
//   - `JSON.stringify` puts the quotation marks on and is the one thing used
//     there that a page can replace. What it gives back is accepted only if it
//     is a text no longer than it can be.
//   - Nothing is sent through a promise, whose `then` a page can replace, nor
//     as an error, which can be as long as a page likes. The work is started,
//     asked after ("is it done?"), and then its text is fetched: each a plain
//     answer to a plain question.
//
// A page that meddles gets its answer refused, or read as whatever it wrote,
// which is checked like any other (answers.ts).

/** Counted for each list and record beside its text: read back, a small one takes far more room than it is long. */
const EACH = 24;

/** Source of a function `(work, most) => job`, for use in the page. `work` gives the answer, or a promise of it. */
export const HAND_OVER = `((work, most) => {
  const job = { __proto__: null, state: 0, text: "" };
  let left = most;
  const take = (s) => { if ((left -= s.length) < 0) throw 0; return s; };
  const quote = (s) => {
    if (s.length > left) throw 0;
    const q = JSON.stringify(s);
    if (typeof q !== "string" || q.length > 6 * s.length + 2) throw 0;
    return take(q);
  };
  const write = (v, depth) => {
    if (typeof v === "string") return quote(v);
    if (typeof v === "number") return take(v - v === 0 ? "" + v : "null");
    if (typeof v === "boolean") return take(v ? "true" : "false");
    if (typeof v !== "object" || v === null || depth > 60) return take("null");
    if ((left -= ${EACH}) < 0) throw 0;
    let out = "";
    if (Array.isArray(v)) {
      const n = v.length;
      if (typeof n !== "number" || n > left) throw 0;
      for (let i = 0; i < n; i++) out += (i ? take(",") : "") + write(v[i], depth + 1);
      return "[" + out + "]";
    }
    for (const key in v) {
      const one = v[key];
      if (one === undefined || typeof one === "function" || typeof one === "symbol") continue;
      out += (out ? take(",") : "") + quote(key) + take(":") + write(one, depth + 1);
    }
    return "{" + out + "}";
  };
  const finish = (answer) => {
    try {
      const text = answer === undefined ? "" : write(answer, 0);
      job.text = text;
      job.state = 1;
    } catch { job.state = 2; }
  };
  const wait = async (answer) => { try { finish(await answer); } catch { job.state = 2; } };
  try {
    const answer = work();
    if (typeof answer === "object" && answer !== null && typeof answer.then === "function") wait(answer);
    else finish(answer);
  } catch { job.state = 2; }
  return job;
})`;

const ASK_AGAIN_MS = 15;

/** Wait for a job made by `HAND_OVER` and take its answer. Throws when there is none, when it is refused, and when `stopped` says so. */
export async function handedOver(job: JSHandle, most: number, stopped: () => boolean = () => false): Promise<unknown> {
  for (;;) {
    const state = await job.evaluate((j) => ((j as unknown as { state: unknown }).state === 1 ? 1 : (j as unknown as { state: unknown }).state === 0 ? 0 : 2));
    if (state === 1) break;
    if (state !== 0) throw new Error("the page gave no answer, or one that cannot be right");
    if (stopped()) throw new Error("the page's answer is no longer waited for");
    await new Promise((done) => setTimeout(done, ASK_AGAIN_MS));
  }
  const text = await job.evaluate((j) => (j as unknown as { text: string }).text);
  if (typeof text !== "string" || text.length > most) throw new Error("the page gave an answer that cannot be right (its size)");
  return text === "" ? undefined : JSON.parse(text);
}
