// How an audit in security/audits.json is told in the README, in the app and on a11yblick.com.

/** An audit in plain words, written for it alone; `since`: what has changed later. */
export interface Account { written: string; found: string; fixed: string; left: string; app: string; record: string; unusual: string; since?: string }
/** The parts of it, in the order they are shown, each under its question. */
export const ACCOUNT: { part: "found" | "fixed" | "left" | "app" | "record" | "unusual"; title: string }[] = [
  { part: "found", title: "What was found" },
  { part: "fixed", title: "What was fixed" },
  { part: "left", title: "What was accepted, reduced or left open" },
  { part: "app", title: "How the app was protected on that date" },
  { part: "record", title: "What could honestly be recorded about the websites on that date" },
  { part: "unusual", title: "What the project considers unusual" },
];
/** What is shown of an audit before anything is opened: three short paragraphs, each under its lead. */
export type Brief = [string, string, string];
export const BRIEF = ["Found and done", "How the app stood", "The websites’ scores"] as const;
/**
 * Something audited later and added to an audit. Its findings stand in that audit's list, from number `first` on;
 * what the audit itself said is left as it was written.
 */
export interface Addendum { date: string; title: string; first: string; version: string; audited: string; fixed: string; fixedAt: string; brief: string[]; scope: string; method: string; held: string[] }
/** Its heading, with the numbers of its findings. */
export const addendumTitle = (a: Addendum, findings: { id: string }[]): string => `Addendum: ${a.title} (findings ${a.first} to ${findings.at(-1)!.id})`;
/** The commit that holds the fix of this finding: the addendum's own for one that it added. */
export const fixedIn = (audit: { fixed: string | null; addendum?: Addendum }, id: string): string | undefined => (audit.addendum && Number(id) >= Number(audit.addendum.first) ? audit.addendum.fixed : (audit.fixed ?? undefined));
/** Security faults found and corrected outside an audit, with what was done about each. */
/** `added`: something said later, with its date. The brief stays as it was written. */
export interface Between<F> { id: string; date: string; title: string; version: string; fixed: string; fixedAt: string; brief: string[]; added?: string; findings: F[] }
/** Where each finding stands, counted, those not fixed by number. */
export function standing(findings: { id: string; status: string }[]): string {
  const of = (status: string) => findings.filter((f) => f.status === status);
  const words = ["Mitigated", "Accepted", "Open"].map((status) => ({ status, list: of(status) })).map(({ status, list }) => `${list.length} ${status === "Open" ? "still open" : status.toLowerCase()}${list.length ? ` (${list.map((f) => f.id).join(", ")})` : ""}`);
  return `${findings.length} findings: ${of("Fixed").length} fixed, ${words.join(", ")}.`;
}
