import { randomBytes } from "node:crypto";
import type { H3Event } from "h3";
import config from "../../../../a11yblick.config.ts";
import { core, opened } from "../utils/core";
import { clientIp, COOKIE, fail, sameText } from "../utils/http";
import { endAfter, places, TooMany } from "../utils/turns";

// Every request passes here first (design §10.2).
//
// 1. Security headers, on everything.
// 2. The session, if the cookie names a good one.
// 3. For anything that changes something: the request must come from this
//    app's own pages (Origin), and carry the session's CSRF token.
// 4. No session: only sign-in, invitation acceptance, a link to choose a new
//    password, asking for one to be sent to the account's own address, the token-gated setup
//    and /health (one word for each part of the system) answer. Everything else is a redirect to sign in (pages)
//    or 401 (the API).
// 5. One exception an admin can turn on (design §10.5): the public pages.
//    The summary carries each chosen site's score and its history and
//    nothing else; "Can I trust this?", "Proof", "Score verification", "Technical details" and "How this was built" carry what
//    the software is and how it was tested, and nothing of this instance's
//    data. Off, none of them exists for a visitor.
// 6. A report someone chose to share (design §10.6): one site's images to
//    fix, or what other companies' content on it fails. It opens to whoever
//    holds its link, which cannot be guessed; the route itself looks the
//    link up, and answers 404 when it does not work.
// 7. Two-step sign-in is required of everyone (design §10.2). Somebody who
//    has not set it up is signed in, or they could not set it up, but has
//    only their own account page until they have.

const OPEN_PAGES = [/^\/login\/?$/, /^\/setup\/?$/, /^\/invite\/[^/]+\/?$/, /^\/reset\/[^/]+\/?$/, /^\/forgot\/?$/];
const OPEN_API = [/^\/api\/auth\/(login|setup|invitation|reset|forgot)$/];
// The public pages: the summary and each site's own page of it, the status, and those that say how it is measured.
// The Security page is not among them.
const PUBLIC_PAGE = /^\/(summary(\/[a-z0-9-]{1,40})?|trust|proof|verification|technical|built|status)\/?$/;
const PUBLIC_API = /^\/api\/public\/(figures|summary(\/[a-z0-9-]{1,40})?|trust|proof|verification|status|files\/\d+|picture\/(proof\/)?\d+)$/;
const SHARED_PAGE = /^\/shared\/[\w-]{43}\/?$/;
const SHARED_API = /^\/api\/shared\/[\w-]{43}(\/picture\/\d+)?$/;
// What somebody has who has not set up two-step sign-in yet: their own account, and the status dot in the header.
const OWN_PAGE = /^\/account\/?$/;
const OWN_API = /^\/api\/(auth\/(me|two-step|account|confirm|logout)|public\/status)$/;
const { atOnce, waiting } = config.instance.screensPerAccount;
const screens = places(atOnce, waiting);
// The page of a shared report asks for its data on the way: each has places of its own, or two pages could wait for each other.
const sharedPages = places(atOnce, waiting);
const sharedAnswers = places(atOnce, waiting);

const publicPages = places(config.instance.publicPagesPerNetwork.atOnce, config.instance.publicPagesPerNetwork.waiting);

const BUSY = "Too many people are opening this report at once. Try again in a moment.";

/** Wait for a place, and give it back when the answer has gone out, or the visitor has. Past the limit: what to answer. */
async function place(event: H3Event, enter: ReturnType<typeof places>, key: number | string, refusal: string): Promise<string | undefined> {
  const leave = await enter(key).catch((error: unknown) => {
    if (error instanceof TooMany) return null;
    throw error;
  });
  if (!leave) {
    setResponseStatus(event, 429);
    setResponseHeader(event, "Retry-After", 5);
    setResponseHeader(event, "Content-Type", "text/plain; charset=utf-8");
    return refusal;
  }
  if (event.node.res.closed || event.node.req.socket?.destroyed) leave();
  else event.node.res.once("close", leave);
}
const BODY_LIMIT: number = config.instance.requestBodyKb * 1024;
// The app's own scripts, styles and fonts: the sign-in page needs them, and they hold no data.
const ASSETS = [/^\/_nuxt\//, /^\/favicon\.svg$/, /^\/robots\.txt$/, /^\/__nuxt_error/];

/** The same for a link anyone may hold: one who never finishes reading is cut off, and keeps nobody out. */
async function shared(event: H3Event, enter: ReturnType<typeof places>, key: string, busy = BUSY): Promise<string | undefined> {
  const refused = await place(event, enter, key, busy);
  if (refused === undefined) endAfter(event.node.res, config.instance.sharedReportSeconds * 1000);
  return refused;
}

export default defineEventHandler(async (event) => {
  const path = (event.path.split("?")[0] ?? "/").replace(/\/{2,}/g, "/");
  const method = event.method.toUpperCase();
  const asset = ASSETS.some((p) => p.test(path));

  const nonce = randomBytes(16).toString("base64");
  event.context.cspNonce = nonce;
  setResponseHeaders(event, {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  });
  if (getRequestHeader(event, "x-forwarded-proto") === "https") setResponseHeader(event, "Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // The development server injects scripts of its own; the policy is for the built app.
  if (!import.meta.dev) {
    setResponseHeader(
      event,
      "Content-Security-Policy",
      [`default-src 'self'`, `script-src 'self' 'nonce-${nonce}'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, `font-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `object-src 'none'`].join("; "),
    );
  }
  if (asset) return;
  // Nothing private is kept by a browser or a proxy.
  setResponseHeader(event, "Cache-Control", "no-store");
  if (path === "/health") return;

  // No request this app takes is large. Refused here, before anything reads
  // it, so the limit does not depend on the proxy in front.
  const declared = Number(getRequestHeader(event, "content-length") ?? 0);
  if (declared > BODY_LIMIT) return fail(413, "That request is too large.");
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !getRequestHeader(event, "content-length") && getRequestHeader(event, "transfer-encoding")) return fail(411, "Send the length of the request.");

  // Only the accounts are read here, whatever has become of the scan database.
  const { accounts, auth } = await opened();
  let session = auth.sessionFor(accounts, getCookie(event, COOKIE));
  event.context.session = session;
  const api = path.startsWith("/api/");

  if (api && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    const origin = getRequestHeader(event, "origin");
    // Host, as the proxy passes it on. X-Forwarded-Host is not read: a client can send its own.
    const host = getRequestHeader(event, "host") || "";
    let originHost = "";
    try {
      originHost = origin ? new URL(origin).host : "";
    } catch {
      originHost = "";
    }
    if (!originHost || originHost !== host) return fail(403, "This request did not come from the app.");
    if (session) {
      if (!sameText(getRequestHeader(event, "x-csrf-token") ?? "", session.csrf)) return fail(403, "Your session has moved on. Reload the page and try again.");
      // The whole request is here before anything is decided, and the session is looked at again then. One sent
      // slowly would otherwise keep the rights its sender had when it began, past the end of the session or the role.
      await readRawBody(event);
      event.context.session = session = auth.sessionFor(accounts, getCookie(event, COOKIE));
      if (!session) return fail(401, "Sign in again.");
    } else if (getRequestHeader(event, "x-a11yblick") !== "1") {
      // A header a plain cross-site form cannot send.
      return fail(403, "This request did not come from the app.");
    }
  }

  // Judged by the role of this moment, and after a change's whole body has arrived.
  const held = !!session && auth.mustSetUpTwoStep(session.user);
  event.context.held = held;
  if (held && !SHARED_PAGE.test(path) && !SHARED_API.test(path)) {
    if (api && !OWN_API.test(path)) return fail(403, "Set up two-step sign-in first, under Your account (your email address, at the top of the page).");
    if (!api && !OWN_PAGE.test(path)) return sendRedirect(event, "/account", 302);
  }

  if (session) {
    if (OPEN_PAGES.slice(0, 2).some((p) => p.test(path))) return sendRedirect(event, "/", 302);
    // What stands in the address of each site's screens. Without the scan database there are none, and a screen that needs no site still opens.
    if (!api && !held) event.context.siteNames = await core().then(({ db, lib }) => lib.siteNames(db, auth.visibleSites(accounts, session.user))).catch(() => ({}));
    // Putting a screen together holds the server while it is done. A few tabs
    // opened at once wait for each other; a flood of them is turned away.
    if (!api) return place(event, screens, session.user.id, "Too many screens are being opened at once from your account. Try again in a moment.");
    return;
  }
  // Asked on each request, so turning the summary off closes it at once.
  const summaryOn = () => auth.setupState(accounts) !== "pending" && auth.publicSettings(accounts).enabled;
  if (api) {
    if (OPEN_API.some((p) => p.test(path))) return;
    if (PUBLIC_API.test(path) && method === "GET" && summaryOn()) return;
    if (SHARED_API.test(path) && method === "GET" && auth.setupState(accounts) !== "pending") return path.includes("/picture/") ? undefined : shared(event, sharedAnswers, path);
    return fail(401, "Sign in to continue.");
  }
  if (PUBLIC_PAGE.test(path) && ["GET", "HEAD"].includes(method) && summaryOn()) return shared(event, publicPages, auth.networkOf(clientIp(event)), "Too many pages are being opened at once from your network. Try again in a moment.");
  if (SHARED_PAGE.test(path) && auth.setupState(accounts) !== "pending") return shared(event, sharedPages, path.replace(/\/$/, ""));
  // The front door: with the summary on, a visitor sees it, with a link to sign in.
  if (path === "/" && summaryOn()) return sendRedirect(event, "/summary", 302);
  if (OPEN_PAGES.some((p) => p.test(path))) {
    // Until the first admin exists there is nothing to sign in to.
    if (auth.setupState(accounts) === "pending" && !/^\/setup\/?$/.test(path)) return sendRedirect(event, "/setup", 302);
    return;
  }
  if (auth.setupState(accounts) === "pending") return sendRedirect(event, "/setup", 302);
  const next = path.startsWith("/") && !path.startsWith("//") && path !== "/" ? `?next=${encodeURIComponent(event.path)}` : "";
  return sendRedirect(event, `/login${next}`, 302);
});
