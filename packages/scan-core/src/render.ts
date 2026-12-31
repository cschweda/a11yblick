import { HAND_OVER, begin, handedOver, start, startOn } from "./hand-over.ts";
import { readFileSync } from "node:fs";
import type { Browser, BrowserContext, CDPSession, Frame, Page, Request, Response } from "playwright";
import { instance, scanning } from "../../../a11yblick.config.ts";
import { LIMITS } from "./status.ts";
import type { Limits, PageFacts } from "./status.ts";

// Rendering (design §5.1): a fresh context per page with fixed emulation, so
// two scans of the same page are comparable.

/** The release this code belongs to: stamped on every page's result, and in the user agent. */
export const SCAN_CORE_VERSION: string = instance.version;
// The values below are set in a11yblick.config.ts (`scanning`), where each is explained.
export const USER_AGENT = `a11yblick/${SCAN_CORE_VERSION} (+${scanning.userAgentUrl})`;
export const VIEWPORT = { ...scanning.viewport };
export const TIME_ZONE: string = scanning.timeZone;
export const QUIET_MS: number = scanning.quietMs;
export const STABILIZE_CAP_MS: number = scanning.stabilizeCapMs;
/**
 * How far the page's clock is moved forward, once, before the engines run.
 * A timer the page set for later (a script that patches attributes two
 * seconds after load, a banner on a delay) fires now instead of at some point
 * during or after the scan, which is what made results differ run to run.
 */
export const TIMER_HORIZON_MS: number = scanning.timerHorizonMs;

/**
 * How long stabilization waits for the page's own requests to finish. A
 * single-page app is an empty shell at `load`: its content arrives from an
 * API afterwards, and the DOM can sit perfectly still while it waits.
 */
export const NETWORK_CAP_MS: number = scanning.networkCapMs;
/** Requests that stay open by design never hold a scan up. */
/** Answers below 500 that may be another one next time: refused, too slow, too many. */
const PASSING = new Set([401, 403, 408, 425, 429]);
const LONG_LIVED = new Set(["websocket", "eventsource", "media", "ping"]);

export const AGENT_SOURCE = readFileSync(new URL("./page-agent.js", import.meta.url), "utf8");
/** Each page's agent. Held from here and under no name in the page, so a page can neither put its own in its place nor find it. */
const agents = new WeakMap<Page, { session: CDPSession; api: string }>();

/** The document the browser shows, as the browser itself announces it: a page cannot hold that up, nor change it. */
interface Shown {
  session: CDPSession;
  /** the main frame, whose documents these are */
  frame: string | null;
  /** changes with each document, not when a script rewrites the address */
  document: string | null;
  url: string | null;
  /** the browser's own page, shown because an address did not open */
  errorPage: boolean;
  /** the document whose address and answer are on record: the only one that may be read */
  opened: string | null;
}
const shown = new WeakMap<Page, Shown>();

async function watch(page: Page): Promise<Shown> {
  const session = await page.context().newCDPSession(page);
  const now: Shown = { session, frame: null, document: null, url: null, errorPage: false, opened: null };
  session.on("Page.frameNavigated", ({ frame }) => {
    if (frame.parentId) return;
    now.frame = frame.id;
    now.document = frame.loaderId;
    now.url = frame.url + (frame.urlFragment ?? "");
    now.errorPage = Boolean(frame.unreachableUrl);
  });
  // A script that rewrites the address: the same document.
  session.on("Page.navigatedWithinDocument", ({ frameId, url }) => {
    if (frameId === now.frame) now.url = url;
  });
  await session.send("Page.enable");
  shown.set(page, now);
  return now;
}

export interface RenderOptions {
  /** replay this HAR instead of the network; anything not in it is aborted */
  har?: string;
  /** record the page load to this HAR file */
  recordHar?: string;
  /** freeze Date to this instant (used with `har` so replays are identical) */
  fixedTime?: Date;
  limits?: Limits;
  /**
   * Keep the page to these hosts: a request to any other host is refused.
   * For corpus pages, which must give the same result with or without the
   * internet. `rewrite` maps an address prefix to another (a public address
   * of a file to its local copy) before the host is checked.
   */
  confine?: { hosts: string[]; rewrite?: Record<string, string> };
  /**
   * Paths on the page's own host that are refused: what a hosting service
   * adds to a preview and is no part of the site (its toolbar's script).
   */
  refusePaths?: string[];
  /**
   * Cookies to hold before the page loads. For scanning a page behind a
   * sign-in that the operator owns: the app's own screens (the self-scan),
   * and a site behind one password (design §17.4).
   */
  cookies?: { name: string; value: string; url: string; httpOnly?: boolean; secure?: boolean }[];
  /** the page's own way out (relay.ts), in place of the browser's */
  proxy?: string;
}

/** The page's requests, as stabilization and the result need to see them. */
export interface Network {
  /** requests in flight right now (long-lived kinds left out) */
  pending(): number;
  /** resolves when nothing is in flight, or at `deadline` (performance.now()) */
  drained(deadline: number): Promise<void>;
  /** replay only: requests the recording had no answer for */
  unmatched: string[];
  /** replay only: requests answered from the closest recorded body */
  approximate: number;
  /** requests refused because the page is confined to named hosts */
  refused: string[];
  /** hosts of the frames a visitor sees whose document did not come, or came as an error that may pass */
  framesUnread(): Promise<string[]>;
}

export interface Rendered {
  network: Network;
  context: BrowserContext;
  page: Page;
  response: Response | null;
  facts: PageFacts;
  loadMs: number;
}

function classifyError(error: unknown): NonNullable<PageFacts["error"]> {
  const message = error instanceof Error ? error.message.split("\n")[0]! : String(error);
  if (/Timeout .* exceeded/i.test(message)) return { kind: "timeout", message: "page load timed out" };
  if (/download is starting/i.test(message)) return { kind: "download", message };
  if (/crash/i.test(message)) return { kind: "crash", message };
  return { kind: "network", message: message.replace(/^page\.goto: /, "") };
}

/**
 * Open `url` in a fresh context and wait for `load`. Never throws for a page
 * problem: what went wrong is in `facts.error` for status detection.
 */
export async function render(browser: Browser, url: string, options: RenderOptions = {}): Promise<Rendered> {
  const limits = options.limits ?? LIMITS;
  const context = await browser.newContext({
    viewport: VIEWPORT,
    colorScheme: "light",
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: TIME_ZONE,
    userAgent: USER_AGENT,
    serviceWorkers: "block",
    acceptDownloads: false,
    permissions: [],
    // `<-loopback>`: loopback addresses go there too, and are refused.
    ...(options.proxy ? { proxy: { server: options.proxy, bypass: "<-loopback>" } } : {}),
    ...(options.recordHar ? { recordHar: { path: options.recordHar, mode: "full" as const, content: "embed" as const } } : {}),
  });
  if (options.cookies?.length) await context.addCookies(options.cookies);
  // WebRTC off: a page must not open peer connections around the proxy.
  await context.addInitScript(() => {
    for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel"]) {
      try {
        Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false });
      } catch {
        // already locked down
      }
    }
  });
  const inflight = new Set<Request>();
  const network: Network = {
    pending: () => inflight.size,
    drained: async (deadline) => {
      while (inflight.size > 0 && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
    },
    unmatched: [],
    approximate: 0,
    refused: [],
    framesUnread: async () => [],
  };
  let unanswered = new Set<string>();
  if (options.har) {
    await context.routeFromHAR(options.har, { notFound: "abort" });
    unanswered = await replayBodies(context, options.har, network);
  }

  if (options.refusePaths?.length) {
    const own = new URL(url).host;
    const paths = options.refusePaths;
    await context.route((asked) => asked.host === own && paths.some((path) => asked.pathname.startsWith(path)), (route) => route.abort("blockedbyclient"));
  }

  if (options.confine) {
    const { hosts, rewrite = {} } = options.confine;
    await context.route("**/*", async (route) => {
      let url = route.request().url();
      if (!/^https?:/i.test(url)) return route.fallback();
      for (const [from, to] of Object.entries(rewrite)) {
        if (url.startsWith(from)) {
          url = to + url.slice(from.length);
          break;
        }
      }
      if (!hosts.includes(new URL(url).host)) {
        // A link the page merely points to is never requested; this is
        // something the page needed (a script, a font, an image).
        if (!route.request().isNavigationRequest()) network.refused.push(url);
        return route.abort("blockedbyclient");
      }
      if (url === route.request().url()) return route.fallback();
      // A rewritten address is answered with the local copy's bytes (the
      // browser cannot be sent from https to http by changing the URL).
      try {
        const local = await fetch(url);
        return await route.fulfill({ status: local.status, contentType: local.headers.get("content-type") ?? "application/octet-stream", body: Buffer.from(await local.arrayBuffer()) });
      } catch {
        return route.abort("failed");
      }
    });
  }

  const page = await context.newPage();
  page.on("request", (request) => {
    if (!LONG_LIVED.has(request.resourceType())) inflight.add(request);
  });
  page.on("requestfinished", (request) => void inflight.delete(request));
  page.on("requestfailed", (request) => {
    inflight.delete(request);
    // Listed by address alone: a query string is where a statistics call
    // puts its random visitor number, different on every load.
    if (options.har && !/^(data|blob|about):/.test(request.url()) && !unanswered.has(request.url())) network.unmatched.push(`${request.method()} ${request.url().split(/[?#]/)[0]}`);
  });
  // A frame whose document did not come holds nothing of what is usually in it, and
  // that is no sign that anything in it was fixed (design §5.2). Content that is gone (404), or
  // that the browser will not show in a frame, is missing for every visitor, and is not among these.
  const frames = new Map<Frame, string | null>();
  const hostOf = (address: string) => URL.parse(address)?.host || null;
  page.on("response", (response) => {
    const request = response.request();
    if (!request.isNavigationRequest() || request.serviceWorker()) return;
    const frame = request.frame();
    if (frame === page.mainFrame() || (response.status() >= 300 && response.status() < 400)) return;
    frames.set(frame, PASSING.has(response.status()) || response.status() >= 500 ? hostOf(response.url()) : null);
  });
  page.on("requestfailed", (request) => {
    if (!request.isNavigationRequest() || request.serviceWorker()) return;
    const frame = request.frame();
    const why = request.failure()?.errorText ?? "";
    // Aborted: the page took the frame away, or sent it elsewhere, itself.
    if (frame === page.mainFrame() || /ERR_ABORTED|ERR_BLOCKED_BY/.test(why)) return;
    frames.set(frame, hostOf(request.url()));
  });
  network.framesUnread = async () => {
    const out = new Set<string>();
    for (const [frame, host] of frames) {
      if (host === null || frame.isDetached()) continue;
      const box = await frame
        .frameElement()
        .then((element) => element.boundingBox())
        .catch(() => null);
      if (box && box.width > 1 && box.height > 1) out.add(host);
    }
    return [...out].sort();
  };
  // The page's timers are under our control either way, so stabilization can
  // fire the ones that are due soon. On replay the date is fixed as well; live,
  // time passes as usual.
  if (options.fixedTime) await page.clock.setFixedTime(options.fixedTime);
  else await page.clock.install();
  // Pop-ups the page opens are closed at once. (Not every new page in the
  // context: axe opens a blank one of its own to assemble its results.)
  page.on("popup", (popup) => void popup.close().catch(() => {}));
  page.on("dialog", (dialog) => void dialog.dismiss().catch(() => {}));

  const now = await watch(page);

  let transferBytes = 0;
  page.on("requestfinished", (request) => {
    void request
      .sizes()
      .then((sizes) => {
        transferBytes += Math.max(0, sizes.responseBodySize) + Math.max(0, sizes.responseHeadersSize);
      })
      .catch(() => {});
  });

  const facts: PageFacts = { requestedUrl: url };
  const started = performance.now();
  let response: Response | null = null;
  try {
    response = await page.goto(url, { waitUntil: "load", timeout: limits.loadMs });
    if (!response) facts.error = { kind: "network", message: "no response" };
  } catch (error) {
    facts.error = classifyError(error);
  }
  const loadMs = Math.round(performance.now() - started);

  if (response) {
    facts.httpStatus = response.status();
    // Both from one announcement, so that the address is this document's and no other's.
    facts.finalUrl = now.url ?? page.url();
    now.opened = now.document;
    facts.headers = response.headers();
    facts.contentType = facts.headers["content-type"] ?? null;
  }
  facts.transferBytes = transferBytes;
  return { context, page, response, facts, loadMs, network };
}

interface HarEntry {
  request: { method: string; url: string; postData?: { text?: string } };
  response: { status: number; headers: { name: string; value: string }[]; content: { text?: string; encoding?: string } };
}

/** The parts of a request body that change from one load to the next. */
function steady(body: string): string {
  return body.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g, "<time>").replace(/\d{10,}/g, "<number>");
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Playwright replays a request with a body only when the body is identical to
 * the recorded one. A single-page app's API calls rarely are: the home page of
 * one real site sends the current time in every GraphQL query, so on replay
 * the call was refused and the page rendered its error state instead of its
 * content. A request whose body has no exact match is answered here from the
 * recorded request to the same URL whose body is closest (the same once
 * timestamps are set aside, else the longest shared start). Requests with no
 * recorded URL at all are still refused.
 *
 * A recording also holds requests that never got an answer (a script the
 * other server refused, a connection that dropped). Playwright leaves such a
 * request open for good on replay, so the page never finishes loading; here
 * it fails at once, as it did when the page was recorded. Their addresses
 * are returned: they are not something the recording lacks.
 */
async function replayBodies(context: BrowserContext, har: string, network: Network): Promise<Set<string>> {
  const entries = (JSON.parse(readFileSync(har, "utf8")) as { log: { entries: HarEntry[] } }).log.entries;
  const answered = new Set(entries.filter((e) => e.response.status > 0).map((e) => e.request.url));
  const unanswered = new Set(entries.filter((e) => e.response.status <= 0 && !answered.has(e.request.url)).map((e) => e.request.url));
  if (unanswered.size > 0) await context.route((url) => unanswered.has(url.href), (route) => route.abort("failed"));
  const bodied = new Map<string, HarEntry[]>();
  for (const entry of entries) {
    if (typeof entry.request.postData?.text !== "string") continue;
    const key = `${entry.request.method} ${entry.request.url}`;
    bodied.set(key, [...(bodied.get(key) ?? []), entry]);
  }
  if (bodied.size === 0) return unanswered;
  await context.route("**/*", async (route) => {
    const request = route.request();
    const body = request.postData();
    const candidates = body === null ? undefined : bodied.get(`${request.method()} ${request.url()}`);
    if (body === null || !candidates || candidates.some((e) => e.request.postData!.text === body)) return route.fallback();
    const wanted = steady(body);
    let best = candidates[0]!;
    let bestScore = -1;
    for (const candidate of candidates) {
      const theirs = steady(candidate.request.postData!.text!);
      const score = theirs === wanted ? Number.MAX_SAFE_INTEGER : commonPrefix(theirs, wanted);
      if (score > bestScore) [best, bestScore] = [candidate, score];
    }
    network.approximate++;
    const { status, headers, content } = best.response;
    await route.fulfill({
      status,
      headers: Object.fromEntries(headers.filter((h) => !/^(content-encoding|content-length|transfer-encoding)$/i.test(h.name)).map((h) => [h.name, h.value])),
      body: Buffer.from(content.text ?? "", content.encoding === "base64" ? "base64" : "utf8"),
    });
  });
  return unanswered;
}

/**
 * Install the page agent. The source is sent as an expression over the
 * protocol, not through eval() in the page, so a Content Security Policy
 * without 'unsafe-eval' does not stop it.
 */
export async function installAgent(page: Page): Promise<void> {
  const now = shown.get(page);
  const session = now?.session ?? (await page.context().newCDPSession(page));
  const api = await begin(session, `({ __proto__: null, api: (${AGENT_SOURCE}\n), handOver: ${HAND_OVER} })`);
  // What the browser announced before it answered has arrived by now. The agent stays with the document it was
  // made in, so one look is enough: it must be the page that was opened, and not one the browser went on to.
  if (now && (now.errorPage || now.document !== now.opened)) throw new Error("the page went on to another address while it was being opened");
  agents.set(page, { session, api });
}

/** Characters in one answer of the agent, many times the most seen on a real page. */
const ANSWER_MAX = 80_000_000;

/** Ask the agent. The answer is the page's word: check it (answers.ts) before using it. */
export async function agent<T>(page: Page, method: string, ...args: unknown[]): Promise<T> {
  const at = agents.get(page);
  if (!at) throw new Error("the page agent is not installed");
  return (await handedOver(at.session, await start(at.session, at.api, method, args, ANSWER_MAX), ANSWER_MAX)) as T;
}

/** The same, about elements the browser has named (closed.ts). */
export async function agentOn<T>(page: Page, method: string, backendNodeIds: number[], arg: unknown): Promise<T> {
  const at = agents.get(page);
  if (!at) throw new Error("the page agent is not installed");
  return (await handedOver(at.session, await startOn(at.session, at.api, method, backendNodeIds, arg, ANSWER_MAX), ANSWER_MAX)) as T;
}
