import type { ContrastMeasure, PopUp } from "@a11yblick/scan-core";
import type { EngineNote, Pair } from "./store.ts";

// Reading what is kept as JSON in the scan database. The worker writes it and
// runs other people's pages, so a value may be anything at all: one that is
// not what it should be is read as missing, and never stops a screen that
// shows other pages and other sites too.

type Loose = Record<string, unknown>;
const isRecord = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);

/** The value, or null when it is not JSON. */
export function stored(text: string | null | undefined): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export const storedRecord = (text: string | null | undefined): Loose => {
  const v = stored(text);
  return isRecord(v) ? v : {};
};
export const storedRecords = (text: string | null | undefined): Loose[] => {
  const v = stored(text);
  return Array.isArray(v) ? v.filter(isRecord) : [];
};
/** The texts in a list of texts. */
export const storedTexts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);
export const storedNumber = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

const OUTCOMES = new Set(["passed", "failed", "needsReview", "notApplicable"]);

/** A page's outcome for each success criterion; null when it has none, or one of them cannot be read: to leave that one out could hide a failure. */
export function storedPairs(text: string | null | undefined): Record<string, Pair> | null {
  const v = stored(text);
  if (!isRecord(v)) return null;
  const out: Record<string, Pair> = {};
  for (const [criterion, pair] of Object.entries(v)) {
    if (!/^\d\.\d{1,2}\.\d{1,2}$/.test(criterion)) continue;
    if (!isRecord(pair) || !OUTCOMES.has(pair.outcome as string) || (Array.isArray(pair.asks) && !pair.asks.every((id) => Number.isInteger(id)))) return null;
    out[criterion] = { outcome: pair.outcome as Pair["outcome"], issues: Array.isArray(pair.issues) ? pair.issues.filter((id) => Number.isInteger(id)) : [], ...(pair.alsoPassed === true ? { alsoPassed: true as const } : {}), ...(Array.isArray(pair.asks) ? { asks: pair.asks.filter((id) => Number.isInteger(id)) } : {}) };
  }
  return out;
}

/** What each engine made of each criterion on a page. */
export function storedComparison<T extends { criterion: string; alfa: { outcome: string }; axe: { outcome: string } }>(text: string | null | undefined): T[] {
  return comparisonOf(stored(text));
}

/** The same, of a list already read. */
export function comparisonOf<T extends { criterion: string; alfa: { outcome: string }; axe: { outcome: string } }>(list: unknown): T[] {
  return (Array.isArray(list) ? list.filter(isRecord) : []).filter((c) => typeof c.criterion === "string" && [c.alfa, c.axe].every((e) => isRecord(e) && typeof e.outcome === "string")) as unknown as T[];
}

/** A record in which each of these is a number, or null. */
export function storedNumbers<T>(text: string | null | undefined, ...names: (keyof T & string)[]): T | null {
  const v = stored(text);
  return isRecord(v) && names.every((name) => typeof v[name] === "number" && Number.isFinite(v[name])) ? (v as T) : null;
}

export function storedMeasure(text: string | null | undefined): ContrastMeasure | null {
  const v = storedNumbers<ContrastMeasure>(text, "ratio", "required");
  return v && typeof v.text === "string" && typeof v.background === "string" && (v.written === undefined || typeof v.written === "string") && (v.suggestion === null || v.suggestion === undefined || typeof v.suggestion === "string") ? v : null;
}

/** What each engine said about an element. */
export const storedNotes = (text: string | null | undefined): EngineNote[] => storedRecords(text).filter((n) => [n.engine, n.rule, n.outcome, n.message].every((v) => typeof v === "string") && (n.frame === undefined || typeof n.frame === "string")) as unknown as EngineNote[];

export function storedVersions(text: string | null | undefined): Record<string, string> | null {
  const v = stored(text);
  return isRecord(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string")) : null;
}

/** How many of each. */
export const storedCounts = (text: string | null | undefined): Record<string, number> => Object.fromEntries(Object.entries(storedRecord(text)).map(([name, n]) => [name, storedNumber(n)]));

/** A box that stood in front of a page (design §5.15); null when there was none, or it cannot be read. */
export function storedPopUp(text: string | null | undefined): PopUp | null {
  const v = stored(text);
  if (!isRecord(v)) return null;
  return { behind: Math.max(0, storedNumber(v.behind)), buttons: storedTexts(v.buttons).slice(0, 10), pressed: typeof v.pressed === "string" ? v.pressed : null };
}

/** Who had passed an item that a scan opened again. */
export function storedReopened(text: string | null | undefined): { by: string; at: string; scan: number; on: string } | null {
  const r = storedRecord(text);
  return r && typeof r.by === "string" && typeof r.at === "string" && typeof r.scan === "number" && typeof r.on === "string" ? { by: r.by, at: r.at, scan: r.scan, on: r.on } : null;
}
