// How an answer leaves a page. What is refused on the scanner's side has
// already filled its memory, so the size is held to in the page; and a page
// can change every function and method there is, but not what an operator does.
//
// So the answer is written out as one text, each part of it read once and
// counted as it is added, and that text is what is sent: there is nothing for
// a page to show to the count and change afterwards. `JSON.stringify` puts the
// quotation marks on and is the one thing used that a page can replace; what
// it gives back is accepted only if it is a text no longer than it can be. A
// page that replaces it gets its answer refused, or read as whatever it wrote,
// which is checked like any other (answers.ts).

const REFUSED = "the page gave an answer that cannot be right (its size)";

/** Source of a function `(work, most) => Promise<string>`, for use in the page. `work` gives the answer. */
export const HAND_OVER = `(async (work, most) => {
  let answer;
  try { answer = await work(); } catch { throw "the page's answer could not be made"; }
  let left = most;
  const quote = (s) => {
    if (s.length > left) throw ${JSON.stringify(REFUSED)};
    const q = JSON.stringify(s);
    if (typeof q !== "string" || q.length > 6 * s.length + 2) throw ${JSON.stringify(REFUSED)};
    return q;
  };
  const take = (s) => { if ((left -= s.length) < 0) throw ${JSON.stringify(REFUSED)}; return s; };
  const write = (v, depth) => {
    if (typeof v === "string") return take(quote(v));
    if (typeof v === "number") return take(v - v === 0 ? "" + v : "null");
    if (typeof v === "boolean") return take(v ? "true" : "false");
    if (typeof v !== "object" || v === null || depth > 60) return take("null");
    let out = "";
    if (Array.isArray(v)) {
      const n = v.length;
      if (typeof n !== "number" || n > left) throw ${JSON.stringify(REFUSED)};
      for (let i = 0; i < n; i++) out += (i ? take(",") : "") + write(v[i], depth + 1);
      return "[" + out + "]";
    }
    for (const key in v) {
      const one = v[key];
      if (one === undefined || typeof one === "function" || typeof one === "symbol") continue;
      out += (out ? take(",") : "") + take(quote(key)) + take(":") + write(one, depth + 1);
    }
    return "{" + out + "}";
  };
  if (answer === undefined) return "";
  return write(answer, 0);
})`;

/** The text back into an answer. Throws when it is not one. */
export function handedOver(text: unknown): unknown {
  if (typeof text !== "string") throw new Error("the page gave an answer that cannot be right (not a text)");
  return text === "" ? undefined : JSON.parse(text);
}
