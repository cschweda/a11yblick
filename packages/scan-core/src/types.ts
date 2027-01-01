// Shared types for scan-core. Design references are to docs/design.md.

export type EngineId = "alfa" | "axe";

/** Outcome of one engine rule on one target (design §5.5). */
export type Outcome = "failed" | "passed" | "cantTell" | "inapplicable";

/** Page status (design §5.2). Only `scanned` results count anywhere. */
export type PageStatus =
  | "scanned"
  | "unstable"
  | "failed"
  | "blocked"
  | "gone"
  | "redirected-out"
  | "not-html"
  | "skipped";

export type WcagLevel = "A" | "AA" | "AAA";

/** How an engine points at an element. Never compared across engines. */
export type TargetRef =
  | { kind: "axe"; selector: (string | string[])[] }
  | { kind: "alfa"; path: string };

/** What an engine reported, before node identity and the rule map. */
export interface EngineResult {
  engine: EngineId;
  ruleId: string;
  outcome: Outcome;
  /** null for rule-level results (inapplicable) */
  target: TargetRef | null;
  message: string;
  impact?: string;
}

export interface EngineRun {
  engine: EngineId;
  version: string;
  durationMs: number;
  results: EngineResult[];
}

/** Redacted structural copy of an element, produced in the page. */
export interface SnippetNode {
  t: string;
  a: [string, string][];
  c: (SnippetNode | string)[];
  more?: number;
}

/** One engine result after node identity and the rule map (design §5.5). */
export interface NormalizedResult {
  engine: EngineId;
  ruleId: string;
  /** canonical check id, or null when the rule is not in the rule map */
  check: string | null;
  outcome: Outcome;
  criteria: string[];
  level: WcagLevel | null;
  /** canonical path, or null when the target could not be resolved */
  nodePath: string | null;
  /** true when the engine reported a target at all */
  hasTarget: boolean;
  snippet: string | null;
  snippetTree: SnippetNode | null;
  landmark: string | null;
  inContent: boolean | null;
  message: string;
  /** the host of the embedded frame the element is in, when it could not be reached inside it */
  frame?: string;
  impact?: string;
  /** a failed element that holds nothing at all; see exceptions.ts */
  empty?: true;
  /** the W3C rule that passes what the engine failed; see exceptions.ts */
  exception?: string;
}

export type ReconciledOutcome = "failed" | "passed" | "needsReview";

/** Agreement label on a merged finding (design §5.8). */
export type AgreementLabel =
  | "both-agree"
  | "alfa-only"
  | "axe-only"
  | "alfa-failed-axe-unsure"
  | "axe-failed-alfa-unsure"
  | "needs-review"
  | "low-trust-review"
  /** a11yblick's own check, not an engine's (design §5.11) */
  | "own-check"
  /** a11yblick's own question for a person (design §5.12) */
  | "own-review"
  /** only the third engine, which makes no check fail, reports it (design §5.14) */
  | "ibm-only";

export type EngineView = Outcome | "none";

export interface FindingRule {
  engine: EngineId;
  ruleId: string;
  outcome: Outcome;
  message: string;
  /** see NormalizedResult.frame */
  frame?: string;
  impact?: string;
}

export type FixKind = "likely content" | "likely code";

/** One merged, reconciled finding: same element, same check. */
export interface Finding {
  check: string;
  /** null: reconciled at (page, check) level (design §5.8, last paragraph) */
  nodePath: string | null;
  outcome: ReconciledOutcome;
  label: AgreementLabel;
  foundBy: EngineId[];
  engines: Record<EngineId, EngineView>;
  rules: FindingRule[];
  criteria: string[];
  level: WcagLevel | null;
  /** true when at least one criterion is WCAG 2.1 A/AA and scored */
  scored: boolean;
  snippet: string | null;
  landmark: string | null;
  inContent: boolean | null;
  fingerprint: string | null;
  kind: FixKind | null;
  /** set when a single-engine failure was moved to review by rule trust */
  lowTrust?: { rules: string[]; reason: string };
  /** set when an engine failed it and the W3C's own rule, named here, passes it (exceptions.ts) */
  exception?: string;
  /** a mark of what the question is about, where the snippet cannot show it (closed.ts): a pass covers only that */
  evidence?: string;
}

export type CriterionOutcome = "failed" | "passed" | "needsReview" | "notApplicable";

export interface CriterionResult {
  criterion: string;
  title: string;
  level: WcagLevel;
  outcome: CriterionOutcome;
  failed: number;
  passed: number;
  needsReview: number;
}

export interface PageScore {
  /** null: nothing applicable, shown as "—", never 0 or 100 */
  score: number | null;
  passed: number;
  failed: number;
  needsReview: number;
  notApplicable: number;
  criteria: CriterionResult[];
  /** WCAG 2.1 A/AA criteria no rule in the rule map covers */
  notTestable: string[];
}

export interface Versions {
  scanCore: string;
  formula: string;
  ruleMap: string;
  trust: string;
  axe: string;
  alfa: string;
  playwright: string;
  chromium: string;
}

export interface Timing {
  loadMs: number;
  stabilizeMs: number;
  axeMs: number;
  alfaMs: number;
  resolveMs: number;
  /** the third engine, when it was run (design §5.14) */
  crossMs?: number;
  /** reading the words in large images (design §5.12) */
  imagesMs?: number;
  closedMs?: number;
  tooWideMs?: number;
  totalMs: number;
}

export interface IdentityStats {
  targets: number;
  resolved: number;
  /** resolved / targets, or null when no engine reported a target */
  rate: number | null;
  byEngine: Record<EngineId, { targets: number; resolved: number }>;
}

export interface RuleFired {
  engine: EngineId;
  ruleId: string;
  check: string | null;
  mappedBy: MappedBy | "unmapped";
  outcomes: Partial<Record<Outcome, number>>;
}

export type MappedBy = "act" | "override" | "engine-metadata";

/**
 * A contrast ratio measured from the page as drawn, for an element whose
 * contrast the engines could not decide (design §5.9). Evidence for a
 * reviewer; never a result, and never part of the score.
 */
export interface ContrastMeasure {
  nodePath: string;
  /** the text's colour as drawn, "#rrggbb", where it is hardest to read */
  text: string;
  /** the colour behind it there */
  background: string;
  /** the lowest at any pixel behind the words, rounded down to two places, as WCAG's thresholds are not rounded up to */
  ratio: number;
  /** what WCAG 1.4.3 asks of this text: 4.5, or 3 for large text */
  required: number;
  large: boolean;
  meets: boolean;
  /** false when the background varies (a picture, a gradient) */
  uniform: boolean;
  /** a text colour that would meet the ratio here; null when it meets, or none would */
  suggestion: string | null;
  /** how many pixels behind the words were compared; absent on a measurement from before 1.0.112, which looked at fifteen and took the text's colour from the style sheet */
  pixels?: number;
  /** the colour the style sheet gives the text, when it is drawn in another: something fades or covers it */
  written?: string;
  /** set when the text is not on the page at the scan's own size and was measured on a screen this many pixels wide */
  phoneWidth?: number;
}

/** A large image that could not be read, as it looked on the page, with what is around it (design §5.12). Evidence for a reviewer; never a result. */
export interface UnreadPicture {
  nodePath: string;
  width: number;
  height: number;
  /** a PNG file */
  png: Buffer;
}

/** Whether anything showed when an element got the keyboard's focus. */
export type FocusSeen = "none" | "faint" | "clear";

/**
 * An element with and without the keyboard's focus (design §5.10). Evidence
 * for a reviewer; never a result, and never part of the score.
 */
export interface FocusEvidence {
  nodePath: string;
  seen: FocusSeen;
  /** how many pixels changed */
  pixels: number;
  /** how many of them by a contrast of 3:1 or more */
  strong: number;
  /** every change is in a part painted over in the kept pictures */
  hidden: boolean;
  /** a text field: its blinking cursor shows focus too, and is not in the pictures */
  cursor: boolean;
  width: number;
  height: number;
  /** PNG files */
  before: Buffer;
  after: Buffer;
}

/**
 * An image with a lot of text the page does not have (design §5.12). Evidence
 * for a reviewer; never a result, and never part of the score. Counts only.
 */
export interface ImageTextEvidence {
  nodePath: string;
  /** different words read in the image */
  words: number;
  /** of those, found nowhere on the page */
  missing: number;
  /** the page links to a PDF, which may hold the same text */
  pdf: boolean;
}

/** A failure only the third engine reports: a question for a person, never in the score. */
export interface CrossFinding extends Finding {
  /** the rule, in the engine's own words */
  title: string;
  /** what the engine said, masked */
  message: string;
}

/** What a third engine said about the page, beside the score (design §5.14). */
export interface CrossCheck {
  version: string;
  /** its own outcome for each WCAG 2.1 A and AA criterion it had something to say about */
  criteria: Record<string, "passed" | "failed" | "unsure">;
  /** what each rule that had something to say answered, and for which of its reasons; for the W3C's tests, not kept */
  answers: { rule: string; reason: string; outcome: Outcome }[];
  /** elements it failed */
  failures: number;
  /** of those, the ones neither the score nor Needs review has */
  alone: CrossFinding[];
  /** of those, the ones whose element could not be found again, in someone else's frame for instance */
  unplaced: number;
}

export interface PopUp {
  behind: number;
  buttons: string[];
  pressed: string | null;
}

export interface PageResult {
  url: string;
  finalUrl: string | null;
  status: PageStatus;
  statusReason: string | null;
  httpStatus: number | null;
  title: string | null;
  versions: Versions;
  timing: Timing;
  /** absent when the scan did not look; images a person is asked about; `missed`: where the large ones are that could not be read, each asked about too; `unread`: how many more there are, when nobody knows which; `pictures`: of those in `missed`, when pictures are kept */
  imageText?: { asked: ImageTextEvidence[]; missed?: string[]; unread: number; pictures?: UnreadPicture[] };
  /** absent when the scan did not look: the elements wider than a window 320 pixels wide (design §5.17), and pictures of them there, when pictures are kept */
  tooWide?: { asked: { nodePath: string; right: number | null; cut: boolean }[]; pictures?: UnreadPicture[] };
  /** engine passes run: 1, or 2 after a re-stabilize */
  attempts: number;
  stable: boolean;
  /**
   * `pendingRequests`: requests still open when the engines ran (the wait
   * for them is capped). On a replay, `replayUnmatched` lists requests the
   * recording had no answer for, and `replayApproximate` counts requests
   * answered from the closest recorded body: a recording with unmatched
   * requests is not a faithful copy of the page.
   */
  network: {
    pendingRequests: number;
    replayUnmatched: string[];
    replayApproximate: number;
    /** corpus pages only: requests to outside hosts that were refused */
    refused?: string[];
  };
  elements: number | null;
  /** addresses the page links to, resolved and sorted (set once the page has rendered) */
  links?: string[];
  /** addresses of the frames in the page, resolved and sorted (set with `links`) */
  embeds?: string[];
  /** those of them the page has but does not show: every link to them is in a hidden part of it */
  hiddenLinks?: string[];
  /** hash of the markup of the content area: changes when the page's content does */
  contentHash?: string;
  identity: IdentityStats | null;
  rulesFired: RuleFired[];
  unmappedRules: string[];
  results: NormalizedResult[];
  findings: Finding[];
  /** findings reconciled at (page, check) level */
  pageLevelFindings: number;
  score: PageScore | null;
  /** each engine's own result per criterion, and how the two compare */
  engineComparison: import("./engine-compare.ts").EngineComparison[];
  /** the page's picture, when one was asked for and the page was scanned */
  screenshot?: PageShot;
  /** the top of the page as a visitor sees it, when asked for: private parts covered, nothing outlined */
  homePicture?: Buffer;
  /** the whole page as a visitor sees it, when asked for: private parts covered, nothing outlined; the size of `screenshot` */
  cleanPicture?: Buffer;
  /** contrast measured for "can't tell" contrast results; absent when there were none */
  contrast?: ContrastMeasure[];
  /**
   * A box the page opened in front of itself, with the rest switched off
   * (design §5.15): how many elements behind it were not fully tested (axe-core passes over them), the names of
   * its buttons, and the one the site's settings had pressed. Absent when
   * there was none.
   */
  popUp?: PopUp;
  /** hosts of the frames a visitor sees whose content did not come: what was found in them before still stands (set only when there are any) */
  framesUnread?: string[];
  /** a third engine beside the score; null when it could not be run here, absent when it was not asked */
  crossCheck?: CrossCheck | null;
  /** elements seen with and without keyboard focus, when pictures are kept (design §5.10) */
  focus?: FocusEvidence[];
}

export interface SetScore {
  score: number | null;
  passed: number;
  failed: number;
  pagesIncluded: number;
  pagesExcluded: { url: string; status: PageStatus; reason: string | null }[];
  needsReview: number;
  notTestable: string[];
}

/** One outlined element in a page's picture, in page pixels. */
export interface ShotMark {
  /** the number drawn beside it */
  n: number;
  /** the element's canonical path: findings on it carry the same one */
  path: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where an element is in the page's picture. */
export type ShotPlace = Omit<ShotMark, "n">;

/** A frame from another address, in the page's picture. */
export interface ShotFrame {
  /** the address's host, and nothing more of it: the rest can carry keys */
  host: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A picture of the page as it was scanned (design §5.6): failing elements
 * outlined and numbered; form fields, email addresses and phone numbers
 * blocked out before it was taken.
 */
export interface PageShot {
  jpeg: Buffer;
  width: number;
  height: number;
  /** the page is taller than the picture */
  cut: boolean;
  marks: ShotMark[];
  /** where the elements a person has to judge are; nothing is drawn for them */
  places: ShotPlace[];
  /** content from other addresses, in frames: whose it is and where; nothing is drawn for them */
  frames: ShotFrame[];
  /** failing elements with no outline: not visible, inside a frame, or past the limit */
  unmarked: number;
}
