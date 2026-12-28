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

/** Start the build. Returns why it could not be, or null. */
export async function startBuild(hook: string, get: typeof fetch = fetch): Promise<{ why: string; site: "unchanged" | "unknown" } | null> {
  try {
    const response = await get(`${hook}?trigger_title=Asked+for+in+a11yblick`, { method: "POST", body: "{}", headers: { "content-type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(limits.timeoutMs) });
    void response.body?.cancel().catch(() => undefined);
    if (response.ok) return null;
    return { site: "unchanged", why: response.status === 404 ? "Netlify does not know the webhook in this site’s settings. It may have been deleted there." : `Netlify refused the request (${response.status}).` };
  } catch {
    // The error itself can name the address, which is a secret.
    return { site: "unknown", why: "Netlify did not answer when the rebuild was requested." };
  }
}

const REFUSED = "A rebuild of this site is already under way.";

/** Ask for a rebuild. Throws, in words for the reader, when it cannot be. */
export async function askRebuild(on: { accounts: Library.Db; db: Library.Db; lib: Lib; auth: AuthLib; siteId: number; by: { email: string; name: string; role: Library.Rebuild["byRole"] }; scan?: "full" | "incremental"; fetch?: typeof fetch }): Promise<void> {
  const { accounts, db, lib, auth, siteId } = on;
  const free = () => {
    if (auth.rebuildOf(accounts, siteId)?.state === "building") throw new Error(REFUSED);
    // Pages that change half way through a scan would give a score of no one version.
    if (lib.activeScan(db, siteId)) throw new Error("A scan of this site is under way. Rebuild it when the scan has ended.");
  };
  const kept = auth.rebuildHook(accounts, siteId);
  if (!kept) throw new Error("This site has no webhook in its settings.");
  free();
  const badge = await askBadge(kept.project, on.fetch);
  if (!badge) throw new Error("Netlify’s status for this project could not be read, so nothing was started. Check the project ID in this site’s settings.");
  if (badge === "building") throw new Error("Netlify is already building this site. Try again when that build has ended.");
  free();
  const asked = { state: "building", by: on.by.email, byName: on.by.name, byRole: on.by.role, askedAt: new Date().toISOString(), scan: on.scan ?? "incremental", seen: false, endedAt: null, why: null, site: null } as const;
  auth.keepRebuild(accounts, siteId, asked);
  const failed = await startBuild(kept.hook, on.fetch);
  if (failed) {
    auth.keepRebuild(accounts, siteId, { ...asked, state: "failed", endedAt: new Date().toISOString(), ...failed });
    throw new Error(failed.why);
  }
}

/** Follow the rebuilds under way, and ask for the scan when the new version is live. `look` is one round. */
export function followRebuilds(on: { accounts: Library.Db; db: () => Library.Db; lib: Lib; auth: AuthLib; say: (event: Record<string, unknown>) => void; fetch?: typeof fetch; now?: () => number }): { look: () => Promise<void>; end: () => void } {
  const { accounts, lib, auth, say } = on;
  const now = on.now ?? Date.now;
  // One "success" can be the build before: only several in a row count.
  const steady = new Map<number, number>();
  const look = async () => {
    for (const { siteId, rebuild } of auth.rebuildsUnderWay(accounts)) {
      const kept = auth.rebuildHook(accounts, siteId);
      const badge = kept && (await askBadge(kept.project, on.fetch));
      // Taken away, or ended, while Netlify was asked.
      const still = auth.rebuildOf(accounts, siteId);
      if (still?.state !== "building" || still.askedAt !== rebuild.askedAt) continue;
      const end = (why: string | null, site: Library.Rebuild["site"] = null) => {
        steady.delete(siteId);
        auth.keepRebuild(accounts, siteId, { ...rebuild, state: why ? "failed" : "done", endedAt: new Date(now()).toISOString(), why, site });
        say({ event: "rebuild-ended", site: siteId, ...(why ? { why } : {}) });
      };
      const age = now() - Date.parse(rebuild.askedAt);
      if (badge === "building") {
        steady.delete(siteId);
        if (!rebuild.seen) auth.keepRebuild(accounts, siteId, { ...rebuild, seen: true });
      } else if (rebuild.seen && badge) {
        const times = (steady.get(siteId) ?? 0) + 1;
        steady.set(siteId, times);
        if (times >= limits.steadyReads) {
          if (badge !== "success") end(badge === "failed" ? "The build failed on Netlify." : "The build was canceled on Netlify.", "unchanged");
          else {
            try {
              lib.requestScan(on.db(), siteId, { type: rebuild.scan ?? "incremental", trigger: "user", by: rebuild.by });
              end(null);
            } catch (error) {
              end(`The scan could not be requested: ${error instanceof Error ? error.message : String(error)}`, "rebuilt");
            }
          }
          continue;
        }
      } else steady.delete(siteId);
      if (!rebuild.seen && badge !== "building" && age > limits.startWithinMs) end("Netlify did not show a build starting.", "unknown");
      else if (age > limits.longestMs) end("Netlify did not show the build ending in time.", "unknown");
    }
  };
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const next = () => {
    if (stopped) return;
    timer = setTimeout(() => void look().catch((error: unknown) => say({ event: "rebuilds-not-looked-at", reason: error instanceof Error ? error.message : String(error) })).finally(next), limits.everyMs);
    timer.unref();
  };
  next();
  return { look, end: () => ((stopped = true), clearTimeout(timer)) };
}
