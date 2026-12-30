import { sameAsShown, shownKey } from "./shown.ts";
import type { Db } from "./open.ts";
import { NOT_FRAMED } from "./embeds.ts";
import { judged } from "./store.ts";

// Links and buttons that show a symbol and no words (design §5.9).
//
// WCAG 2.5.3 asks that the words a control shows are in the name it is
// announced by. An arrow that leads back from a footnote shows no words, and
// axe-core cannot tell a symbol from a text, so it asks. One person may answer
// for all of them at once. It is still a person's verdict.

const CHECK = "label-in-name";
const ENTITY: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&" };
const plain = (html: string) => html.replace(/&(?:lt|gt|quot|amp);/g, (e) => ENTITY[e]!);

/** What a stored element shows and the name it carries, when it shows a symbol and nothing else; else null. */
function symbolOf(html: string | null): { symbol: string; name: string } | null {
  const whole = /^<([a-z][a-z0-9-]*)((?:\s[^<>]*)?)>([\s\S]*)<\/\1>$/i.exec(html?.trim() ?? "");
  if (!whole) return null; // no element, or one that was cut short
  const [, , attrs, inside] = whole as unknown as [string, string, string, string];
  // Anything that can show words of its own.
  if (/<(?:img|svg|picture|video|canvas|object|embed|iframe|input|select|textarea)\b/i.test(inside)) return null;
  // Named by another element, whose words are not known here.
  if (/\saria-labelledby="/i.test(attrs)) return null;
  const name = plain(/\saria-label="([^"]*)"/i.exec(attrs)?.[1] ?? "").trim();
  if (!/\p{L}{2}/u.test(name)) return null;
  const symbol = plain(inside.replace(/<[^<>]*>/g, "")).trim();
  // Symbols and punctuation, with what only changes how they are drawn. "…" may stand for text that was left out.
  if (!/[\p{S}\p{P}]/u.test(symbol) || !/^[\p{S}\p{P}\p{M}\p{Cf}\s]+$/u.test(symbol) || symbol.includes("…")) return null;
  return { symbol, name };
}

export const isSymbolOnly = (html: string | null): boolean => symbolOf(html) !== null;

/** Whether a pass given to all of them still holds for what a later scan found. */
export const symbolStands = (label: string, html: string | null): boolean => label === "needs-review" && isSymbolOnly(html);

interface HowMany {
  elements: number;
  items: number;
}
export interface SymbolsOnly {
  waiting: HowMany & { shown: string };
  /** passed this way, and standing */
  passed: HowMany;
  /** the symbols that wait, those on the most elements first, each with one element's name as an example */
  shows: { symbol: string; elements: number; name: string }[];
}

type Row = { id: number; node_path: string | null; snippet: string | null };
const waiting = (db: Db, siteId: number): Row[] =>
  (db.prepare(`select id, node_path, snippet from review_items r where site_id = ? and present = 1 and check_id = ? and agreement = 'needs-review' and verdict = 'unreviewed' and ${NOT_FRAMED} order by id`).all(siteId, CHECK) as unknown as Row[]).filter((r) => isSymbolOnly(r.snippet));
/** The same element on several pages is one, as in the list. */
const keyOf = (r: Row) => JSON.stringify([r.node_path, r.snippet]);
const countOf = (rows: Row[]): HowMany => ({ elements: new Set(rows.map(keyOf)).size, items: rows.length });

const shownOf = (rows: Row[]): string => shownKey(rows.map((r) => `${r.id} ${r.snippet ?? ""}`));

export function symbolsOnly(db: Db, siteId: number): SymbolsOnly {
  const open = waiting(db, siteId);
  const shows = new Map<string, { symbol: string; elements: number; name: string }>();
  for (const r of new Map(open.map((row) => [keyOf(row), row])).values()) {
    const { symbol, name } = symbolOf(r.snippet)!;
    const one = shows.get(symbol);
    if (one) one.elements++;
    else shows.set(symbol, { symbol, elements: 1, name });
  }
  const passed = db.prepare("select id, node_path, snippet from review_items where site_id = ? and present = 1 and basis = 'symbol'").all(siteId) as unknown as Row[];
  return { waiting: { ...countOf(open), shown: shownOf(open) }, passed: countOf(passed), shows: [...shows.values()].sort((a, b) => b.elements - a.elements) };
}

/** One person's pass for all of them. Never writes over a verdict. */
export function passSymbols(db: Db, siteId: number, reviewer: string, shown?: string): number {
  return judged(db, siteId, "every link and button that shows only a symbol was passed", () => {
    const rows = waiting(db, siteId);
    sameAsShown(shownOf(rows), shown);
    const at = new Date().toISOString();
    const pass = db.prepare("update review_items set verdict = 'pass', reviewer = ?, note = null, reviewed_at = ?, basis = 'symbol', reopen_scan = null where id = ? and verdict = 'unreviewed'");
    return rows.reduce((n, r) => n + Number(pass.run(reviewer, at, r.id).changes), 0);
  });
}

/** Take back every pass given that way. */
export function withdrawSymbols(db: Db, siteId: number): number {
  return judged(db, siteId, "the passes given to what shows only a symbol were taken back", () => Number(db.prepare("update review_items set verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null where site_id = ? and basis = 'symbol'").run(siteId).changes));
}
