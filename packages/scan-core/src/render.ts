import { readFileSync } from "node:fs";
import type { Browser, BrowserContext, Page, Response } from "playwright";
import { LIMITS } from "./status.ts";
import type { Limits, PageFacts } from "./status.ts";

// Rendering (design §5.1): a fresh context per page with fixed emulation, so
// two scans of the same page are comparable.

export const SCAN_CORE_VERSION = "0.0.0";
export const USER_AGENT = `a11yblick/${SCAN_CORE_VERSION} (+https://a11yblick.com/scanner)`;
export const VIEWPORT = { width: 1280, height: 1024 };
export const TIME_ZONE = "America/Chicago";
export const QUIET_MS = 500;
export const STABILIZE_CAP_MS = 5_000;

export const AGENT_SOURCE = readFileSync(new URL("./page-agent.js", import.meta.url), "utf8");
const AGENT_KEY = "__a11yblick_agent__";

export interface RenderOptions {
  /** replay this HAR instead of the network; anything not in it is aborted */
  har?: string;
  /** record the page load to this HAR file */
  recordHar?: string;
  /** freeze Date to this instant (used with `har` so replays are identical) */
  fixedTime?: Date;
  limits?: Limits;
}

export interface Rendered {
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
    ...(options.recordHar ? { recordHar: { path: options.recordHar, mode: "full" as const, content: "embed" as const } } : {}),
  });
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
  if (options.har) await context.routeFromHAR(options.har, { notFound: "abort" });

  const page = await context.newPage();
  if (options.fixedTime) await page.clock.setFixedTime(options.fixedTime);
  // Pop-ups the page opens are closed at once. (Not every new page in the
  // context: axe opens a blank one of its own to assemble its results.)
  page.on("popup", (popup) => void popup.close().catch(() => {}));
  page.on("dialog", (dialog) => void dialog.dismiss().catch(() => {}));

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
    facts.finalUrl = page.url();
    facts.headers = response.headers();
    facts.contentType = facts.headers["content-type"] ?? null;
  }
  facts.transferBytes = transferBytes;
  return { context, page, response, facts, loadMs };
}

/**
 * Install the page agent (idempotent). The source is sent as an expression
 * over the protocol, not through eval() in the page, so a Content Security
 * Policy without 'unsafe-eval' does not stop it.
 */
export async function installAgent(page: Page): Promise<void> {
  await page.evaluate(
    `(() => { if (!window[${JSON.stringify(AGENT_KEY)}]) Object.defineProperty(window, ${JSON.stringify(AGENT_KEY)}, ` +
      `{ value: ${AGENT_SOURCE}, enumerable: false, configurable: true }); })()`,
  );
}

export async function agent<T>(page: Page, method: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(
    ({ key, method, args }) => {
      const api = (window as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[key]!;
      return api[method]!(...args) as T;
    },
    { key: AGENT_KEY, method, args },
  );
}
