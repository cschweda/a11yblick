// Words and numbers, formatted one way everywhere. English only in v1.

export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : new Intl.NumberFormat("en-US").format(n));
export const fmtScore = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toFixed(1));
export const fmtPoints = (n: number) => (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1));
export const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;

export function fmtDate(iso: string | null | undefined, timeZone: string, style: "full" | "date" | "short" = "full"): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const options: Intl.DateTimeFormatOptions =
    style === "date" ? { day: "numeric", month: "short", year: "numeric" } : style === "short" ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" };
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(date);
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
export const scanStateWord = (state: string) => SCAN_STATES[state] ?? state;
export const scanTypeWord = (type: string) => ({ full: "full", incremental: "incremental", urls: "page list" })[type] ?? type;

/** A mark and a word for each state. The word says it; the mark only helps the eye find it. */
const STATES: Record<string, [string, string]> = {
  // issues
  open: ["●", "Open"],
  fixed: ["✓", "Fixed"],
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
export const stateOf = (value: string | null | undefined): { mark: string; word: string } => {
  const [mark, word] = STATES[value ?? "not-scanned"] ?? ["·", value ?? ""];
  return { mark, word };
};

const AGREEMENT: Record<string, string> = {
  "both-agree": "Alfa and axe-core agree",
  "alfa-only": "Alfa only",
  "axe-only": "axe-core only",
  "alfa-failed-axe-unsure": "Alfa failed it; axe-core could not tell",
  "axe-failed-alfa-unsure": "axe-core failed it; Alfa could not tell",
  "needs-review": "Neither engine could tell",
  "low-trust-review": "Reported by a rule that is not trusted to decide alone",
};
export const agreementWord = (label: string) => AGREEMENT[label] ?? label;
export const foundByWord = (found: string) => ({ both: "Alfa and axe-core", alfa: "Alfa", axe: "axe-core", mixed: "Alfa or axe-core, by element" })[found] ?? found;
export const ownerWord = (owner: string | null) => (owner === "likely content" ? "Likely content" : owner === "likely code" ? "Likely code" : "—");
export const engineWord = (engine: string) => (engine === "axe" ? "axe-core" : engine === "alfa" ? "Alfa" : engine);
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
