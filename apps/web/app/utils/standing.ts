import { fmtInt, fmtScore, plural } from "./format.ts";

// The sentences beside a score that depend on the data (design §7.3, §10.5),
// each made here, from the figures, so that a test can hold each to them.

export interface Coverage {
  pagesIncluded: number;
  pagesNotRead: number;
  pagesSetAside: number;
  /** a scan has looked for every page of the site */
  wholeSite: boolean;
  /** addresses past the limits of a scan, and lists of addresses (sitemaps) that it did not read to their end */
  pagesBeyond: number;
  /** addresses robots.txt keeps scanners out of */
  robotsLeftOut: number;
  /** parts of the address the settings leave out, and those they limit scans to */
  partsLeftOut: number;
  onlyParts: number;
}

/** May it be said that every page in scope was read? Only if one looked for them all, and left none it found. */
export const everyPageRead = (c: Coverage): boolean => c.wholeSite && c.pagesNotRead === 0 && c.pagesBeyond === 0 && c.pagesSetAside === 0;

/** What the figure covers, where every page was not read for a reason other than failing to open. */
export function notWhole(c: Coverage, page = "page"): string | null {
  const covers = `This score covers ${plural(c.pagesIncluded, page)}.`;
  if (!c.wholeSite) return `${covers} No scan of the whole site has come to its end yet, so the site may have other ${page}s, and nothing is assumed about them.`;
  if (c.pagesBeyond) return `${covers} The last scan of the whole site left out at least ${plural(c.pagesBeyond, "address", "addresses")} or ${c.pagesBeyond === 1 ? "list" : "lists"} of addresses, which ${c.pagesBeyond === 1 ? "was" : "were"} past the limits set on a scan or did not open. Nothing is assumed about the ${page}s there.`;
  return null;
}

/** What nobody tried to read, because the site's settings or its robots.txt say so. */
export function leftOut(c: Coverage): { lead: string; rest: string }[] {
  const out: { lead: string; rest: string }[] = [];
  if (c.onlyParts) out.push({ lead: `Limited to ${plural(c.onlyParts, "part")} of this address.`, rest: `The site’s settings keep every scan to ${c.onlyParts === 1 ? "that part" : "those parts"}, so no figure here covers the rest of the site.` });
  if (c.partsLeftOut) out.push({ lead: `Left out: ${plural(c.partsLeftOut, "part")} of this address.`, rest: `The site’s settings exclude ${c.partsLeftOut === 1 ? "it" : "them"} from every scan, so no figure here covers ${c.partsLeftOut === 1 ? "it" : "them"}.` });
  if (c.robotsLeftOut) out.push({ lead: `Not read: ${plural(c.robotsLeftOut, "address", "addresses")} that the site’s robots.txt asks automated visitors to leave alone.`, rest: `No figure here covers ${c.robotsLeftOut === 1 ? "it" : "them"}.` });
  return out;
}

export type NoScore = "not-scanned" | "unread" | "no-page" | "waiting" | "nothing" | null;
/** Why a site has no score. */
export function noScoreWords(why: NoScore, c: Pick<Coverage, "pagesIncluded" | "pagesNotRead">, page = "page", unit = "check"): string {
  const all = c.pagesIncluded + c.pagesNotRead;
  switch (why) {
    case "unread":
      return `Not scored: ${fmtInt(c.pagesNotRead)} of ${plural(all, page)} could not be read on the last check.`;
    case "no-page":
      return `Not scored: the last check found no ${page} of this site to test. The addresses it knew are gone, or lead elsewhere.`;
    case "waiting":
      return `No score yet: every ${unit} has a question that no person has judged a pass.`;
    case "nothing":
      return `Not scored: no requirement that the engines test applies to the ${page}s that were read.`;
    default:
      return `No score yet: no check of this site has come to its end.`;
  }
}

interface Figures { score: number | null; passed: number; failed: number; waiting: number }
/**
 * Why a site's score is below both engines' own: the first thing a reader asks
 * about. The tests that wait are given as the reason only when, without them,
 * it would not be. Null when it is not below both.
 */
export function whyBelowBoth(site: Figures, engines: Omit<Figures, "waiting">[]): string | null {
  const { score } = site;
  if (score === null || !engines.length || !engines.every((e) => e.score !== null && score < e.score)) return null;
  const least = Math.min(...engines.map((e) => e.score!));
  const settled = site.passed + site.failed ? Math.round((site.passed / (site.passed + site.failed)) * 1000) / 10 : 0;
  const waits = site.waiting ? `the site’s score counts ${site.waiting === 1 ? "the test that waits" : `the ${fmtInt(site.waiting)} tests that wait`} for a person as not yet passed. ${site.waiting === 1 ? "It is not counted as a failure" : "They are not counted as failures"}.` : "";
  const own = "An engine’s own score covers only the tests that this engine passed or failed.";
  if (settled >= least && waits) return `${own} ${waits[0]!.toUpperCase()}${waits.slice(1)}`;
  const pooled = engines.every((e) => site.failed > e.failed)
    ? `The site’s score counts what either engine found: ${plural(site.failed, "failed test")}, which is more than either engine reported alone.`
    : "The site’s score is worked out test by test, from both engines’ results and the decisions of people. It is not worked out from the two scores.";
  return `${own} ${pooled}${waits ? ` In addition, ${waits}` : ""}${settled < least && waits ? ` Without ${site.waiting === 1 ? "that test" : "those tests"} it would be ${fmtScore(settled)}.` : ""}`;
}

/** How much of what fails or waits is only inside content embedded from another address (design §10.6), as sentences. */
export function embeddedWords(embedded: { failed: number; waiting: number }, failed: number, unit = "check"): { fails: string; waits: string } {
  const such = "content embedded from another address, such as a map, a chart or a video";
  const n = embedded.failed;
  const which = n === failed ? (n === 1 ? `The one failed ${unit}` : `All ${fmtInt(n)} failed ${unit}s`) : `${fmtInt(n)} of the ${fmtInt(failed)} failed ${unit}s`;
  const w = embedded.waiting;
  return { fails: n ? `${which} failed only inside ${such}.` : "", waits: w ? `${plural(w, unit)} ${w === 1 ? "waits" : "wait"} for a person only because of ${n ? "such content" : such}.` : "" };
}

/** How the figure is worked out, from the same counts (design §7.2). */
export function workedOut(site: Figures): string {
  const all = site.passed + site.failed + site.waiting;
  const capped = site.score !== null && site.score < 100 && Math.round((site.passed / all) * 1000) / 10 >= 100;
  return `${fmtInt(site.passed)} of ${plural(all, "test")} ${site.passed === 1 ? "is" : "are"} confirmed as passed, ${fmtInt(site.failed)} failed, and ${fmtInt(site.waiting)} ${site.waiting === 1 ? "waits" : "wait"} for a person.${capped ? ` That share rounds to 100.0. The score is shown as ${fmtScore(site.score)}, because 100 is shown only when nothing is unresolved.` : ""}`;
}

/** Which way a score has gone, and by how much. */
export const moved = (change: number | null): { mark: string; word: string } | null =>
  change === null ? null : change > 0 ? { mark: "▲", word: `Up ${change.toFixed(1)} points` } : change < 0 ? { mark: "▼", word: `Down ${Math.abs(change).toFixed(1)} points` } : { mark: "", word: "No change" };

/** Third-party content on the public summary: what fails in content shown on the site's pages, counted in the score, and the items a person fixes or passes, which are not counted. */
export interface ThirdParty { embedded: { failed: number }; elsewhere: { items: number; confirmed: number; tested: number; failing: number } }
/** At the top of a site's card: how much of each there is. Empty when there is none. */
export const thirdPartyFigure = ({ embedded, elsewhere }: ThirdParty): string => [elsewhere.items ? plural(elsewhere.items, "item") : "", embedded.failed ? plural(embedded.failed, "failed test") : ""].filter(Boolean).join(", ");
/** What the automated test found in the items that are given: every one of them is in one of the three, so that the figures add up. */
export const automated = ({ failing, notScanned, noFailure }: { failing: number; notScanned: number; noFailure: number }): string =>
  [failing ? `${fmtInt(failing)} ${failing === 1 ? "fails" : "fail"}` : "", notScanned ? `${fmtInt(notScanned)} not tested` : "", noFailure ? `${fmtInt(noFailure)} with no failure found` : ""].filter(Boolean).join(", ");
/** The same in a sentence or two, with the figures of the site's card in the app (ThirdPartyCell.vue). */
export function thirdPartyWords({ embedded, elsewhere: { items, confirmed, tested, failing } }: ThirdParty): string {
  const open = items - confirmed;
  const auto = automated({ failing, notScanned: open - tested, noFailure: tested - failing });
  return [
    embedded.failed ? `${plural(embedded.failed, "test")} ${embedded.failed === 1 ? "fails" : "fail"} only in third-party content shown on these pages (in the score).` : "",
    items ? `${plural(items, "item")} from third parties, linked or shown.${confirmed ? ` Passed by a person: ${fmtInt(confirmed)}.` : ""}${auto ? ` ${confirmed ? "Of the others" : "Automated test"}: ${auto}.` : ""}` : "",
  ].filter(Boolean).join(" ");
}

/** What a site's own public page says of it in words (/summary/<name>). */
export interface InWords extends Figures, Pick<Coverage, "pagesIncluded"> {
  name: string;
  scans: number;
  embedded: { failed: number; waiting: number };
  /** third-party content that pages link to or show */
  elsewhere: ThirdParty["elsewhere"];
  pagesNotRead: number;
  pagesBeyond: number;
  first: { score: number; at: string } | null;
  change: number | null;
  files: { count: number; complete: boolean } | null;
}
/** The state of a site in sentences that can be quoted by themselves, each from its figures. `day` writes a date. */
export function inWords(site: InWords, day: (at: string) => string): { heading: string; text: string }[] {
  const { name, score, failed, waiting } = site;
  if (score === null) return [];
  const out = [{ heading: "What was tested", text: `The present score of ${name} covers ${plural(site.pagesIncluded, "web page")}. The site has been checked ${site.scans === 1 ? "once" : `${fmtInt(site.scans)} times`}.` }];
  out.push({ heading: "What was found", text: `The automated WCAG 2.1 AA score is ${fmtScore(score)} out of 100. ${workedOut(site)}` });
  const embedded = embeddedWords(site.embedded, failed, "test");
  const { items, confirmed, tested, failing } = site.elsewhere;
  const others = items - confirmed - (tested - failing);
  const rest = [
    others ? `${plural(others, "item")} of third-party content ${others === 1 ? "fails the automated test or was not tested, and has" : "fail the automated test or were not tested, and have"} to be corrected, or passed by a person.` : "",
    site.pagesNotRead ? `${plural(site.pagesNotRead, "page")} could not be read.` : "",
    site.pagesBeyond ? `At least ${plural(site.pagesBeyond, "address", "addresses")} or lists of addresses ${site.pagesBeyond === 1 ? "was" : "were"} left out of the last scan of the whole site, because of its limits.` : "",
  ];
  out.push({
    heading: "What is left",
    text: failed || waiting || rest.some(Boolean)
      ? [failed ? `${plural(failed, "failed test")} ${failed === 1 ? "has" : "have"} to be corrected.` : "No counted test failed.", embedded.fails, waiting ? `${plural(waiting, "test")} ${waiting === 1 ? "has" : "have"} a question that a person must judge.` : "", ...rest].filter(Boolean).join(" ")
      : `${score === 100 ? "No counted test failed, and no reported Level A or AA question is unresolved." : "No counted test failed, and none waits for a person. The score is below 100 for the reason given beside it."} What automated tests cannot evaluate remains for a person to review.`,
  });
  const way = moved(site.change);
  if (site.first && way) out.push({ heading: "How it has changed", text: `The first score by the present way of scoring was ${fmtScore(site.first.score)}, on ${day(site.first.at)}. The score is now ${fmtScore(score)}. ${site.change === 0 ? "The two are the same." : `That is ${way.word.toLowerCase()}.`}` });
  if (site.files?.count) out.push({ heading: "What the score does not cover", text: `The web pages of this site link to ${site.files.complete ? "" : "at least "}${plural(site.files.count, "file")}, such as PDF and Word documents. Files are not web pages, and are not in the score.` });
  return out;
}

/** What the test of an item of third-party content came to, in a few words. Only what is shown on a page is tested. */
export function thirdResult(c: { kind: string; testable: boolean; linkOnly: boolean; testedAt: string | null; tried: boolean; elements: number; waiting: number }): string {
  if (!c.testable) return c.linkOnly ? "Linked, so not tested" : `Not tested: a program cannot judge the ${c.kind.toLowerCase()}`;
  if (c.elements) return "Fails the automated test";
  if (c.testedAt === null) return c.tried ? "Could not be tested" : "Not tested yet";
  return c.waiting ? `No failure found, and ${plural(c.waiting, "question")} only a person can answer` : "No failure found";
}
