import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import type { Browser, Frame, Locator, Page } from "playwright";
import { labelSet } from "./content-code.ts";
import { compareEngines } from "./engine-compare.ts";
import { crossCheck } from "./cross-check.ts";
import { seeFocus } from "./focus.ts";
import type { Box } from "./focus.ts";
import { measureContrast, measureOnPhone, selectorOf } from "./contrast.ts";
import type { ContrastTarget } from "./contrast.ts";
import { engines, ruleKey } from "./engines/index.ts";
import { merge } from "./merge.ts";
import { readImages } from "./image-text.ts";
import { pageClock } from "./page-clock.ts";
import { pictureUnread } from "./unread-pictures.ts";
import { FILE_NAME_CHECK, IMAGE_CHECK, IMAGE_TEXT_CHECK, IMAGE_UNREAD_CHECK, CLOSED_PART_CHECK, TOO_WIDE_CHECK, askPerson, ownFindings } from "./own.ts";
import { normalize } from "./normalize.ts";
import type { Resolution } from "./normalize.ts";
import { NETWORK_CAP_MS, QUIET_MS, SCAN_CORE_VERSION, STABILIZE_CAP_MS, TIMER_HORIZON_MS, agent, agentOn, installAgent, render } from "./render.ts";
import type { Network } from "./render.ts";
import { applyExceptions, loadExceptions } from "./exceptions.ts";
import { loadRuleMap, loadTrust } from "./rule-map.ts";
import type { RuleMap, TrustTable } from "./rule-map.ts";
import { FORMULA_VERSION, ratio, scorePage } from "./score.ts";
import config, { scanning } from "../../../a11yblick.config.ts";
import { checkBoxes, checkNumber, checkPageInfo, checkResolutions, checkPlaces, checkPopUp, checkShot, checkStabilized } from "./answers.ts";
import { closedParts } from "./closed.ts";
import { lookAtColours } from "./colours.ts";
import { lookForTooWide } from "./too-wide.ts";
import { maskMessage, maskText, shorten } from "./redact.ts";
import { startRelay } from "./relay.ts";
import { LIMITS, detectStatus, loadBlockMarkers } from "./status.ts";
import type { BlockMarkers, Limits } from "./status.ts";
import type {
  EngineId,
  EngineResult,
  EngineRun,
  Finding,
  IdentityStats,
  NormalizedResult,
  ShotPlace,
  PageResult,
  PageShot,
  PageStatus,
  RuleFired,
  ShotFrame,
  ShotMark,
  Timing,
  Versions,
} from "./types.ts";

const require = createRequire(import.meta.url);
const PLAYWRIGHT_VERSION = (
  JSON.parse(readFileSync(require.resolve("playwright/package.json"), "utf8")) as { version: string }
).version;

export interface ScanOptions {
  /** cookies to hold before the page loads: for the app's own screens, behind its sign-in, and for a site behind one password */
  cookies?: { name: string; value: string; url: string; httpOnly?: boolean; secure?: boolean }[];
  /** replay a recorded page instead of the network */
  har?: string;
  /** record the page load while scanning it */
  recordHar?: string;
  /** CSS selector of the editorial content area (design §5.7) */
  contentSelector?: string;
  /** the button to press first when the page opens with a box in front of it (design §5.15): its whole name */
  pressFirst?: string;
  /** hosts a redirect may land on; default: the requested host */
  scopeHosts?: string[];
  limits?: Limits;
  /** keep the page to these hosts (see RenderOptions.confine) */
  confine?: { hosts: string[]; rewrite?: Record<string, string> };
  /** paths on the page's host that are refused (see RenderOptions.refusePaths) */
  refusePaths?: string[];
  /** the egress proxy: the page gets a way to it of its own (relay.ts) */
  proxy?: string;
  ruleMap?: RuleMap;
  trust?: TrustTable;
  markers?: BlockMarkers;
  /** take the page's picture, failing elements outlined (design §5.6) */
  screenshot?: boolean;
  /** also take a small picture of the top of the page, with no outlines; needs `screenshot` */
  homePicture?: boolean;
  /** also take a picture of the whole page with no outlines; needs `screenshot` */
  cleanPicture?: boolean;
  /**
   * is given a picture of the top of the page, with what is private covered and
   * nothing outlined, as soon as the page has opened and before it is tested: a
   * page too slow to test still has one. For content that is in no score: the
   * picture may leave the page a little different.
   */
  onTop?: { height: number; keep: (jpeg: Buffer) => void; /** nothing but the picture and the title is wanted: no engine runs */ only?: boolean };
  /** internal, for probePage: stop before the engines */
  probeOnly?: boolean;
}

interface Stabilized {
  stable: boolean;
  waitedMs: number;
  mutations: number;
  /** from the page: content came in below the first screen after it was scrolled through */
  arrived?: boolean;
  /** only from stabilize(): requests still open when the wait gave up */
  pendingRequests?: number;
}

/**
 * Design §5.1. The page's own requests finish (a single-page app gets its
 * content after `load`), animations go off, lazy content loads, and the DOM
 * goes quiet. Then the page's clock jumps forward once, so timers it set for
 * the next few seconds fire now, and the same wait runs again.
 *
 * Content that arrives after the page was scrolled through has it scrolled
 * through again: otherwise its lazy images would never load, and whether they
 * did would depend on how fast the machine was.
 */
export async function stabilize(page: Page, network: Network): Promise<Stabilized> {
  let deadline = performance.now() + NETWORK_CAP_MS;
  const total: Stabilized = { stable: false, waitedMs: 0, mutations: 0, pendingRequests: 0 };
  let passes = 0;
  const quiesce = async (scroll: boolean) => {
    for (;;) {
      const before = performance.now();
      await network.drained(deadline);
      const waited = Math.round(performance.now() - before);
      if (scroll) passes++;
      const dom = checkStabilized(await agent(page, scroll ? "stabilize" : "settle", QUIET_MS, STABILIZE_CAP_MS));
      total.stable = dom.stable;
      total.waitedMs += waited + dom.waitedMs;
      total.mutations += dom.mutations;
      // A response that arrived during the quiet window starts the wait over,
      // and so does content that was not there to be scrolled past.
      scroll = dom.arrived === true && passes < scanning.scrollPasses;
      if ((network.pending() === 0 && !scroll) || performance.now() >= deadline) break;
    }
  };
  await quiesce(true);
  // What arrived in a frame can still be asking for its own parts.
  if ((await scrollFrames(page)) > 0) {
    deadline = performance.now() + NETWORK_CAP_MS;
    await quiesce(false);
  }
  await page.clock.fastForward(TIMER_HORIZON_MS);
  await quiesce(false);
  total.pendingRequests = network.pending();
  return total;
}

/**
 * Scrolls through the frames of the page, and the frames in them (design
 * §5.1). A story map, a dashboard or a list of videos loads its parts as they
 * come into view, and the page's own scrolling moves nothing inside a frame:
 * without this the engines saw the first screen of such content and the rest
 * passed for sound. One at a time, each brought into view first: a browser
 * calls nothing in a frame visible while the frame itself is not. What a frame
 * answers is not used, so one that lies changes nothing, and each has a time
 * of its own.
 */
async function scrollFrames(page: Page): Promise<number> {
  const { max, minSidePx, rounds, quietMs, frameMs, budgetMs } = scanning.innerFrames;
  const end = performance.now() + budgetMs;
  const tall = page.viewportSize()?.height ?? 1024;
  const inTime = async (work: Promise<unknown>, ms: number) => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)));
    await Promise.race([work.then(() => {}, () => {}), late]);
    clearTimeout(timer);
  };
  /** The frame and those around it, from the outside in. */
  const around = (f: Frame): Frame[] => (f.parentFrame() ? [...around(f.parentFrame()!), f] : []);
  const show = async (f: Frame, block: "start" | "end") => {
    for (const each of around(f)) {
      const holder = await each.frameElement();
      await holder.evaluate((el, block) => (el as Element).scrollIntoView({ block, inline: "nearest", behavior: "instant" }), block).finally(() => holder.dispose());
    }
  };
  const done = new Set<Frame>();
  for (let round = 0; round < rounds; round++) {
    const fresh = page.frames().filter((f) => f !== page.mainFrame() && !done.has(f)).slice(0, max - done.size);
    if (fresh.length === 0) break;
    for (const f of fresh) {
      const left = Math.min(frameMs, end - performance.now());
      if (left <= 0) return done.size;
      done.add(f);
      await inTime(
        (async () => {
          const until = performance.now() + left;
          const look = (block: "start" | "end") => show(f, block).then(() => f.evaluate(scrollInside, { minSidePx, quietMs, capMs: until - performance.now(), tall, bottom: block === "end" }));
          // One taller than the window shows its last part only from its lower edge.
          if (await look("start")) await look("end");
        })(),
        left,
      );
    }
  }
  if (done.size > 0) for (const f of [page.mainFrame(), ...done]) await inTime(f.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: "instant" })), 500);
  return done.size;
}

/**
 * Runs in the frame. Down through its window and through any large box in it
 * that scrolls, until nothing more arrives; it stays at the end. `bottom`: only
 * the end of it. Answers whether it is taller than `tall`, the page's window.
 */
async function scrollInside({ minSidePx, quietMs, capMs, tall, bottom }: { minSidePx: number; quietMs: number; capMs: number; tall: number; bottom: boolean }): Promise<boolean> {
  if (window.innerWidth < minSidePx || window.innerHeight < minSidePx) return false;
  const end = performance.now() + capMs;
  let changed = performance.now();
  const watch = new MutationObserver(() => (changed = performance.now()));
  watch.observe(document, { subtree: true, childList: true });
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const through = async (box: Element, from = 0) => {
    const step = Math.max(200, Math.min(box.clientHeight, tall) * 0.8);
    for (let i = 0, y = from; i < 60 && y < box.scrollHeight + step && performance.now() < end; i++, y += step) {
      box.scrollTo({ left: 0, top: y, behavior: "instant" });
      await pause(60);
    }
    // What the last step asked for is still to come.
    changed = performance.now();
  };
  const root = document.scrollingElement ?? document.documentElement;
  const boxes = [...document.querySelectorAll("body *")].filter((el) => el.scrollHeight > el.clientHeight + 100 && el.clientHeight > window.innerHeight / 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)).slice(0, 5);
  if (bottom) root.scrollTo({ left: 0, top: root.scrollHeight, behavior: "instant" });
  else for (const box of boxes) await through(box);
  const scrolls = root.scrollHeight > root.clientHeight + 1;
  let was = 0;
  for (let i = 0; i < 4 && !bottom && scrolls && root.scrollHeight > was && performance.now() < end; i++) {
    // Again, from where it ended, only when what came in made it longer.
    const from = was;
    was = root.scrollHeight;
    await through(root, from);
    while (performance.now() - changed < quietMs && performance.now() < end) await pause(50);
  }
  while (performance.now() - changed < (scrolls || boxes.length > 0 ? quietMs : quietMs / 3) && performance.now() < end) await pause(50);
  watch.disconnect();
  return window.innerHeight > tall;
}

/** A button's whole name, however the person typing it wrote its apostrophes, quotation marks, capitals and spaces. */
const typedName = (name: string): RegExp =>
  new RegExp(`^\\s*${name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’‘]/g, "['’‘]").replace(/["“”]/g, "[\"“”]").replace(/\s+/g, "\\s+")}\\s*$`, "i");

/**
 * Press the button a site's settings name, when the page has opened with a
 * box in front of it. Only a button inside such a box, only by its whole
 * name, and once: the scanner presses nothing else, anywhere. A button that
 * leads away from the page leaves nothing to say about it.
 */
async function pressInBox(page: Page, name: string): Promise<string | null> {
  if (checkPopUp(await agent(page, "popUp")).behind === 0) return null;
  const named = await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: typedName(name) }).all();
  // A page can hold other dialogs, with a button of the same name, that are not the one in front.
  const inFront = (el: Element): boolean => {
    for (let at: Element | null = el; at; at = at.parentElement ?? ((at.getRootNode() as ShadowRoot).host || null)) if (at.getAttribute("aria-modal") === "true" || at.matches("dialog:modal")) return true;
    return false;
  };
  let button: Locator | null = null;
  for (const one of named.slice(0, 20)) if (!button && (await one.evaluate(inFront, undefined, { timeout: scanning.popUp.pressMs }).catch(() => false))) button = one;
  if (!button) return null;
  const address = () => page.url().split("#")[0];
  const before = address();
  try {
    await button.click({ timeout: scanning.popUp.pressMs, noWaitAfter: true });
    // The pointer is not left where the button was: what is there now would show itself hovered.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(scanning.popUp.settleMs);
  } catch (error) {
    // It was there, and could not be pressed (covered, or moving): the page is read as it is, and the box is reported.
    if (address() === before && error instanceof Error && error.name === "TimeoutError") return null;
    if (address() === before) throw error;
  }
  if (address() !== before) throw new Error(`pressing “${name}” led to another page`);
  return name;
}

interface Pass {
  /** the images the engines passed, with their attributes, for own.ts */
  images: NormalizedResult[];
  runs: EngineRun[];
  mutated: number;
  resolutions: (Resolution | null)[];
  flat: EngineResult[];
  resolveMs: number;
}

/** First URL in a HAR: the page that was recorded. */
export function harPage(har: string): { url: string; startedAt: Date | null } {
  const log = (JSON.parse(readFileSync(har, "utf8")) as { log: { entries: { request: { url: string }; startedDateTime?: string }[] } }).log;
  const first = log.entries[0];
  if (!first) throw new Error(`${har}: the HAR has no entries`);
  const started = first.startedDateTime ? new Date(first.startedDateTime) : null;
  return { url: first.request.url, startedAt: started && !Number.isNaN(started.getTime()) ? started : null };
}

function emptyResult(url: string, versions: Versions): PageResult {
  return {
    url,
    finalUrl: null,
    status: "failed",
    statusReason: null,
    httpStatus: null,
    title: null,
    versions,
    timing: { loadMs: 0, stabilizeMs: 0, axeMs: 0, alfaMs: 0, resolveMs: 0, totalMs: 0 },
    attempts: 0,
    stable: false,
    network: { pendingRequests: 0, replayUnmatched: [], replayApproximate: 0 },
    elements: null,
    identity: null,
    rulesFired: [],
    unmappedRules: [],
    results: [],
    findings: [],
    pageLevelFindings: 0,
    score: null,
    engineComparison: [],
  };
}

/**
 * The result for a page the scanner itself could not process (the browser
 * crashed, the scan threw). It is a `failed` page: nothing about the page's
 * issues is concluded from it.
 */
export function failedResult(browser: Browser, url: string, reason: string, map: RuleMap = loadRuleMap(), trust: TrustTable = loadTrust()): PageResult {
  return { ...emptyResult(url, scanVersions(browser, map, trust)), status: "failed", statusReason: reason };
}

function identityStats(flat: EngineResult[], resolutions: (Resolution | null)[]): IdentityStats {
  const byEngine: IdentityStats["byEngine"] = { alfa: { targets: 0, resolved: 0 }, axe: { targets: 0, resolved: 0 } };
  flat.forEach((result, i) => {
    if (!result.target) return;
    byEngine[result.engine].targets++;
    if (resolutions[i]?.path) byEngine[result.engine].resolved++;
  });
  const targets = byEngine.alfa.targets + byEngine.axe.targets;
  const resolved = byEngine.alfa.resolved + byEngine.axe.resolved;
  return { targets, resolved, rate: targets === 0 ? null : resolved / targets, byEngine };
}

function byIdentity(a: NormalizedResult, b: NormalizedResult): number {
  return (
    a.engine.localeCompare(b.engine) ||
    a.ruleId.localeCompare(b.ruleId, "en", { numeric: true }) ||
    (a.nodePath ?? "~").localeCompare(b.nodePath ?? "~") ||
    a.outcome.localeCompare(b.outcome) ||
    a.message.localeCompare(b.message)
  );
}

function rulesFired(results: NormalizedResult[], map: RuleMap): RuleFired[] {
  const fired = new Map<string, RuleFired>();
  for (const r of results) {
    const key = ruleKey(r.engine, r.ruleId);
    let entry = fired.get(key);
    if (!entry) {
      const info = map.rules[key];
      entry = { engine: r.engine, ruleId: r.ruleId, check: r.check, mappedBy: info ? info.mappedBy : "unmapped", outcomes: {} };
      fired.set(key, entry);
    }
    entry.outcomes[r.outcome] = (entry.outcomes[r.outcome] ?? 0) + 1;
  }
  return [...fired.values()].sort((a, b) => ruleKey(a.engine, a.ruleId).localeCompare(ruleKey(b.engine, b.ruleId)));
}

/** Everything whose version is stamped on a scan (design §7.6). */
export function scanVersions(browser: Browser, map: RuleMap = loadRuleMap(), trust: TrustTable = loadTrust()): Versions {
  return {
    scanCore: SCAN_CORE_VERSION,
    formula: FORMULA_VERSION,
    ruleMap: map.version,
    trust: `${trust.version} / exceptions ${loadExceptions().version}${scanning.revision > 1 ? ` / scanning ${scanning.revision}` : ""}`,
    axe: engines.find((e) => e.id === "axe")!.version,
    alfa: engines.find((e) => e.id === "alfa")!.version,
    playwright: PLAYWRIGHT_VERSION,
    chromium: browser.version(),
  };
}

/**
 * Scan one page (design §5): render, stabilize, decide the status, run both
 * engines on the same stabilized page, resolve their targets to canonical
 * paths, normalize, merge, reconcile, score.
 */
export async function scanPage(browser: Browser, url: string, options: ScanOptions = {}): Promise<PageResult> {
  const relay = options.proxy ? await startRelay(options.proxy, config.egressConnections.perPage) : null;
  let result: PageResult;
  try {
    result = await scanThrough(browser, url, options, relay?.url);
  } finally {
    await relay?.close();
  }
  // The page did not get everything it asked for, and it cannot be known what
  // was missing: nothing is concluded from it (AGENTS.md rule 3).
  const why = relay?.lost ? `${SCANNER_CONNECTION} the scanner's own proxy was full or could not be reached while the page loaded` : relay?.turnedAway ? `the page opened more than ${config.egressConnections.perPage} connections at once` : null;
  if (why) return { ...emptyResult(url, result.versions), httpStatus: result.httpStatus, finalUrl: result.finalUrl, timing: result.timing, network: result.network, status: "failed", statusReason: why };
  return withoutPersonalData(result);
}

/** How the reason begins when the scanner's own connection failed: the page is not at fault, and is tried again. */
export const SCANNER_CONNECTION = "scanner connection:";

/**
 * The last pass before a result leaves here (rule 9). Engines and the page
 * are asked about elements by path, so paths are masked only now: an address
 * in broken markup (`<dana@example.org>`) is an element, and in the path of
 * everything inside it. The fingerprint has no path in it.
 */
function withoutPersonalData(result: PageResult): PageResult {
  const known = new Map<string, string>();
  const clean = <T extends string | null>(path: T): T => {
    if (path === null) return path;
    let masked = known.get(path);
    if (masked === undefined) known.set(path, (masked = maskText(path)));
    return masked as T;
  };
  for (const r of result.results) r.nodePath = clean(r.nodePath);
  for (const f of [...result.findings, ...(result.crossCheck?.alone ?? [])]) f.nodePath = clean(f.nodePath);
  for (const c of result.contrast ?? []) c.nodePath = clean(c.nodePath);
  for (const f of result.focus ?? []) f.nodePath = clean(f.nodePath);
  for (const i of result.imageText?.asked ?? []) i.nodePath = clean(i.nodePath);
  if (result.imageText?.missed) result.imageText.missed = result.imageText.missed.map(clean);
  for (const p of [...(result.imageText?.pictures ?? []), ...(result.tooWide?.asked ?? []), ...(result.tooWide?.pictures ?? [])]) p.nodePath = clean(p.nodePath);
  for (const m of [...(result.screenshot?.marks ?? []), ...(result.screenshot?.places ?? [])]) m.path = clean(m.path);
  if (result.statusReason) result.statusReason = maskMessage(result.statusReason);
  return result;
}

async function scanThrough(browser: Browser, url: string, options: ScanOptions, proxy: string | undefined): Promise<PageResult> {
  const map = options.ruleMap ?? loadRuleMap();
  const trust = options.trust ?? loadTrust();
  const markers = options.markers ?? loadBlockMarkers();
  const limits = options.limits ?? LIMITS;
  const versions = scanVersions(browser, map, trust);
  const result = emptyResult(url, versions);
  const timing: Timing = result.timing;
  const started = performance.now();

  const fixedTime = options.har ? (harPage(options.har).startedAt ?? undefined) : undefined;
  const rendered = await render(browser, url, {
    ...(options.har ? { har: options.har } : {}),
    ...(options.recordHar ? { recordHar: options.recordHar } : {}),
    ...(fixedTime ? { fixedTime } : {}),
    ...(options.confine ? { confine: options.confine } : {}),
    ...(options.refusePaths ? { refusePaths: options.refusePaths } : {}),
    ...(options.cookies ? { cookies: options.cookies } : {}),
    ...(proxy ? { proxy } : {}),
    limits,
  });
  const { context, page, facts, network } = rendered;
  timing.loadMs = rendered.loadMs;

  // A page whose script never yields answers no question, and a question to
  // a page has no time limit of its own. Closing the page ends them all.
  // The abort ends what is not a question to the page: an engine's own work.
  let outOfTime = false;
  const over = new AbortController();
  const clock = pageClock(limits.pageMs === undefined ? undefined : limits.pageMs - (performance.now() - started), () => {
    outOfTime = true;
    over.abort();
    void context.close().catch(() => {});
  });

  try {
    result.httpStatus = facts.httpStatus ?? null;
    result.finalUrl = facts.finalUrl ?? null;
    if (options.scopeHosts) facts.scopeHosts = options.scopeHosts;

    let stabilized: Stabilized = { stable: false, waitedMs: 0, mutations: 0 };
    let pressed: string | null = null;
    if (!facts.error) {
      // A non-HTML response (a PDF, an image) has no document to stabilize.
      const early = detectStatus(facts, markers, limits);
      if (early.status === "not-html" || early.status === "gone") {
        result.status = early.status;
        result.statusReason = early.reason;
        return result;
      }
      await installAgent(page);
      stabilized = await stabilize(page, network);
      if (options.pressFirst) pressed = await pressInBox(page, options.pressFirst);
      if (pressed) stabilized = await stabilize(page, network);
      result.network = { pendingRequests: stabilized.pendingRequests ?? 0, replayUnmatched: [...new Set(network.unmatched)].sort(), replayApproximate: network.approximate, ...(network.refused.length ? { refused: [...new Set(network.refused)].sort() } : {}) };
      timing.stabilizeMs = stabilized.waitedMs;
      const selectors = markers.markers.filter((m) => m.where === "selector").map((m) => m.pattern);
      const info = checkPageInfo(await agent(page, "pageInfo", selectors, options.contentSelector ?? ""));
      facts.title = info.title;
      facts.html = info.html;
      facts.frames = info.frames;
      facts.matchedSelectors = info.matched;
      facts.textLength = info.textLength;
      facts.elements = info.elements;
      if (!facts.contentType) facts.contentType = info.contentType;
      facts.transferBytes = Math.max(facts.transferBytes ?? 0, 0);
      result.title = info.title;
      result.elements = info.elements;
      result.links = [...new Set(info.links)].sort();
      result.embeds = [...new Set(info.frames.flatMap((src) => URL.parse(src, page.url())?.href ?? []))].filter((src) => /^https?:/.test(src)).sort();
      result.hiddenLinks = [...new Set(info.hiddenLinks)].sort();
      // What is made anew for every visit is not a change to the page: a nonce, and
      // an email address as Cloudflare hides it. Nothing else is left out: a value that
      // looks like a token can be a color, a date in a file's name or the number of a map,
      // and a page taken for unchanged keeps a result that is no longer true of it.
      result.contentHash = createHash("sha256")
        // An empty class says what no class says; scripts that take a class off leave one or the other.
        .update(info.content.replace(/ class=""/g, "").replace(/ (?:nonce|data-cfemail)="[^"]*"/g, "").replace(/(\/cdn-cgi\/l\/email-protection#)[0-9a-f]+/g, "$1").replace(/\s+/g, " "))
        .digest("hex")
        .slice(0, 32);
    }

    const verdict = detectStatus(facts, markers, limits);
    result.status = verdict.status;
    result.statusReason = verdict.reason;
    if (verdict.status === "scanned" && options.probeOnly && options.homePicture) {
      const top = await takeTop(page).catch(() => null);
      if (top) result.homePicture = top;
    }
    if (verdict.status !== "scanned" || options.probeOnly) return result;
    if (options.onTop) {
      // Twice at most: a map that is still drawing itself has no first picture.
      const top = await takeShot(page, [], options.onTop.height).catch(() => takeShot(page, [], options.onTop!.height)).catch(() => null);
      await agent<void>(page, "clearShot").catch(() => {});
      if (top) options.onTop.keep(top.jpeg);
      if (options.onTop.only) return result;
    }

    // Both engines on the same stabilized page, with mutations counted across
    // both. If the DOM moved, stabilize again and run both once more; if it
    // moves again, the page is unstable (design §5.3).
    let pass: Pass | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      result.attempts = attempt;
      if (attempt === 2) {
        stabilized = await stabilize(page, network);
      result.network = { pendingRequests: stabilized.pendingRequests ?? 0, replayUnmatched: [...new Set(network.unmatched)].sort(), replayApproximate: network.approximate, ...(network.refused.length ? { refused: [...new Set(network.refused)].sort() } : {}) };
        timing.stabilizeMs += stabilized.waitedMs;
      }
      await agent<number>(page, "begin");
      const runs: EngineRun[] = [];
      for (const engine of engines) runs.push(await engine.run(page, over.signal));
      const mutated = checkNumber(await agent(page, "mutations"), "its changes");

      const flat = runs.flatMap((run) => run.results);
      const resolveStarted = performance.now();
      const requests = flat
        .map((r, index) => ({ r, index }))
        .filter(({ r }) => r.target !== null)
        .map(({ r, index }) => ({ index, ref: r.target, detail: r.outcome !== "passed" }));
      // The images the engines passed are asked for again with their attributes,
      // for a11yblick's own check (own.ts). Kept apart, so a stored engine
      // result stays exactly what it was.
      const images = flat.filter((r) => r.target !== null && r.outcome === "passed" && map.rules[ruleKey(r.engine, r.ruleId)]?.check === IMAGE_CHECK);
      const refs = [...requests.map(({ ref, detail }) => ({ ref, detail })), ...images.map((r) => ({ ref: r.target, detail: true }))];
      const all = checkResolutions(await agent(page, "resolve", refs, options.contentSelector ?? ""), refs.length);
      const answers = all.slice(0, requests.length);
      const seenImages = images.map((r, i) => normalize(r, all[requests.length + i] ?? null, map));
      await agent<void>(page, "stopCounting");
      const resolutions: (Resolution | null)[] = flat.map(() => null);
      requests.forEach(({ index }, i) => (resolutions[index] = answers[i] ?? null));
      pass = { runs, mutated, resolutions, flat, images: seenImages, resolveMs: Math.round(performance.now() - resolveStarted) };
      if (mutated === 0) break;
    }
    if (!pass) throw new Error("no engine pass ran");

    result.stable = pass.mutated === 0;
    if (!result.stable) {
      result.status = "unstable";
      result.statusReason = `the DOM changed while the engines ran (${pass.mutated} mutations on the second pass)`;
    }
    timing.resolveMs = pass.resolveMs;
    for (const run of pass.runs) {
      if (run.engine === "axe") timing.axeMs = run.durationMs;
      else timing.alfaMs = run.durationMs;
    }

    // Asked last, on the page the engines read: a box may have opened late.
    const unread = await network.framesUnread();
    if (unread.length) result.framesUnread = unread;
    const front = checkPopUp(await agent(page, "popUp"));
    if (front.behind || pressed) result.popUp = { behind: front.behind, buttons: front.behind ? front.buttons.map((name) => shorten(maskText(name), 80)) : [], pressed };

    result.identity = identityStats(pass.flat, pass.resolutions);
    const frames = await framesOf(page, pass);
    // Engines do not promise an order (Alfa's varies run to run), so the
    // stored results are put in one: same page, same bytes out.
    result.results = pass.flat.map((r, i) => normalize(r, pass!.resolutions[i] ?? null, map, frames[i])).sort(byIdentity);
    result.rulesFired = rulesFired(result.results, map);
    result.unmappedRules = result.rulesFired.filter((r) => r.mappedBy === "unmapped").map((r) => ruleKey(r.engine, r.ruleId));
    const merged = merge(applyExceptions(result.results), map, trust);
    result.findings = [...merged.findings, ...ownFindings(pass.images, map)];
    result.pageLevelFindings = merged.pageLevel;
    // An unstable page keeps its results, marked; it is never scored (§5.2).
    result.score = result.status === "scanned" ? scorePage(result.findings, map) : null;
    labelSet([result], map);
    // Compared for unstable pages too: the criteria are worked out, not scored.
    const criteria = (result.score ?? scorePage(result.findings, map)).criteria;
    result.engineComparison = compareEngines(result.results, result.findings, criteria, map);
    const unsure: ContrastTarget[] = [];
    if (scanning.contrast.measure && result.status === "scanned") {
      // After everything that decides the result: this hides text for an
      // instant to see what is behind it, and what it finds is evidence for
      // a reviewer, not a result (design §5.9).
      // Every contrast finding left to a person, whatever the reason: axe-core
      // could not tell, or only a rule not trusted to decide failed it (§5.8).
      const selectors = new Map<string, string>();
      pass.flat.forEach((r, i) => {
        const path = pass!.resolutions[i]?.path;
        if (r.engine !== "axe" || r.ruleId !== "color-contrast" || !path || r.target?.kind !== "axe") return;
        // One plain selector: an element inside a frame or a shadow tree is left to the reviewer.
        const [only, ...rest] = r.target.selector;
        if (typeof only === "string" && rest.length === 0) selectors.set(path, only);
      });
      for (const finding of result.findings) {
        if (finding.check !== "color-contrast" || finding.outcome !== "needsReview" || !finding.nodePath) continue;
        // axe-core's own selector when it has one; else the element's path, which is an XPath.
        unsure.push({ nodePath: finding.nodePath, selector: selectors.get(finding.nodePath) ?? selectorOf(finding.nodePath) });
      }
      if (unsure.length) {
        const measured = await measureContrast(page, unsure).catch(() => []);
        if (measured.length) result.contrast = measured;
      }
    }
    let asked: ShotPlace[] = [];
    if (scanning.imageText.read && result.status === "scanned") {
      // Before the pictures, so that the page has seen nothing of them yet (design §5.12).
      const failing = new Set(result.findings.filter((f) => f.check === FILE_NAME_CHECK && f.nodePath).map((f) => f.nodePath!));
      const from = performance.now();
      // When it breaks off, at least one was not read, and nobody knows of which.
      const images = await clock.apart(scanning.imageText.budgetMs, () => readImages(page, options.contentSelector ?? "", failing)).catch(() => ({ asked: [], missed: [], unread: 1 }));
      result.imageText = { asked: images.asked.map((i) => i.evidence), missed: images.missed.map((i) => i.place.path), unread: images.unread };
      timing.imagesMs = Math.round(performance.now() - from);
      asked = [...images.asked, ...images.missed].map((i) => i.place);
      const findings = [...images.asked.map((i) => askPerson(i.at, map, IMAGE_TEXT_CHECK)), ...images.missed.map((i) => askPerson(i.at, map, IMAGE_UNREAD_CHECK))].filter((f) => f !== null);
      if (findings.length) {
        result.findings = [...result.findings, ...findings];
        result.score = scorePage(result.findings, map);
        labelSet([result], map);
      }
    }
    if (result.status === "scanned") {
      // What no engine can enter was not tested: a person is asked (design §5.16).
      const from = performance.now();
      const closed = (await closedPlaces(page, options.contentSelector ?? "")).flatMap(({ at, mark }) => {
        const asked = askPerson(at, map, CLOSED_PART_CHECK);
        return asked ? [{ ...asked, evidence: mark }] : [];
      });
      timing.closedMs = Math.round(performance.now() - from);
      if (closed.length) {
        result.findings = [...result.findings, ...closed];
        result.score = scorePage(result.findings, map);
        labelSet([result], map);
      }
    }
    if (options.screenshot && result.status === "scanned") {
      // After everything that reads the page: the picture changes the page (outlines, blocked-out
      // fields), and only the phone measurement and the look at focus come after it, with what the picture added taken away. A page whose picture
      // cannot be taken is still a scanned page.
      const clean = options.cleanPicture ? await takeShot(page, []).catch(() => null) : null;
      if (clean) result.cleanPicture = clean.jpeg;
      const shot = await takeShot(page, result.findings).catch(() => null);
      if (shot) {
        const listed = new Set(shot.places.map((p) => p.path));
        shot.places.push(...asked.filter((p) => !listed.has(p.path) && inPicture(p, shot.width, shot.height)));
        result.screenshot = shot;
      }
      if (options.homePicture) {
        const top = await takeTop(page).catch(() => null);
        if (top) result.homePicture = top;
      }
    }
    if (scanning.crossCheck.run && result.status === "scanned") {
      // The score is settled and the pictures are taken: a third engine can change neither (design §5.14).
      const from = performance.now();
      result.crossCheck = await agent<void>(page, "clearShot")
        .then(() => crossCheck(page, result.findings, map))
        // Asked once more: the agent answers only while the page that was scored is still there.
        .then((cross) => agent<void>(page, "clearShot").then(() => cross))
        .catch(() => null);
      timing.crossMs = Math.round(performance.now() - from);
    }
    const known = new Set((result.contrast ?? []).map((m) => m.nodePath));
    const missed = unsure.filter((t) => !known.has(t.nodePath));
    if (missed.length) {
      // It narrows the page to a phone's width (design §5.9).
      const onPhone = await agent<void>(page, "clearShot").then(() => measureOnPhone(page, missed)).catch(() => []);
      if (onPhone.length) result.contrast = [...(result.contrast ?? []), ...onPhone].sort((a, b) => a.nodePath.localeCompare(b.nodePath));
    }
    /** Take pictures with what is private on the screen known, and the parts closed to the page's scripts with it. */
    const withPrivate = async (work: (onScreen: () => Promise<Box[]>) => Promise<void>) => {
      await agent<void>(page, "clearShot");
      const closed = await closedParts(page);
      try {
        await work(async () => {
          // Moved to where the picture shows it, before its place is asked. What starts again at once gets no picture.
          await agent(page, "holdStill", false);
          if ((await agent<boolean>(page, "isStill", false)) !== true) throw new Error("the page does not stand still");
          const boxes = checkBoxes(await agent(page, "privateOnScreen"));
          const hidden = await closed.boxes();
          if (!hidden.length) return boxes;
          const [left, top] = await page.evaluate(() => [Math.round(window.scrollX), Math.round(window.scrollY)] as const);
          return [...boxes, ...hidden.map((b) => ({ ...b, x: b.x - left, y: b.y - top }))];
        });
      } finally {
        await closed.close();
      }
    };
    if (result.status === "scanned") {
      await agent<void>(page, "clearShot").catch(() => {});
      const own = await lookAtColours(page, result.findings, map, options.contentSelector ?? "");
      if (own.length) {
        result.findings = [...result.findings, ...own];
        result.score = scorePage(result.findings, map);
        labelSet([result], map);
      }
    }
    if (result.status === "scanned") {
      // It narrows the page, so it comes after all that reads it as it was (design §5.17).
      const from = performance.now();
      await agent<void>(page, "clearShot").catch(() => {});
      const wide = await lookForTooWide(page, options.contentSelector ?? "");
      result.tooWide = { asked: wide.map(({ at, right, cut }) => ({ nodePath: at.path!, right, cut })) };
      const asked = wide.flatMap(({ at, evidence }) => {
        const question = askPerson(at, map, TOO_WIDE_CHECK);
        return question ? [{ ...question, evidence }] : [];
      });
      if (asked.length) {
        result.findings = [...result.findings, ...asked];
        result.score = scorePage(result.findings, map);
        labelSet([result], map);
        const paths = wide.filter((w) => w.right !== null).map((w) => w.at.path!);
        if (options.screenshot && paths.length)
          await withPrivate(async (onScreen) => {
            const pictures = await pictureUnread(page, paths, onScreen, true);
            if (pictures.length) result.tooWide!.pictures = pictures;
          }).catch(() => {});
      }
      timing.tooWideMs = Math.round(performance.now() - from);
    }
    if (options.screenshot && result.status === "scanned") {
      const unread = result.imageText?.missed ?? [];
      const paths = scanning.focus.capture ? result.findings.filter((f) => f.check === "focus-visible" && f.outcome === "needsReview" && f.nodePath).map((f) => f.nodePath!) : [];
      if (unread.length || paths.length) {
        // Last of all: these scroll the page, and giving focus can open menus and move it (design §5.10).
        await (async () => {
          const view = page.viewportSize();
          if (view && view.width !== scanning.viewport.width) {
            await agent<void>(page, "clearShot");
            await page.setViewportSize({ ...scanning.viewport });
            await page.waitForTimeout(250);
          }
          await withPrivate(async (onScreen) => {
            const pictures = unread.length ? await pictureUnread(page, unread, onScreen) : [];
            if (pictures.length) result.imageText!.pictures = pictures;
            const seen = paths.length ? await seeFocus(page, paths, onScreen) : [];
            if (seen.length) result.focus = seen;
          });
        })().catch(() => {});
      }
    }
    // What only the third engine reports is a question for a person: the check is not passed while it is open (design §7.1).
    if (result.score && result.crossCheck?.alone.length) result.score = scorePage([...result.findings, ...result.crossCheck.alone], map);
    if (result.score) {
      const counted = new Map(result.score.criteria.map((c) => [c.criterion, c.outcome]));
      result.engineComparison = result.engineComparison.map((c) => ({ ...c, reconciled: counted.get(c.criterion) ?? c.reconciled }));
    }
    // Images nobody read, a third engine that did not finish, or a part of the page behind a box, are work left to do: no 100 (design §7.2).
    if (result.score && (result.crossCheck === null || (result.imageText?.unread ?? 0) > 0 || (result.popUp?.behind ?? 0) > 0 || result.framesUnread)) result.score = { ...result.score, score: ratio(result.score.passed, result.score.failed, result.score.needsReview, true) };
    return result;
  } catch (error) {
    result.status = "failed";
    result.statusReason = outOfTime ? `timed out: the page was still not tested after ${Math.round(limits.pageMs! / 1000)} seconds` : `scan error: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`;
    result.score = null;
    return result;
  } finally {
    clock.stop();
    timing.totalMs = Math.round(performance.now() - started);
    await context.close().catch(() => {});
  }
}

/** The parts of a page that are closed to every engine; the whole page, when it cannot be said whether it has any. */
async function closedPlaces(page: Page, contentSelector: string): Promise<{ at: Resolution; mark: string }[]> {
  try {
    const closed = await closedParts(page);
    try {
      const hosts = await closed.hosts();
      if (!hosts.length) return [];
      const places = checkResolutions(await agentOn(page, "describe", hosts.map((h) => h.id), contentSelector), hosts.length);
      if (places.some((p) => !p.path || !p.snippet)) throw new Error("one of them has no place");
      return places.map((at, i) => ({ at, mark: hosts[i]!.mark })).sort((a, b) => (a.at.path! < b.at.path! ? -1 : 1));
    } finally {
      await closed.close();
    }
  } catch {
    // What is in such a part could not be seen, so neither could a change of it: a pass covers this visit alone.
    const at: Resolution = { path: "/html[1]", snippet: { t: "html", a: [], c: [] }, landmark: "none", inContent: null };
    return [{ at, mark: randomUUID().replaceAll("-", "") }];
  }
}

/** The picture is no taller than this; a longer page is cut off, and says so. */
export const SHOT_MAX_HEIGHT: number = scanning.picture.maxHeightPx;
const SHOT_MAX_MARKS: number = scanning.picture.maxMarks;
const SHOT_MAX_PLACES = 2_000;
const inPicture = (p: ShotPlace, width: number, height: number) => p.x >= 0 && p.y >= 0 && p.x < width && p.y < height;

/** Smaller than this, a frame shows nobody anything: it counts visits, or keeps a sign-in. */
const FRAME_LEAST_PX = 40;

/** Content from other addresses that can be seen on the page. Asked of the browser, not of the page. */
async function othersFrames(page: Page): Promise<ShotFrame[]> {
  const own = new URL(page.url()).host;
  const [left, top] = await page.evaluate(() => [window.scrollX, window.scrollY] as const);
  const out: ShotFrame[] = [];
  for (const frame of page.mainFrame().childFrames().slice(0, scanning.picture.maxFrames)) {
    const host = URL.canParse(frame.url()) ? new URL(frame.url()).host : "";
    if (!host || host === own) continue;
    const element = await frame.frameElement().catch(() => null);
    const box = (await element?.isVisible().catch(() => false)) ? await element!.boundingBox().catch(() => null) : null;
    await element?.dispose().catch(() => {});
    if (!box || box.width < FRAME_LEAST_PX || box.height < FRAME_LEAST_PX) continue;
    out.push({ host, x: Math.max(0, Math.round(box.x + left)), y: Math.max(0, Math.round(box.y + top)), w: Math.round(box.width), h: Math.round(box.height) });
  }
  return out;
}

/** The page's picture. A very tall page is given a window as tall as its picture, in which the browser need not show the rest (`tallPagePx`). */
async function takeShot(page: Page, findings: Finding[], maxHeight: number = SHOT_MAX_HEIGHT): Promise<PageShot> {
  const tall = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await tall();
  if (before <= scanning.picture.tallPagePx) return shoot(page, findings, maxHeight, true);
  const { width, height } = scanning.viewport;
  try {
    await page.setViewportSize({ width, height: maxHeight });
    // A part made as tall as the window would fill the picture: such a page is left without one.
    if (Math.abs((await tall()) - before) > maxHeight / 2) throw new Error("the page grew with its window");
    return await shoot(page, findings, maxHeight, false);
  } finally {
    await page.setViewportSize({ width, height });
  }
}

async function shoot(page: Page, findings: Finding[], maxHeight: number, fullPage: boolean): Promise<PageShot> {
  // Scored failures first, then the others; each element once.
  const failed = findings.filter((f) => f.outcome === "failed" && f.nodePath);
  const wanted = [...new Set([...failed.filter((f) => f.scored), ...failed.filter((f) => !f.scored)].map((f) => f.nodePath!))];
  await page.evaluate(() => window.scrollTo(0, 0));
  // What an earlier picture added goes first: thousands of blocks, each with its styles, are not to be described too.
  await agent<void>(page, "clearShot");
  // What moves goes first to where the picture will show it. A page that starts it again each time is stopped where it is.
  let moving = 1;
  for (let i = 0; i < 3 && moving; i++) {
    moving = Number(await agent(page, "holdStill", false));
    if (moving) await page.waitForTimeout(scanning.picture.stillMs);
  }
  const paused = moving > 0;
  if (paused) await agent(page, "holdStill", true);
  const closed = await closedParts(page);
  const covered = await closed.boxes().finally(() => closed.close());
  const ready = checkShot(await agent(page, "prepareShot", wanted, SHOT_MAX_MARKS, covered, scanning.picture.maxCovered), SHOT_MAX_MARKS);
  // If what was blocked out cannot be shown to be on top, there is no picture.
  if (!ready.ok) throw new Error("the blocked-out parts could not be put on top of the page");
  const width = Math.min(ready.width, 1920);
  const height = Math.min(ready.height, maxHeight);
  const jpeg = await page.screenshot({ type: "jpeg", quality: 55, fullPage, clip: { x: 0, y: 0, width, height }, animations: paused ? "allow" : "disabled", caret: "hide", timeout: 15_000 });
  // The page's scripts ran while the picture was taken: one that took the blocks away, or moved what is under them, has no picture.
  const after = await closedParts(page);
  const still = await after.boxes().finally(() => after.close());
  if (ready.hidden > 0 && (await agent<boolean>(page, "isStill", paused)) !== true) throw new Error("the page moved while its picture was taken");
  if ((await agent<boolean>(page, "shotStands", still)) !== true) throw new Error("the page changed while its picture was taken");
  const marks = ready.marks.filter((m) => m.y < height && m.x < width);
  const review = [...new Set(findings.filter((f) => f.outcome === "needsReview" && f.nodePath).map((f) => f.nodePath!))].slice(0, SHOT_MAX_PLACES);
  const places = checkPlaces(await agent(page, "placesOf", review), review).filter((p) => inPicture(p, width, height));
  const frames = (await othersFrames(page).catch(() => [])).filter((f) => inPicture({ ...f, path: "" }, width, height));
  return { jpeg, width, height, cut: ready.height > height, places, marks, frames, unmarked: wanted.length - marks.length };
}

/**
 * The top of a home page as a visitor sees it: nothing outlined and nothing
 * covered (design §5.6; the owner's decision of December 27, 2026). Taken after
 * the other pictures, and until two in a row are the same: on the server the
 * first picture of a page has been without an image that the next one showed.
 */
async function takeTop(page: Page): Promise<Buffer | null> {
  const { homeHeightPx: height, homeTries, homeImagesMs, homeShotMs: timeout } = scanning.picture;
  await agent<void>(page, "clearShot");
  await page.evaluate(() => window.scrollTo(0, 0));
  await agent(page, "imagesDrawn", height, homeImagesMs);
  const take = () => page.screenshot({ type: "jpeg", quality: 55, clip: { x: 0, y: 0, width: scanning.viewport.width, height }, fullPage: true, animations: "disabled", caret: "hide", timeout });
  let last = await take();
  for (let i = 1; i < homeTries; i++) {
    const next = await take().catch(() => null);
    if (!next || next.equals(last)) break;
    last = next;
  }
  return last;
}

export interface ScanManyOptions extends ScanOptions {
  concurrency?: number;
  /** per-URL HAR files, when replaying */
  hars?: Record<string, string>;
  onPage?: (result: PageResult) => void;
}

/** Scan several pages with bounded concurrency. Results keep the input order. */
export async function scanPages(browser: Browser, urls: string[], options: ScanManyOptions = {}): Promise<PageResult[]> {
  const { concurrency = 3, hars, onPage, ...scan } = options;
  const results: PageResult[] = new Array(urls.length);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const index = next++;
      const url = urls[index]!;
      const har = hars?.[url];
      const result = await scanPage(browser, url, har ? { ...scan, har } : scan);
      results[index] = result;
      onPage?.(result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, urls.length)) }, worker));
  return results;
}

/**
 * Record one page load to a HAR file for offline replay. The page is taken
 * through the scanner's own stabilization first (API calls answered, page
 * scrolled through, delayed timers fired), so the recording holds what a
 * replay will ask for. The file is written when the context closes.
 */
export async function recordPage(browser: Browser, url: string, har: string): Promise<{ httpStatus: number | null; pendingRequests: number }> {
  const { context, page, facts, network } = await render(browser, url, { recordHar: har });
  try {
    if (facts.error) throw new Error(`${facts.error.kind}: ${facts.error.message}`);
    await installAgent(page);
    const stabilized = await stabilize(page, network);
    return { httpStatus: facts.httpStatus ?? null, pendingRequests: stabilized.pendingRequests ?? 0 };
  } finally {
    await context.close();
  }
}

/** The parts of a result that must be identical run to run. */
export function stableView(result: PageResult): unknown {
  // `attempts` says how the result was reached (one engine pass or two), not
  // what it is, so like the timings it is left out.
  const { timing: _timing, attempts: _attempts, ...rest } = result;
  // On a replay, `replayUnmatched` lists what the page asked for that the
  // recording does not hold. Analytics scripts send those when their own
  // timers fire, so the list depends on the moment the page was captured. It
  // says something about the replay, nothing about the page's result.
  const { replayUnmatched: _unmatched, ...network } = rest.network;
  return { ...rest, network };
}

/**
 * For each result about an element inside a frame the page cannot reach into
 * (someone else's chart, map or video): the host the frame was loaded from.
 * The host only: the rest of an address can carry keys.
 */
async function framesOf(page: Page, pass: Pick<Pass, "flat" | "resolutions">): Promise<(string | null)[]> {
  const known = new Map<string, string | null>();
  const out: (string | null)[] = [];
  for (const [i, result] of pass.flat.entries()) {
    const target = result.target;
    // The frames the element is in, from the outside in: whose content it is, the innermost says.
    const frames = target?.kind === "axe" ? target.selector.slice(0, -1) : [];
    if (result.outcome === "passed" || frames.length === 0 || !frames.every((f) => typeof f === "string") || pass.resolutions[i]?.path) {
      out.push(null);
      continue;
    }
    const outer = JSON.stringify(frames);
    if (!known.has(outer)) {
      let host: string | null = null;
      try {
        let within: Frame | null | undefined = page.mainFrame();
        for (const selector of frames as string[]) {
          within = await (await within?.$(selector))?.contentFrame();
          // One with no address of its own is part of the content it stands in.
          const url: string = within?.url() ?? "";
          if (URL.canParse(url)) host = maskText(new URL(url).host.slice(0, 253)) || host;
        }
      } catch {
        // The frame has gone, or has no address: nothing to say about it.
      }
      known.set(outer, host);
    }
    out.push(known.get(outer) ?? null);
  }
  return out;
}

/** What a page looks like without checking it: is it there, did it change, where does it link. */
export interface PageProbe {
  url: string;
  status: PageStatus;
  statusReason: string | null;
  httpStatus: number | null;
  contentHash: string | null;
  links: string[];
  embeds: string[];
  /** those of them the page has but does not show */
  hiddenLinks: string[];
  /** the top of the page, when `homePicture` asked for it */
  homePicture?: Buffer;
  ms: number;
}

/**
 * Load and stabilize a page exactly as a scan does, but run no engine. Used
 * by incremental scans to tell whether a page changed (design §6.2). The
 * result is never stored as a scan of the page.
 */
export async function probePage(browser: Browser, url: string, options: Omit<ScanOptions, "probeOnly"> = {}): Promise<PageProbe> {
  const started = performance.now();
  const page = await scanPage(browser, url, { ...options, probeOnly: true });
  return { url, status: page.status, statusReason: page.statusReason, httpStatus: page.httpStatus, contentHash: page.contentHash ?? null, links: page.links ?? [], embeds: page.embeds ?? [], hiddenLinks: page.hiddenLinks ?? [], ...(page.homePicture ? { homePicture: page.homePicture } : {}), ms: Math.round(performance.now() - started) };
}

export type { EngineId };
