import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";
import type * as Library from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// Rebuild a site on Netlify, then scan it (design §17.3). The web app asks
// and never the worker, because of the hook. Whether the build has ended is
// read from the project's public status badge, which needs no key.

type Lib = typeof Library;
type AuthLib = Lib["auth"];
export type Badge = "building" | "success" | "failed" | "canceled" | null;
const { rebuild: limits } = config;

/** What the badge says of the newest build; null when it says nothing that is known. */
export async function askBadge(project: string, get: typeof fetch = fetch): Promise<Badge> {
  try {
    const response = await get(`https://api.netlify.com/api/v1/badges/${project}/deploy-status`, { redirect: "error", signal: AbortSignal.timeout(limits.timeoutMs) });
    void response.body?.cancel().catch(() => undefined);
    if (!response.ok) return null;
    // The picture is told apart by its file name.
    const word = /filename="?badge-([a-z]+)\.svg/i.exec(response.headers.get("content-disposition") ?? "")?.[1]?.toLowerCase();
    if (word === "cancelled") return "canceled";
    return word === "building" || word === "success" || word === "failed" || word === "canceled" ? word : null;
  } catch {
    return null;
  }
}

const inside = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]] as const) inside.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10]] as const) inside.addSubnet(net, bits, "ipv6");

/**
 * The Netlify project behind a site's address, or null. Netlify tells it
 * without a key for some projects and not for others. Not asked for:
 * - a site at a part of an address (example.org/part/): the answer would be
 *   the project of the whole address, which can be another site's;
 * - a site on an internal network, whose name is nobody else's business.
 */
export async function findProject(baseUrl: string, get: typeof fetch = fetch, resolve: (host: string) => Promise<{ address: string; family: number }[]> = (host) => lookup(host, { all: true })): Promise<string | null> {
  try {
    const { hostname, pathname, protocol, port } = new URL(baseUrl);
    if (pathname !== "/" || protocol !== "https:" || port) return null;
    const found = await resolve(hostname);
    if (!found.length || found.some((a) => inside.check(a.address, a.family === 6 ? "ipv6" : "ipv4"))) return null;
    const response = await get(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(hostname)}`, { redirect: "error", signal: AbortSignal.timeout(limits.timeoutMs) });
    if (!response.ok) return null;
    const { id, custom_domain, ssl_url } = (await response.json()) as Record<string, unknown>;
    const known = [custom_domain, URL.canParse(String(ssl_url)) ? new URL(String(ssl_url)).hostname : null];
    return known.includes(hostname) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(String(id)) ? String(id) : null;
  } catch {
    return null;
  }
}

export const forgetBadges = (): void => (lately.clear(), dates.clear());
const lately = new Map<string, { at: number; badge: Promise<Badge> }>();
/** The badge for a screen: read once for all who are looking, however many they are. */
export function badgeNow(project: string, get: typeof fetch = fetch, now: number = Date.now()): Promise<Badge> {
  const kept = lately.get(project);
  // A little under the time between two looks, so that each look sees a new one.
  if (kept && now - kept.at < limits.everyMs * 0.8) return kept.badge;
  const badge = askBadge(project, get);
  lately.set(project, { at: now, badge });
  return badge;
}

/** When the version that is live was published. `told` is false where Netlify gives that only to the account's owner; null: no usable answer just now. */
export type Published = { at: string; told: true } | { at: null; told: false } | null;
const dates = new Map<string, { at: number; badge: Badge; published: Promise<Published> }>();
/** Read once for all who look, and again after a while or when the newest build has another state. */
export function publishedNow(project: string, badge: Badge, get: typeof fetch = fetch, now: number = Date.now()): Promise<Published> {
  const kept = dates.get(project);
  if (kept && kept.badge === badge && now - kept.at < limits.publishedMs) return kept.published;
  const published = askPublished(project, get);
  dates.set(project, { at: now, badge, published });
  return published;
}

async function askPublished(project: string, get: typeof fetch): Promise<Published> {
  try {
    const response = await get(`https://api.netlify.com/api/v1/sites/${project}`, { redirect: "error", signal: AbortSignal.timeout(limits.timeoutMs) });
    if (response.status === 401 || response.status === 403) {
      void response.body?.cancel().catch(() => undefined);
      return { at: null, told: false };
    }
    if (!response.ok) return null;
    const at = ((await response.json()) as { published_deploy?: { published_at?: unknown } } | null)?.published_deploy?.published_at;
    // Only the date is kept of the answer.
    return typeof at === "string" && /^\d{4}-\d\d-\d\dT/.test(at) && !Number.isNaN(Date.parse(at)) ? { at: new Date(at).toISOString(), told: true } : null;
  } catch {
    return null;
  }
}

/**
 * Start the build. Returns why Netlify refused, or null. Only a clear refusal
 * counts as one: after an error of Netlify's own, or no answer, the build may
 * have been started all the same, and the badge tells.
 */
export async function startBuild(hook: string, get: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await get(`${hook}?trigger_title=Asked+for+in+a11yblick`, { method: "POST", body: "{}", headers: { "content-type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(limits.timeoutMs) });
    void response.body?.cancel().catch(() => undefined);
    if (response.status < 400 || response.status >= 500 || response.status === 408) return null;
    return response.status === 404 ? "Netlify does not know the webhook in this site’s settings. It may have been deleted there." : `Netlify refused the request (${response.status}).`;
  } catch {
    // The error is not passed on: it can name the address, which is a secret.
    return null;
  }
}

const REFUSED = "A rebuild of this site is already under way.";

interface RebuildWork { accounts: Library.Db; db: Library.Db; lib: Lib; auth: AuthLib; fetch?: typeof fetch; now?: () => number }

/**
 * Ask for a rebuild. It is kept before anything is started, so nothing loses
 * it, and starts at once when there is room or else by itself later. A second
 * request while one waits is the same rebuild; the wider scan wins. Throws,
 * in words for the reader, when it cannot be. Says whether it waits.
 */
export async function askRebuild(on: RebuildWork & { siteId: number; by: { email: string; name: string; role: Library.Rebuild["byRole"] }; scan?: "full" | "incremental" }): Promise<"waiting" | "building"> {
  const { accounts, auth, siteId } = on;
  const joined = () => {
    const last = auth.rebuildOf(accounts, siteId);
    if (last?.state === "building") throw new Error(REFUSED);
    if (last?.state !== "waiting") return false;
    if (on.scan === "full" && last.scan !== "full") auth.keepRebuild(accounts, siteId, { ...last, scan: "full" });
    return true;
  };
  const kept = auth.rebuildHook(accounts, siteId);
  if (!kept) throw new Error("This site has no webhook in its settings.");
  if (joined()) return "waiting";
  if (!(await badgeNow(kept.project, on.fetch))) throw new Error("Netlify’s status for this project could not be read, so nothing was started. Check the project ID in this site’s settings.");
  if (joined()) return "waiting";
  if (auth.rebuildsWaiting(accounts).filter((r) => r.rebuild.by === on.by.email).length >= limits.waitingPerPerson) throw new Error(`You already have ${limits.waitingPerPerson} rebuilds waiting, which is the most one person may have. Come back when some of them have run, or cancel one.`);
  if (!auth.rebuildHook(accounts, siteId)) throw new Error("This site has no webhook in its settings.");
  const askedAt = new Date((on.now ?? Date.now)()).toISOString();
  auth.keepRebuild(accounts, siteId, { state: "waiting", by: on.by.email, byName: on.by.name, byRole: on.by.role, askedAt, scan: on.scan ?? "incremental", seen: false, endedAt: null, why: null, site: null });
  // Told at once whether it has started, where that is soon known.
  const pass = startRebuilds(on);
  pass.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([pass, new Promise((resolve) => (timer = setTimeout(resolve, limits.tellWithinMs)))]).finally(() => clearTimeout(timer));
  const now = auth.rebuildOf(accounts, siteId);
  if (now?.askedAt === askedAt && now.state === "failed") throw new Error(now.why ?? "The rebuild could not be started.");
  return now?.state === "building" ? "building" : "waiting";
}

// Rebuilds whose request to Netlify is on its way from this process.
const onTheWay = new Set<string>();
const passes = new WeakMap<Library.Db, { run: Promise<void>; again: boolean }>();

/**
 * Start the rebuilds that wait, oldest first, while fewer than
 * `rebuild.atOnce` run. However many ask, one pass is made at a time, and one
 * more after it for those who came meanwhile. A rebuild is passed over, and
 * stays in line, while its own site is being scanned (pages that change half
 * way through a scan would give a score of no one version), while Netlify
 * builds it already, and while Netlify does not say.
 */
export function startRebuilds(on: RebuildWork): Promise<void> {
  const now = passes.get(on.accounts);
  if (now) {
    now.again = true;
    return now.run;
  }
  const pass = { run: Promise.resolve(), again: false };
  passes.set(on.accounts, pass);
  pass.run = (async () => {
    try {
      do {
        pass.again = false;
        await onePass(on);
      } while (pass.again);
    } finally {
      passes.delete(on.accounts);
    }
  })();
  return pass.run;
}

async function onePass(on: RebuildWork): Promise<void> {
  const { accounts, db, lib, auth } = on;
  const now = on.now ?? Date.now;
  const line = auth.rebuildsWaiting(accounts);
  for (let i = 0; i < line.length; i += limits.readsAtOnce) {
    if (auth.rebuildPlaces(accounts) >= limits.atOnce) return;
    const some = await Promise.all(
      line.slice(i, i + limits.readsAtOnce).map(async (one) => {
        const project = lib.activeScan(db, one.siteId) ? null : auth.rebuildHook(accounts, one.siteId)?.project;
        return { ...one, badge: project ? await askBadge(project, on.fetch) : null };
      }),
    );
    for (const { siteId, rebuild, badge } of some) {
      if (badge === null || badge === "building") continue;
      const change = (to: Partial<Library.Rebuild>) => {
        const still = auth.rebuildOf(accounts, siteId);
        // Cancelled, or its webhook or site taken away meanwhile: nothing is written back.
        if (still?.askedAt === rebuild.askedAt && (still.state === "waiting" || still.state === "building")) auth.keepRebuild(accounts, siteId, { ...still, ...to });
      };
      const fail = (why: string) => change({ state: "failed", endedAt: new Date(now()).toISOString(), why, site: "unchanged" });
      if (auth.rebuildPlaces(accounts) >= limits.atOnce) return;
      if (auth.noLongerAdmin(accounts, rebuild.by, new Date(now()))) {
        fail("The person who asked for it may no longer rebuild sites.");
        continue;
      }
      // From the count to the claim there is no pause: however many ask at once, no more than the limit get a place.
      if (!lib.holdSite(db, siteId, new Date(now() + limits.longestMs))) continue;
      const claimed = auth.beginRebuild(accounts, siteId, rebuild.askedAt, limits.atOnce, new Date(now()));
      if (!claimed) {
        lib.releaseSite(db, siteId);
        continue;
      }
      const key = `${siteId} ${rebuild.askedAt}`;
      onTheWay.add(key);
      const refused = await startBuild(claimed.hook, on.fetch).finally(() => onTheWay.delete(key));
      if (refused) {
        fail(refused);
        lib.releaseSite(db, siteId);
      } else change({ posted: true });
    }
  }
}

/** Follow the rebuilds under way, and ask for the scan when the new version is live. `look` is one round. */
export function followRebuilds(on: { accounts: Library.Db; db: () => Library.Db; lib: Lib; auth: AuthLib; say: (event: Record<string, unknown>) => void; fetch?: typeof fetch; now?: () => number }): { look: () => Promise<void>; end: () => void } {
  const { accounts, lib, auth, say } = on;
  const now = on.now ?? Date.now;
  // One "success" can be the build before: only several in a row count.
  const steady = new Map<string, number>();
  const often = (key: string) => {
    const times = (steady.get(key) ?? 0) + 1;
    steady.set(key, times);
    return times >= limits.steadyReads;
  };
  const one = async (siteId: number, rebuild: Library.Rebuild) => {
    const project = rebuild.project ?? auth.rebuildProject(accounts, siteId);
    const badge = project && (await askBadge(project, on.fetch));
    // Taken away, or ended, while Netlify was asked.
    const still = auth.rebuildOf(accounts, siteId);
    if (still?.state !== "building" || still.askedAt !== rebuild.askedAt) return;
    const key = `${siteId} ${still.askedAt}`;
    const end = (why: string | null, site: Library.Rebuild["site"] = null) => {
      steady.delete(key);
      auth.keepRebuild(accounts, siteId, { ...still, state: why ? "failed" : "done", endedAt: new Date(now()).toISOString(), why, site });
      lib.releaseSite(on.db(), siteId);
      say({ event: "rebuild-ended", site: siteId, ...(why ? { why } : {}) });
    };
    const age = now() - Date.parse(still.startedAt ?? still.askedAt);
    // The server's clock was ahead when it started: counted from now, or it would keep its place until that time comes.
    if (age < -60_000) auth.keepRebuild(accounts, siteId, { ...still, startedAt: new Date(now()).toISOString() });
    if (badge === "building") {
      steady.delete(key);
      if (!still.seen) auth.keepRebuild(accounts, siteId, { ...still, seen: true });
    } else if (still.seen && badge) {
      if (often(key)) {
        if (badge !== "success") return end(badge === "failed" ? "The build failed on Netlify." : "The build was canceled on Netlify.", "unchanged");
        try {
          lib.requestScan(on.db(), siteId, { type: still.scan ?? "incremental", trigger: "user", by: still.by, counted: true });
          return end(null);
        } catch (error) {
          return end(`The scan could not be requested: ${error instanceof Error ? error.message : String(error)}`, "rebuilt");
        }
      }
    } else steady.delete(key);
    if (!still.seen && badge && badge !== "building" && still.posted === false && !onTheWay.has(key) && age > limits.unconfirmedMs) {
      // The app went down between its claim and Netlify's answer, and no build is seen: it waits again, where it stood.
      const { startedAt: _, posted: __, project: ___, ...asked } = still;
      auth.keepRebuild(accounts, siteId, { ...asked, state: "waiting" });
      lib.releaseSite(on.db(), siteId);
      say({ event: "rebuild-waits-again", site: siteId });
    } else if (!still.seen && badge !== "building" && age > limits.startWithinMs) end("Netlify did not show a build starting.", "unknown");
    else if (age > limits.longestMs) end("Netlify did not show the build ending in time.", "unknown");
  };
  // A build whose site was deleted: it only keeps its place until it ends.
  const left = async (build: Library.auth.BuildLeft) => {
    const badge = await askBadge(build.project, on.fetch);
    const age = now() - Date.parse(build.startedAt);
    if (badge === "building" || badge === null) steady.delete(build.key);
    if ((badge && badge !== "building" && often(build.key)) || !(age >= -60_000 && age < limits.longestMs)) {
      steady.delete(build.key);
      auth.buildEnded(accounts, build);
    }
  };
  const followed = async () => void (await Promise.all([...auth.rebuildsUnderWay(accounts).map((r) => one(r.siteId, r.rebuild)), ...auth.buildsLeft(accounts).map(left)]));
  const start = () => startRebuilds({ accounts, db: on.db(), lib, auth, now, ...(on.fetch ? { fetch: on.fetch } : {}) });
  const look = async () => {
    await followed();
    await start();
  };
  const failed = (error: unknown) => say({ event: "rebuilds-not-looked-at", reason: error instanceof Error ? error.message : String(error) });
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const next = () => {
    if (stopped) return;
    // The line is not waited for: one that Netlify answers slowly about must not hide the end of a build.
    timer = setTimeout(() => void followed().then(() => void start().catch(failed), failed).finally(next), limits.everyMs);
    timer.unref();
  };
  next();
  return { look, end: () => ((stopped = true), clearTimeout(timer)) };
}
