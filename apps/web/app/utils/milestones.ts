// What a numbered dotted line on a score chart means, in plain words: which
// part of the way of testing or scoring changed there, what the change was and
// why (design §7.6). Asked for on December 30, 2026: a line that nobody can
// read the reason for makes a reader doubt the score.
//
// The versions come from the scores themselves, as they were stamped
// (`toolsChanged`, packages/db/src/views.ts). What a formula says comes from
// the list of formulas. A new `scanning.revision` needs its entry in SCANNER;
// apps/web/test/milestones.test.ts fails until it has one.
import { FORMULAS } from "./formulas.ts";

export interface Milestone {
  title: string;
  what: string;
  why: string;
  /** the number of a formula, for a link to it */
  formula?: number;
}

export const SCANNER: Record<number, { what: string; why: string }> = {
  2: { what: "Content embedded in a page, such as a map or a form, is scrolled through before the page is tested.", why: "Some of it loads only when it is scrolled to, so earlier scans had not reached all of it." },
  3: { what: "Two faults of color are now looked for: a page that sets only one of text color and background color, and a link that is hard to tell from the text around it.", why: "Neither engine reports them, so a site could reach 100 with such a fault on it." },
};

/** "0.1.0 / trust 0.1.0 / exceptions 1 / scanning 3", in parts. */
const parts = (text: string) => {
  const [map, ...rest] = text.split(" / ");
  return { map: map!, ...Object.fromEntries(rest.map((p) => p.split(" ") as [string, string])) } as { map: string; trust?: string; exceptions?: string; scanning?: string };
};
const fromTo = (before: string | undefined, after: string | undefined) => (before && after ? ` (version ${before} to ${after})` : "");

function one(kind: string, before: string, after: string): Milestone[] {
  if (kind === "score formula") {
    const passed = FORMULAS.filter((f) => f.id > Number(before) && f.id <= Number(after));
    if (passed.length) return passed.map((f) => ({ title: `Formula ${f.id} came into use`, what: f.what, why: f.why, formula: f.id }));
    return [{ title: "The scoring formula changed", what: `Formula ${before} was replaced by formula ${after}.`, why: "The changelog gives the reason." }];
  }
  if (kind === "engines") return [{ title: "The testing engines were updated", what: `From ${before} to ${after}.`, why: "The makers of the engines correct and add tests, so a new version can report more, or less, on the same page." }];
  const [was, is] = [parts(before), parts(after)];
  const out: Milestone[] = [];
  if (was.map !== is.map) out.push({ title: "The list of WCAG requirements behind each test changed", what: `This list says which WCAG requirement each test of the engines belongs to${fromTo(was.map, is.map)}.`, why: "The changelog gives the reason." });
  if (was.trust !== is.trust) out.push({ title: "The list of rules that decide alone changed", what: `A rule that gave a wrong result on the W3C’s own test pages does not decide alone${fromTo(was.trust, is.trust)}.`, why: "The rules were measured again on the W3C’s test pages." });
  if (was.exceptions !== is.exceptions)
    out.push({ title: was.exceptions ? "The list of exceptions changed" : "The list of exceptions came into use", what: `An engine’s failure is not counted where it is a kind of case that the W3C’s own rule passes, no other engine fails it, and the case is on the published list${fromTo(was.exceptions, is.exceptions)}.`, why: "Such a report is a false alarm, and would have lowered the score of a page without that fault." });
  if (was.scanning !== is.scanning) {
    // Stamped from 2 on: without it, 1.
    const [from, to] = [Number(was.scanning ?? 1), Number(is.scanning ?? 1)];
    const known = Object.entries(SCANNER).filter(([n]) => Number(n) > from && Number(n) <= to);
    if (known.length) out.push(...known.map(([, s]) => ({ title: "The scanner looks for more", ...s })));
    else out.push({ title: "The scanner changed", what: `Its version went from ${from} to ${to}.`, why: "The changelog gives the reason." });
  }
  return out;
}

/** From the versions two scores differ in ("rule map: … → …; score formula: 5 → 6") to what that was. */
export function milestones(change: string): Milestone[] {
  return change.split("; ").flatMap((part) => {
    const m = /^([^:]+): (.*) → (.*)$/.exec(part);
    return m ? one(m[1]!, m[2]!, m[3]!) : [{ title: "The way of testing changed", what: part, why: "The changelog gives the reason." }];
  });
}

/** What each numbered line is called, in order: one name for each score that says its tools changed. */
export const lineNames = (tools: (string | null)[]): string[] => tools.flatMap((t) => (t ? [[...new Set(milestones(t).map((m) => m.title))].join("; ")] : []));

/** The line nearest to the pointer, counted from 0, if one is within reach. Places in pixels. */
export function lineAt(lines: number[], pointer: number, reach: number): number | null {
  let nearest: number | null = null;
  lines.forEach((place, i) => {
    if (Math.abs(place - pointer) <= reach && (nearest === null || Math.abs(place - pointer) < Math.abs(lines[nearest]! - pointer))) nearest = i;
  });
  return nearest;
}

/** The places of the lines on a chart, with numbers that stand too close together joined ("2–3"), and which lines each stands for, counted from 0. */
export function lineLabels(at: number[], closest = 3.4): { left: number; text: string; from: number; to: number }[] {
  const groups: { from: number; to: number; first: number; last: number }[] = [];
  at.forEach((left, i) => {
    const near = groups.at(-1);
    if (near && left - near.last < closest) Object.assign(near, { to: i + 1, last: left });
    else groups.push({ from: i + 1, to: i + 1, first: left, last: left });
  });
  return groups.map((g) => ({ left: (g.first + g.last) / 2, text: g.from === g.to ? String(g.from) : `${g.from}–${g.to}`, from: g.from - 1, to: g.to - 1 }));
}
