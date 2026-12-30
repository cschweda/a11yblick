import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { LookupFunction } from "node:net";
import type * as Library from "@a11yblick/db";
import { Refused, vet } from "../../../../packages/net-policy/src/index.ts";
import type { Policy } from "../../../../packages/net-policy/src/index.ts";
import config from "../../../../a11yblick.config.ts";

// Signing in to a site that stands behind one password (design §17.4), the
// way its visitors do: Netlify's password page is a form with one field, and
// gives a cookie. The password goes to the address it was entered for, over
// HTTPS, and is followed nowhere else. The scanner is given the cookie, and
// never the password.

type Lib = typeof Library;
type Cookie = Library.PassCookie;
export type SignedIn = { is: "in"; cookies: Cookie[] } | { is: "open" } | { is: "refused" } | { is: "later"; why: string };

const { sitePassword: limits } = config;

export interface SignInOptions {
  /** for tests: a site on this machine */
  policy?: Policy;
}

interface Answer { status: number; cookies: Cookie[] }

/** One request to the site's own address, at the address that was checked. Nothing of the answer is read but its status and cookies. */
async function ask(origin: URL, options: SignInOptions, send: { cookies?: Cookie[]; form?: string }): Promise<Answer> {
  const port = Number(origin.port || (origin.protocol === "https:" ? 443 : 80));
  const { address, family } = await vet(origin.hostname, port, options.policy ?? {});
  const lookup: LookupFunction = (_name, asked, callback) => (typeof asked === "object" && asked.all ? callback(null, [{ address, family }]) : callback(null, address, family));
  return new Promise((resolve, reject) => {
    const request = (origin.protocol === "https:" ? httpsRequest : httpRequest)(
      new URL("/", origin),
      {
        method: send.form === undefined ? "GET" : "POST",
        agent: false,
        lookup,
        signal: AbortSignal.timeout(limits.timeoutMs),
        headers: {
          "user-agent": `a11yblick/${config.instance.version} (+${config.scanning.userAgentUrl})`,
          accept: "text/html",
          ...(send.cookies ? { cookie: send.cookies.map((c) => `${c.name}=${c.value}`).join("; ") } : {}),
          ...(send.form === undefined ? {} : { origin: origin.origin, "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(send.form) }),
        },
      },
      (response) => {
        const cookies = visitorCookies(response.headers["set-cookie"] ?? []);
        response.destroy();
        resolve({ status: response.statusCode ?? 0, cookies });
      },
    );
    request.on("error", reject);
    request.end(send.form);
  });
}

/** The cookies an answer sets, name and value alone; one that is being deleted, or is not well formed, is left out. */
export function visitorCookies(lines: string[]): Cookie[] {
  const kept = new Map<string, string>();
  for (const line of lines) {
    const [pair = "", ...rest] = line.split(";");
    const at = pair.indexOf("=");
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    const ended = rest.some((part) => /^\s*max-age\s*=\s*(?:0|-\d+)\s*$/i.test(part) || (/^\s*expires\s*=/i.test(part) && Date.parse(part.slice(part.indexOf("=") + 1)) < Date.now()));
    if (at < 1 || !value || ended || !/^[\w!#$%&'*+.^`|~-]{1,200}$/.test(name) || !/^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e"]{1,4096}$/.test(value)) continue;
    if (kept.size < limits.cookiesMost || kept.has(name)) kept.set(name, value);
  }
  return [...kept].map(([name, value]) => ({ name, value }));
}

const words = (error: unknown) => (error instanceof Refused ? `The site cannot be reached: ${error.message}.` : "The site did not answer.");

/** Sign in. `open`: the site asks for no password at the moment. */
export async function signIn({ password, origin }: Library.auth.SitePassword, options: SignInOptions = {}): Promise<SignedIn> {
  const site = new URL(origin);
  if (site.protocol !== "https:" && !options.policy) return { is: "later", why: "The site’s address does not start with https, so its password is not sent." };
  try {
    const before = await ask(site, options, {});
    if (before.status >= 200 && before.status < 400) return { is: "open" };
    if (before.status !== 401) return { is: "later", why: `The site answered with an error (${before.status}).` };
    const got = await ask(site, options, { form: new URLSearchParams({ "form-name": "form 1", password }).toString() });
    if (got.status === 401) return { is: "refused" };
    if (got.status >= 400) return { is: "later", why: `The site answered the password with an error (${got.status}).` };
    if (!got.cookies.length) return { is: "later", why: "The site did not answer as one with Netlify’s site password does." };
    const after = await ask(site, options, { cookies: got.cookies });
    if (after.status === 401) return { is: "later", why: "The site took the password and then asked for it again." };
    return { is: "in", cookies: got.cookies };
  } catch (error) {
    return { is: "later", why: words(error) };
  }
}

export const REFUSED = "The site did not accept the password. It may have been changed on Netlify. Enter the new one in this site’s settings.";

/** Answer the scanner whenever it waits for a site, for as long as the app runs. Returns what ends it. */
export function keepPasses(options: { db: () => Library.Db; accounts: Library.Db; lib: Lib; say: (event: Record<string, unknown>) => void; enter?: typeof signIn; lookMs?: number; againMs?: number }): () => void {
  const { db, accounts, lib, say, enter = signIn, lookMs = limits.lookMs, againMs = limits.againMs } = options;
  const at = new Map<number, number>();
  const busy = new Set<number>();
  let ended = false;
  const answer = async (siteId: number) => {
    const kept = lib.auth.sitePassword(accounts, siteId);
    const site = lib.getSite(db(), siteId);
    // The scan database can be written by the scanner: the address the password was entered for decides, not the one there.
    if (!kept || !site || new URL(site.base_url).origin !== kept.origin) return lib.givePass(db(), siteId, { problem: "No password is saved for this site’s address. Enter it in the site’s settings." });
    let got: SignedIn = { is: "later", why: "" };
    for (let tries = 0; tries < limits.tries && !ended; tries++) {
      if (tries) await new Promise((resolve) => setTimeout(resolve, againMs));
      at.set(siteId, Date.now());
      got = await enter(kept);
      if (got.is !== "later") break;
    }
    if (ended) return;
    say({ event: "site-sign-in", siteId, is: got.is });
    lib.givePass(db(), siteId, got.is === "in" ? { cookies: got.cookies } : got.is === "open" ? { cookies: [] } : { problem: got.is === "refused" ? REFUSED : got.why });
  };
  const timer = setInterval(() => {
    try {
      for (const siteId of lib.passesWanted(db())) {
        // Not more often than this, whoever asks: the scanner opens strangers' pages, and must not be a way to flood a site.
        if (busy.has(siteId) || Date.now() - (at.get(siteId) ?? 0) < againMs) continue;
        busy.add(siteId);
        answer(siteId).catch((error: unknown) => say({ event: "site-sign-in-failed", siteId, reason: error instanceof Error ? error.message : String(error) })).finally(() => busy.delete(siteId));
      }
    } catch {
      // The database is busy, or not ours: looked at again.
    }
  }, lookMs);
  timer.unref();
  return () => {
    ended = true;
    clearInterval(timer);
  };
}
