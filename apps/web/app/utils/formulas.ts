// Every version of the rule that calculates the score, in plain words, once,
// for the app (pages/technical.vue) and for a11yblick.com (apps/site/src/build.ts).
// Asked for on December 29, 2026: a reader who sees "Formula 6" beside a score
// has to be able to find out what it is and why there were others.
//
// The figures of the examples are calculated here, not typed. A new version of
// the rule (FORMULA_VERSION, packages/scan-core/src/score.ts) needs its entry
// here; apps/web/test/formulas.test.ts fails until it has one, and compares the
// newest with the rule the scanner uses.

/** What the tests came to, for an example. */
export interface Tally {
  /** passed, with no question open */
  passed: number;
  /** something on the page passed it, and a question about it is open */
  passedAndAsked: number;
  /** a question is open, and nothing passed it */
  asked: number;
  failed: number;
}
export interface Formula {
  id: number;
  since: string;
  release: string;
  rule: string;
  /** what this version changed, for someone who sees only its line on a chart */
  what: string;
  why: string;
  score: (t: Tally) => number;
}

const tenth = (n: number, of: number) => Math.round((n / of) * 1000) / 10;
const atMost = (score: number, left: boolean) => (left && score >= 100 ? 99.9 : score);
const open = (t: Tally) => t.passedAndAsked + t.asked;
const early = (t: Tally) => tenth(t.passed + t.passedAndAsked, t.passed + t.passedAndAsked + t.failed);

export const FORMULAS: Formula[] = [
  {
    id: 1,
    since: "2026-12-18",
    release: "Before the first release",
    rule: "The checks passed, divided by the checks passed and failed, out of 100. A check counted as passed when something on the page passed it and nothing failed it.",
    what: "The score is the checks passed, divided by the checks passed and failed.",
    why: "The first version.",
    score: early,
  },
  {
    id: 2,
    since: "2026-12-20",
    release: "Version 0.1.0",
    rule: "As formula 1. If any check failed, the score is 99.9 at most.",
    what: "If any check failed, the score is 99.9 at most.",
    why: "One failure in 2,000 checks is 99.95, which was rounded to 100.0. A site with a failure could therefore show 100.",
    score: (t) => atMost(early(t), t.failed > 0),
  },
  {
    id: 3,
    since: "2026-12-25",
    release: "Version 1.0.31",
    rule: "As formula 2. The score is also 99.9 at most while a question waits for a person, a person has judged one a failure, or a page could not be read.",
    what: "100 is given only when nothing is left to do: no question waits for a person, none was judged a failure, and every page could be read.",
    why: "A site could show 100 while work was left. Since this version, 100 means that nothing is left to do.",
    score: (t) => atMost(early(t), t.failed + open(t) > 0),
  },
  {
    id: 4,
    since: "2026-12-25",
    release: "Version 1.0.34",
    rule: "As formula 3. The score is also 99.9 at most while a page opened with a box in front of it that switched the rest of the page off.",
    what: "The score is 99.9 at most while a page opened with a box in front of it that switched the rest of the page off.",
    why: "The engines pass over some or all of what is behind such a box, so the page was not fully tested.",
    score: (t) => atMost(early(t), t.failed + open(t) > 0),
  },
  {
    id: 5,
    since: "2026-12-25",
    release: "Version 1.0.35",
    rule: "As formula 4. A check with an open question no longer counts as passed, even if something on the page passed it. It was left out of the calculation until a person had judged every question about it a pass.",
    what: "A check with an open question no longer counted as passed. It was left out of the calculation until a person had judged it.",
    why: "A result that nobody has confirmed was being counted as a pass.",
    score: (t) => atMost(tenth(t.passed, t.passed + t.failed), t.failed + open(t) > 0),
  },
  {
    id: 6,
    since: "2026-12-27",
    release: "Version 1.0.45",
    rule: "The checks passed, divided by the checks passed, failed and waiting for a person, out of 100. A check waits while a question about it is open. It is not a failure, and counts as not yet passed. The score is 99.9 at most while anything is left to do.",
    what: "A check that waits for a person is in the calculation, as not yet passed. Each one lowers the score until a person has decided.",
    why: "A site with one open question and a site with thousands both showed 99.9. The score said that something was left, and not how much.",
    score: (t) => atMost(tenth(t.passed, t.passed + t.failed + open(t)), t.failed + open(t) > 0),
  },
];
export const CURRENT_FORMULA = FORMULAS[FORMULAS.length - 1]!;

export const FORMULA_EXAMPLES: { name: string; tally: Tally }[] = [
  { name: "2,000 checks: 1,999 passed, 1 failed", tally: { passed: 1999, passedAndAsked: 0, asked: 0, failed: 1 } },
  { name: "1,000 checks: 960 passed, none failed, 40 with an open question", tally: { passed: 960, passedAndAsked: 30, asked: 10, failed: 0 } },
  { name: "1,000 checks: 940 passed, 20 failed, 40 with an open question", tally: { passed: 940, passedAndAsked: 30, asked: 10, failed: 20 } },
];
export const FORMULA_EXAMPLE_NOTE = "In the second and third examples, something on the page passed 30 of the 40 checks that have an open question. Formulas 1 to 4 counted those 30 as passed.";

export const formulaDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/** What it is, why there were several, and why the number is shown. */
export const FORMULA_WHY: { title: string; text: string }[] = [
  {
    title: "What a formula is",
    text: `The formula is the rule that turns the results of the tests into one score. Each version of the rule has a number. “Formula ${CURRENT_FORMULA.id}” beside a score means that version ${CURRENT_FORMULA.id} calculated it. It is the version in use since ${formulaDay(CURRENT_FORMULA.since)}.`,
  },
  {
    title: "Why there is more than one",
    text: `The rule was changed ${FORMULAS.length - 1} times between ${formulaDay(FORMULAS[0]!.since)} and ${formulaDay(CURRENT_FORMULA.since)}, while the software was being developed. Each change corrected a case in which the score could say more than the tests had shown. For the same test results, no version gives a higher score than the version before it.`,
  },
  {
    title: "Why the number is shown with a score",
    text: "Two scores can be compared directly only if the same formula calculated them. Without the number, a score that fell because the rule became stricter could be read as a website that became worse. Earlier scores are not recalculated: each stays in the record as it was given, with the number of its formula. When the formula changes, the history of each scored site receives an entry that says that the rule changed and not the site.",
  },
  {
    title: "What else can change a score",
    text: "The testing engines, the list that assigns each test to a WCAG criterion, and the scanner itself have versions of their own. They decide what is found, and the formula decides how it is counted. Releases since formula 6 have also added cases in which a score is 99.9 at most, such as addresses left out because of the limits of a scan, or third-party content that still needs a person. The calculation did not change, so they have no formula number. The changelog lists them under “Scoring”.",
  },
];
