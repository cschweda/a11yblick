// Words and numbers, formatted one way everywhere. English only in v1.
import { scoreColours } from "../../../../a11yblick.config.ts";

// Making a formatter costs far more than using one, and a long list asks for thousands: they are kept.
const numbers = new Intl.NumberFormat("en-US");
export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : numbers.format(n));
/** The colour of a score (`scoreColours` in a11yblick.config.ts): green, amber or red. Taken from the figure as it is shown, to one decimal. */
export const scoreBand = (score: number | null | undefined): "good" | "caution" | "bad" | undefined => {
  if (score === null || score === undefined) return undefined;
  const shown = Number(score.toFixed(1));
  return shown >= scoreColours.good ? "good" : shown >= scoreColours.caution ? "caution" : "bad";
};
export const fmtScore = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toFixed(1));
export const fmtPoints = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));
export const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;

/** A day with no time to it ("2026-11-04"), the same in every time zone. */
export const fmtDay = (day: string | null | undefined) => (day ? fmtDate(`${day}T00:00:00Z`, "UTC", "date") : "a day the report does not give");

/** The last formatter of each style and the time zone it is for: one person's screen is in one zone. */
const dates: Record<string, { timeZone: string; formatter: Intl.DateTimeFormat }> = {};

export function fmtDate(iso: string | null | undefined, timeZone: string, style: "full" | "date" | "short" = "full"): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const kept = dates[style];
  if (kept && timeZone && kept.timeZone === timeZone) return kept.formatter.format(date);
  const options: Intl.DateTimeFormatOptions =
    style === "date" ? { day: "numeric", month: "short", year: "numeric" } : style === "short" ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  const formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
  dates[style] = { timeZone, formatter };
  return formatter.format(date);
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "";
  if (seconds < 90) return "about a minute";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round((minutes % 60) / 5) * 5;
  return `about ${hours} h${rest ? ` ${rest} min` : ""}`;
}

const SCAN_STATES: Record<string, string> = {
  queued: "waiting to start",
  discovering: "finding pages",
  scanning: "in progress",
  paused: "paused",
  finalizing: "finishing",
  completed: "completed",
  failed: "failed",
  cancelled: "cancelled",
  stalled: "stalled",
  idle: "not running",
};
/** A time so far, as minutes and seconds. */
export const fmtClock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
export const scanStateWord = (state: string) => SCAN_STATES[state] ?? state;
export const scanTypeWord = (type: string) => ({ full: "full", incremental: "incremental", urls: "page list" })[type] ?? type;
/** The kind of a scan and what it reads, to stand by itself. */
export const scanKind = (type: string) => ({ full: "Full scan: every page", incremental: "Incremental scan: only what changed", urls: "Scan of chosen pages" })[type] ?? type;

/** A mark and a word for each state. The word says it; the mark only helps the eye find it. */
const STATES: Record<string, [string, string]> = {
  // issues
  open: ["●", "Open"],
  fixed: ["✓", "Fixed"],
  "not-reported": ["–", "No longer reported"],
  "page-gone": ["–", "Page gone"],
  "false-positive": ["⊘", "False positive"],
  acknowledged: ["◐", "Acknowledged"],
  // pages
  scanned: ["✓", "Scanned"],
  unstable: ["≈", "Unstable"],
  failed: ["✕", "Failed"],
  blocked: ["⊘", "Blocked"],
  gone: ["–", "Gone"],
  "redirected-out": ["→", "Redirects away"],
  "not-html": ["–", "Not a web page"],
  skipped: ["–", "Skipped"],
  "not-scanned": ["○", "Not scanned yet"],
  "set-aside": ["–", "Set aside"],
  // scans
  completed: ["✓", "Completed"],
  cancelled: ["✕", "Cancelled"],
  queued: ["○", "Waiting"],
  discovering: ["◌", "Finding pages"],
  scanning: ["◔", "In progress"],
  paused: ["‖", "Paused"],
  finalizing: ["◕", "Finishing"],
  stalled: ["!", "Stalled"],
  // criteria
  failing: ["●", "Failing"],
  passing: ["✓", "Passing"],
  "needs review": ["?", "Needs review"],
  "settled by a person": ["✓", "Settled by a person"],
  "not applicable": ["–", "Not applicable"],
  "not testable automatically": ["○", "Not testable automatically"],
  passed: ["✓", "Passed"],
  needsReview: ["?", "Needs review"],
  // review
  unreviewed: ["○", "Not judged"],
  pass: ["✓", "Judged a pass"],
  fail: ["●", "Judged a failure"],
  // spot checks
  running: ["◔", "Checking"],
  done: ["✓", "Done"],
};
/**
 * What a state means at a glance: bad (something is wrong and counts), good
 * (settled and sound), caution (a person has to look, or a page was not
 * read). The word and the mark still say it; the colour only helps the eye.
 */
const TONES: Record<string, "bad" | "good" | "caution"> = {
  open: "bad", failed: "bad", failing: "bad", fail: "bad", stalled: "bad",
  fixed: "good", scanned: "good", completed: "good", passing: "good", passed: "good", pass: "good", done: "good",
  acknowledged: "caution", unstable: "caution", blocked: "caution", paused: "caution", cancelled: "caution", "needs review": "caution", needsReview: "caution", unreviewed: "caution", "false-positive": "caution",
};
export const toneOf = (value: string | null | undefined): "bad" | "good" | "caution" | undefined => TONES[value ?? ""];
/** The colour of a count: failures are red when there are any and green at none; things to review are amber when there are any. */
export const countTone = (n: number | null | undefined, kind: "bad" | "caution"): string => ((n ?? 0) > 0 ? `tone-${kind}` : kind === "bad" ? "tone-good" : "");
export const stateOf = (value: string | null | undefined): { mark: string; word: string } => {
  const [mark, word] = STATES[value ?? "not-scanned"] ?? ["·", value ?? ""];
  return { mark, word };
};

/** What became of the addresses a scan could not test. */
const NOT_TESTED: Record<string, string> = {
  "not-html": "not a web page",
  unstable: "kept changing while being tested",
  "redirected-out": "leading to another site",
  failed: "that could not be opened",
  blocked: "that refused the scanner",
  gone: "no longer there",
  skipped: "skipped",
};
/** How many addresses a scan went to and what they were, so that it adds up beside "Pages in the score". */
export function scanReach(byStatus: Record<string, number>, pages: number): string {
  const rest = Object.entries(byStatus).filter(([status, n]) => status !== "scanned" && n > 0);
  if (rest.length === 0) return plural(pages, "page");
  return `${plural(pages, "address", "addresses")}: ${plural(byStatus.scanned ?? 0, "page")} tested, ${rest.map(([status, n]) => `${fmtInt(n)} ${NOT_TESTED[status] ?? status}`).join(", ")}`;
}

const AGREEMENT: Record<string, string> = {
  "both-agree": "Alfa and axe-core agree",
  "alfa-only": "Alfa only",
  "axe-only": "axe-core only",
  "alfa-failed-axe-unsure": "Alfa failed it; axe-core could not tell",
  "axe-failed-alfa-unsure": "axe-core failed it; Alfa could not tell",
  "needs-review": "An engine could not tell; none reported a failure",
  "low-trust-review": "Reported by a rule that is not trusted to decide alone",
  "own-check": "a11yblick's own check; neither engine reports it",
  "own-review": "No engine can test this, so a person is asked",
  "ibm-only": "Only the third engine, IBM’s, reports it",
};
export const agreementWord = (label: string) => AGREEMENT[label] ?? label;
const ANSWER: Record<string, string> = { failed: "Failed.", cantTell: "Could not tell.", passed: "Passed.", none: "Did not report it." };
/**
 * What each engine answered about one element and why, for the icon beside an
 * engines cell. The engine's own reason where the scan kept it; for a result
 * from before that, what the agreement label alone can say.
 */
export function engineReasons(agreement: string, notes: { engine: string; rule: string; outcome: string; message: string }[], check = ""): { engine: string; answer: string; why: string }[] {
  if (agreement === "own-review") return [{ engine: "Why a person is asked", answer: "", why: check === "link-typeface" ? "Neither engine fails this link. It may have another typeface than its sentence, which both accept as a mark, or space around it, so that they do not take it for part of the sentence. The W3C names underlining, bold and italics as marks, and neither of these. The color is too close to count, so whether the link can be told apart is for a person to say." : check === "colour-pair" ? "The check of the page’s colors did not finish, so nobody knows whether text color and background color are set together. A person has to look." : check === "too-wide" ? "None of the engines tests whether a page can be read in a narrow window. a11yblick narrows the page to 320 pixels, and this is wider. A data table, a map or a diagram may be; text, menus and forms may not. Which it is, is for a person to say." : check === "closed-part" ? "A script has closed this part of the page, so none of the engines can look inside it. Nothing in it was tested. Whether it can be used by everyone is for a person to find out." : "Neither engine reads the text in an image. a11yblick does, and either found a lot of it that is not on the page or could not read this image. Whether the page says what the image says is for a person to judge." }];
  if (agreement === "ibm-only") {
    const said = plainReason(notes.find((n) => n.engine === "ibm")?.message ?? "");
    return [
      { engine: "IBM Equal Access", answer: ANSWER.failed!, why: `${said} Rule: ${notes[0]?.rule ?? "not kept"}.`.trim() },
      { engine: "Why a person is asked", answer: "", why: "Alfa and axe-core, whose results make the score, do not report this. IBM’s engine is a cross-check and cannot make a check fail, so a person has to look. Until then the check is counted as not yet passed, which lowers the score, and not as failed." },
    ];
  }
  if (agreement === "own-check")
    return [{ engine: "a11yblick", answer: ANSWER.failed!, why: check === "colour-pair" ? "The page sets one of text color and background color and not the other, which the W3C lists as a failure of 1.4.3 (technique F24). Neither engine tests for it." : "The description is a file name, which the W3C lists as a failure of 1.1.1 (technique F30). Both engines passed the image, because they ask only whether it has a description." }];
  const weight: Record<string, number> = { failed: 3, cantTell: 2, passed: 1 };
  const known: Record<string, [string, string]> = {
    "both-agree": ["failed", "failed"],
    "alfa-only": ["failed", "none"],
    "axe-only": ["none", "failed"],
    "alfa-failed-axe-unsure": ["failed", "cantTell"],
    "axe-failed-alfa-unsure": ["cantTell", "failed"],
  };
  const rows = (["alfa", "axe"] as const).map((engine, i) => {
    const own = notes.filter((n) => n.engine === engine).sort((a, b) => (weight[b.outcome] ?? 0) - (weight[a.outcome] ?? 0));
    const answer = own[0]?.outcome ?? (notes.length ? "none" : known[agreement]?.[i]);
    if (!answer) return null;
    const said = [...new Set(own.filter((n) => n.outcome === answer).map((n) => plainReason(n.message)))].filter(Boolean).join(" ");
    const rule = own[0] ? ` Rule: ${own[0].rule.replace(/^sia-r/, "SIA-R")}.` : "";
    const why =
      answer === "none"
        ? "Its rules had nothing to say about this element, or it has no rule for this."
        : answer === "passed"
          ? `Its own rule found nothing wrong here.${rule}`
          : said
            ? `${said}${rule}`
            : answer === "cantTell"
              ? `It could not settle this without a person.${rule || " Its exact reason was not kept: scans keep it since version 1.0.9."}`
              : `The element breaks its rule.${rule || " Its exact reason was not kept: scans keep it since version 1.0.9."}`;
    return { engine: engineWord(engine), answer: ANSWER[answer] ?? answer, why };
  });
  const out = rows.filter((row) => row !== null);
  if (agreement === "low-trust-review") out.push({ engine: "Why a person is asked", answer: "", why: "Only one engine reported it, by a rule that has failed pages the W3C’s own tests say are right. A person has to look." });
  if (agreement === "needs-review" && !notes.length) out.push({ engine: "Both engines", answer: "", why: "Neither could settle this without a person. The exact reasons were not kept: scans keep them since version 1.0.9." });
  return out;
}
/** An engine's message as a sentence: axe-core's "Fix any of the following:" headings are left out, Alfa's quotes tidied. */
export function plainReason(message: string): string {
  const text = message.replace(/Fix (any|all) of the following:/g, " ").replace(/`/g, "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return `${text[0]!.toUpperCase()}${text.slice(1)}${/[.!?…]$/.test(text) ? "" : "."}`;
}
export const foundByWord = (found: string) => ({ both: "Alfa and axe-core", alfa: "Alfa", axe: "axe-core", own: "a11yblick's own check", mixed: "Alfa or axe-core, by element" })[found] ?? found;
export const ownerWord = (owner: string | null) => (owner === "likely content" ? "Likely content" : owner === "likely code" ? "Likely code" : "—");
export const engineWord = (engine: string) => (engine === "axe" ? "axe-core" : engine === "alfa" ? "Alfa" : engine === "ibm" ? "IBM Equal Access" : engine);
export const outcomeWord = (outcome: string) => ({ failed: "Failed", passed: "Passed", needsReview: "Could not tell", notApplicable: "Not applicable", cantTell: "Could not tell" })[outcome] ?? outcome;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hourWord = (hour: number) => `${hour % 12 === 0 ? 12 : hour % 12}:00 ${hour < 12 ? "am" : "pm"}`;
export function scheduleWord(schedule: { every: string; hour: number; weekday?: number; day?: number } | null | undefined): string {
  if (!schedule) return "No schedule";
  if (schedule.every === "day") return `Every day at ${hourWord(schedule.hour)}`;
  if (schedule.every === "week") return `Every ${WEEKDAYS[schedule.weekday ?? 0]} at ${hourWord(schedule.hour)}`;
  return `On day ${schedule.day ?? 1} of each month at ${hourWord(schedule.hour)}`;
}
export { WEEKDAYS, hourWord };

/**
 * Where to go after signing in: a path of this app, or the front page.
 * "/\\evil.example" and "/<tab>/evil.example" look like paths and are read by
 * a browser as another site, so the address is resolved first and must come
 * out on this origin.
 */
export function safeNext(next: unknown, origin: string): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  try {
    const to = new URL(next, origin);
    // "/.//evil.example" resolves to this origin with the path "//evil.example",
    // which would be read as another site if it were followed as written.
    if (to.origin !== origin || to.pathname.startsWith("//") || to.pathname.includes("\\")) return "/";
    return `${to.pathname}${to.search}${to.hash}`;
  } catch {
    return "/";
  }
}

/**
 * Why a page was not read, in plain words, from the scanner's own reason.
 * The scanner's words are kept beside it: this explains, it does not replace.
 */
export function whyNotRead(status: string | null | undefined, reason: string | null | undefined, httpStatus?: number | null): string {
  const said = reason ?? "";
  if (!status) return "No completed scan has visited this page yet.";
  if (status === "scanned") return "";
  if (/ERR_PROXY_CONNECTION_FAILED/.test(said)) return "The scanner lost its own connection while this page was loading (it was being restarted for an update). The page was not read, and the fault is not the page’s. Scan again.";
  if (/ERR_NAME_NOT_RESOLVED|does not resolve/.test(said)) return "The address does not resolve: no server answers to this name.";
  if (/ERR_TUNNEL_CONNECTION_FAILED|ERR_CONNECTION|ERR_TIMED_OUT|ERR_ADDRESS|Timeout|timed out/i.test(said)) return "The site did not answer in time, or refused the connection.";
  if (/^scan error/.test(said)) return "The scanner itself failed on this page (the browser stopped). The page was not read. Scan again.";
  if (status === "blocked") return "A firewall or challenge page answered in place of the page, so there was nothing to test.";
  if (status === "unstable") return "The page kept changing while it was being tested, so the result could not be trusted.";
  if (status === "gone") return `The page is no longer there${httpStatus ? ` (HTTP ${httpStatus})` : ""}.`;
  if (status === "redirected-out") return "The address now leads to another site.";
  if (status === "not-html") return "The address is a file (a PDF, an image), not a web page.";
  if (status === "skipped" && /^the same page/.test(said)) return "A second spelling of a page that is scanned under its other address (with or without a trailing slash, or https instead of http). It is counted once, there.";
  if (status === "skipped") return "Left alone this time: unchanged since its last scan.";
  if (status === "failed") return `The page could not be loaded${httpStatus ? ` (HTTP ${httpStatus})` : ""}.`;
  return "";
}

/** A role, as it is called on screen. */
/** What an account opens, in words, for somebody who is shown by their title. */
export const accessWord = (role: string): string => (role === "viewer" ? "every site, to read and to download (CSV and Word reports)" : roleWord(role));
export const roleWord = (role: string): string => ({ superadmin: "Superadmin", admin: "Admin", editor: "Editor", viewer: "Auditor" })[role] ?? role;
/** Sees every site: an admin or a superadmin. */
/** Reads every site: an admin, and an auditor, who can change nothing. */
export const readsAll = (role: string | undefined): boolean => seesAll(role) || role === "viewer";
export const seesAll = (role: string | undefined): boolean => role === "admin" || role === "superadmin";

/**
 * Why the site's score is not between, or an average of, the two engines' own
 * figures: said wherever the three stand together, with the counts behind each.
 */
export function notAverage(score: { passed: number; failed: number; waiting: number }, engines: { alfa: { passed: number; failed: number }; axe: { passed: number; failed: number } }): string {
  const of = (x: { passed: number; failed: number }) => `${fmtInt(x.passed)} of ${fmtInt(x.passed + x.failed)}`;
  const combined = `${fmtInt(score.passed)} of ${fmtInt(score.passed + score.failed + score.waiting)}`;
  return `Each figure is the checks passed, as a share of the checks it counts. Combined: ${combined}. Alfa alone: ${of(engines.alfa)}. axe-core alone: ${of(engines.axe)}. The combined score also counts the checks that wait for a person, as not yet passed. An engine’s own figure leaves out the checks that engine could not decide. The two engines also test different success criteria, so the score can be higher or lower than both of their figures.`;
}

/** Checks in no figure (design §7.1): what a person settled where no engine could. Said wherever the score's checks are counted. */
export const settledWords = (score: { needsReview: number; waiting: number }): string => {
  const n = score.needsReview - score.waiting;
  return n > 0 ? `${plural(n, "more check is", "more checks are")} in no figure: no engine passed ${n === 1 ? "it" : "them"}, no failure of ${n === 1 ? "it" : "them"} counts, and no question about ${n === 1 ? "it" : "them"} is open.` : "";
};

/** A chart of scores in words, for someone who cannot see its line: where it began, where it is, and how far it went between. */
export function trendText(points: { at: string; score: number }[], timeZone: string, label = "Score"): string {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return "No score history yet.";
  const oneDay = points.length > 1 && fmtDate(first.at, timeZone, "date") === fmtDate(last.at, timeZone, "date");
  const day = (at: string) => fmtDate(at, timeZone, oneDay ? "full" : "date");
  if (points.length === 1) return `One score so far: ${fmtScore(first.score)}, on ${day(first.at)}.`;
  const scores = points.map((p) => p.score);
  const [low, high] = [Math.min(...scores), Math.max(...scores)];
  const over = `${label} over the last ${points.length} times it was settled:`;
  if (low === high) return `${over} ${fmtScore(low)} every time, from ${day(first.at)} to ${day(last.at)}.`;
  const between = low < Math.min(first.score, last.score) || high > Math.max(first.score, last.score);
  return `${over} from ${fmtScore(first.score)} on ${day(first.at)} to ${fmtScore(last.score)} on ${day(last.at)}.${between ? ` Lowest ${fmtScore(low)}, highest ${fmtScore(high)}.` : ""}`;
}

/** Where a result is: its element's path; or whose embedded frame it is inside; or the whole page. */
export function whereOf(nodePath: string | null, notes: { frame?: string }[] = []): string {
  if (nodePath) return nodePath;
  const frame = notes.find((n) => n.frame)?.frame;
  return frame ? `Inside an embedded frame from ${frame}` : "The page as a whole";
}

/**
 * A page's address, if it is one a link may go to. Addresses come from the
 * scan database, which the worker writes: anything but a plain web address
 * (a script, a file, one with a password in it) gets no link.
 */
export function webAddress(url: string | null | undefined): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const u = new URL(url);
    return u.username || u.password ? null : url;
  } catch {
    return null;
  }
}

/** The addresses typed into a box, one to a line. "11: https://…" is "11:https://…": the number says which site's page is meant. */
export const chosenPages = (typed: string): string[] => typed.replace(/(^|\s)(\d{1,9})[ \t]*:[ \t]*(?=https?:)/g, "$1$2:").split(/\s+/).filter(Boolean);

/** What "Local" and "External" mean of a file, or of several. `owner`: whose sites these are, as the public summary names them. */
export const fileWhere = (external: boolean, owner = "", many = false): string => {
  const who = owner.trim() ? `this organization (${owner.trim()})` : "this organization";
  const files = many ? "These files are" : "This file is";
  return external ? `${files} on ${many ? "external servers" : "an external server"}, not controlled by ${who}. Only whoever runs ${many ? "those servers" : "that server"} can correct ${many ? "them" : "it"} there.` : `${files} on ${many ? "local servers" : "a local server"}, controlled by ${who}.`;
};
