import type { CDPSession } from "playwright";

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
//   - The questions go over the browser's own protocol. Playwright's way of
//     running a function in a page uses the page's `eval`.
//   - What came is counted once more on this side before it is read.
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

/** Room the lists, records and values in a JSON text take, by the marks that begin and part them; for a text of any origin. */
export function roomOf(text: string): number {
  let room = text.length;
  let inText = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inText) {
      if (c === 92) i++;
      else if (c === 34) inText = false;
    } else if (c === 34) inText = true;
    else if (c === 91 || c === 123) room += EACH;
  }
  return room;
}

/** What a page's own scripts cannot stand between: the browser's protocol. */
type Protocol = Pick<CDPSession, "send">;

/** Run an expression that gives a record, and get a reference to it and none of what it holds. */
export async function begin(session: Protocol, expression: string): Promise<string> {
  const { result, exceptionDetails } = await session.send("Runtime.evaluate", { expression: `(() => { try { return ${expression}; } catch { return null; } })()`, returnByValue: false });
  if (exceptionDetails || !result.objectId) throw new Error("the page would not let the scanner work in it");
  return result.objectId;
}

/** Call a function on a record, with what a question needs. The function is ours, and gives a record or a short answer. */
async function call(session: Protocol, objectId: string, functionDeclaration: string, args: unknown[], returnByValue: boolean) {
  const { result, exceptionDetails } = await session.send("Runtime.callFunctionOn", { objectId, functionDeclaration, arguments: args.map((value) => ({ value })), returnByValue });
  if (exceptionDetails) throw new Error("the page would not let the scanner work in it");
  return result;
}

/** Start a job on a record that holds `api` and `handOver`. */
export async function start(session: Protocol, objectId: string, method: string, args: unknown[], most: number): Promise<string> {
  const { objectId: job } = await call(session, objectId, "function (method, args, most) { const api = this.api; return this.handOver(() => api[method](...args), most); }", [method, args, most], false);
  if (!job) throw new Error("the page would not let the scanner work in it");
  return job;
}

/** The same, about elements the browser has named: a method that takes a list of elements, and one more thing. */
export async function startOn(session: Protocol, objectId: string, method: string, backendNodeIds: number[], arg: unknown, most: number): Promise<string> {
  const elements: { objectId: string }[] = [];
  for (const backendNodeId of backendNodeIds) elements.push({ objectId: (await session.send("DOM.resolveNode", { backendNodeId })).object.objectId! });
  const { result, exceptionDetails } = await session.send("Runtime.callFunctionOn", {
    objectId,
    functionDeclaration: "function (method, arg, most, ...elements) { const api = this.api; return this.handOver(() => api[method](elements, arg), most); }",
    arguments: [{ value: method }, { value: arg }, { value: most }, ...elements],
    returnByValue: false,
  });
  if (exceptionDetails || !result.objectId) throw new Error("the page would not let the scanner work in it");
  return result.objectId;
}

/** Wait for a job made by `HAND_OVER` and take its answer. Throws when there is none, when it is refused, and when `stopped` says so. */
export async function handedOver(session: Protocol, job: string, most: number, stopped: () => boolean = () => false): Promise<unknown> {
  try {
    for (;;) {
      const { value: state } = await call(session, job, "function () { return this.state === 1 ? 1 : this.state === 0 ? 0 : 2; }", [], true);
      if (state === 1) break;
      if (state !== 0) throw new Error("the page gave no answer, or one that cannot be right");
      if (stopped()) throw new Error("the page's answer is no longer waited for");
      await new Promise((done) => setTimeout(done, ASK_AGAIN_MS));
    }
    const { value: text } = await call(session, job, "function (most) { const t = this.text; return typeof t === 'string' && t.length <= most ? t : null; }", [most], true);
    if (typeof text !== "string" || roomOf(text) > most) throw new Error("the page gave an answer that cannot be right (its size)");
    return text === "" ? undefined : JSON.parse(text);
  } finally {
    void session.send("Runtime.releaseObject", { objectId: job }).catch(() => {});
  }
}
