import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as lib from "@a11yblick/db";
import { rebuildTicket } from "../app/utils/rebuild-ticket.ts";
import config from "../../../a11yblick.config.ts";
import { askBadge, askRebuild, badgeNow, findProject, followRebuilds } from "../server/utils/rebuild.ts";

const { auth } = lib;
const HOOK = "https://api.netlify.com/build_hooks/0123456789abcdef01234567";
const PROJECT = "00000000-1111-4222-8333-444444444444";
let accounts: lib.Db;
let db: lib.Db;
let siteId: number;
let badge: string;
let hookStatus: number;
let calls: { url: string; init?: RequestInit }[];
let clock: number;
let follow: ReturnType<typeof followRebuilds>;
const get = (async (url: string | URL, init?: RequestInit) => {
  calls.push({ url: String(url), init });
  if (init?.method === "POST") return new Response("ok", { status: hookStatus });
  return badge ? new Response("<svg/>", { headers: { "content-disposition": `inline; filename="badge-${badge}.svg"; filename*=UTF-8''badge-${badge}.svg` } }) : new Response("", { status: 404 });
}) as typeof fetch;
const ask = (scan?: "full" | "incremental") => askRebuild({ scan, accounts, db, lib, auth, siteId, by: { email: "editor@example.org", name: "Eddy Example", role: "editor" }, fetch: get });
const waiting = () => db.prepare("select type, requested_by from scan_requests where site_id = ? and state = 'queued'").all(siteId) as { type: string; requested_by: string }[];
const look = async (says: string, times = 1) => {
  badge = says;
  for (let i = 0; i < times; i++) await follow.look();
};

beforeEach(() => {
  accounts = auth.openAuthDb(":memory:");
  db = lib.openDb(":memory:");
  siteId = lib.createSite(db, { name: "Example", baseUrl: "https://example.org/" }).id;
  auth.setRebuildHook(accounts, siteId, { hook: `${HOOK}?trigger_branch=other`, project: PROJECT });
  [badge, hookStatus, calls, clock] = ["success", 200, [], 0];
  follow = followRebuilds({ accounts, db: () => db, lib, auth, say: () => undefined, fetch: get, now: () => Date.now() + clock });
});
afterEach(() => follow.end());

describe("rebuilding a site before its scan", () => {
  it("takes no address but that of a Netlify build hook, and does not repeat a wrong one", () => {
    for (const hook of ["https://evil.test/build_hooks/0123456789abcdef01234567", "http://api.netlify.com/build_hooks/0123456789abcdef01234567", "https://api.netlify.com@evil.test/build_hooks/0123456789abcdef", "https://api.netlify.com/build_hooks/../api/v1/sites", "https://api.netlify.com/build_hooks/0123456789abcdef/../../x"]) {
      expect(() => auth.setRebuildHook(accounts, siteId, { hook, project: PROJECT }), hook).toThrow(/^(?!.*evil)That is not the address/);
    }
    expect(() => auth.setRebuildHook(accounts, siteId, { hook: "", project: "../x" })).toThrow(/project ID/);
    expect(auth.rebuildHook(accounts, siteId)).toEqual({ hook: HOOK, project: PROJECT });
  });
  it("finds the project by the site's address, and never another site's nor for an internal one", async () => {
    const at = (address: string) => async () => [{ address, family: address.includes(":") ? 6 : 4 }];
    const says = (body: unknown, status = 200) => (async (url: string | URL) => (calls.push({ url: String(url) }), new Response(JSON.stringify(body), { status }))) as typeof fetch;
    const it = { id: PROJECT, custom_domain: "www.example.org", ssl_url: "https://www.example.org" };
    expect(await findProject("https://www.example.org/", says(it), at("75.2.60.5"))).toBe(PROJECT);
    expect(calls.map((c) => c.url)).toEqual(["https://api.netlify.com/api/v1/sites/www.example.org"]);
    expect(await findProject("https://www.example.org/", says({ ...it, custom_domain: "other.example.org", ssl_url: null }), at("75.2.60.5"))).toBeNull();
    expect(await findProject("https://www.example.org/", says({ code: 401 }, 401), at("75.2.60.5"))).toBeNull();
    expect(await findProject("https://www.example.org/", says({ ...it, id: "../x" }), at("75.2.60.5"))).toBeNull();
    calls = [];
    for (const [address, ip] of [["https://www.example.org/part/", "75.2.60.5"], ["https://intranet.example.org/", "10.1.2.3"], ["https://intranet.example.org/", "fd00::1"], ["http://www.example.org/", "75.2.60.5"], ["https://www.example.org:8443/", "75.2.60.5"]] as const) expect(await findProject(address, says(it), at(ip)), address).toBeNull();
    expect(calls).toEqual([]);
  });
  it("asks Netlify once for all who look at the badge within the same few seconds", async () => {
    const own = "00000000-1111-4222-8333-555555555555";
    badge = "building";
    expect(await Promise.all([badgeNow(own, get, 1000), badgeNow(own, get, 2000)])).toEqual(["building", "building"]);
    expect(calls).toHaveLength(1);
    badge = "failed";
    expect(await badgeNow(own, get, 1000 + config.rebuild.everyMs)).toBe("failed");
    expect(calls).toHaveLength(2);
  });
  it("asks for a full scan when that was chosen", async () => {
    await ask("full");
    await look("building");
    await look("success", config.rebuild.steadyReads);
    expect(waiting().map((w) => w.type)).toEqual(["full"]);
  });
  it("keeps a project ID entered before its webhook, and when the webhook is removed", async () => {
    auth.removeRebuildHook(accounts, siteId);
    expect([auth.rebuildHook(accounts, siteId), auth.rebuildProject(accounts, siteId)]).toEqual([null, PROJECT]);
    await expect(ask()).rejects.toThrow();
    expect(calls).toEqual([]);
    auth.forgetRebuilds(accounts, siteId);
    expect(auth.rebuildProject(accounts, siteId)).toBeNull();
    auth.setRebuildHook(accounts, siteId, { hook: "", project: PROJECT });
    expect([auth.rebuildHook(accounts, siteId), auth.rebuildProject(accounts, siteId)]).toEqual([null, PROJECT]);
    auth.setRebuildHook(accounts, siteId, { hook: HOOK, project: PROJECT });
    auth.setRebuildHook(accounts, siteId, { hook: "", project: PROJECT });
    expect(auth.rebuildHook(accounts, siteId)).toEqual({ hook: HOOK, project: PROJECT });
  });
  it("scans what changed once the new version is live, and not on the success of the build before", async () => {
    await ask();
    expect(calls.filter((c) => c.init?.method === "POST").map((c) => c.url)).toEqual([`${HOOK}?trigger_title=Asked+for+in+a11yblick`]);
    await look("success", config.rebuild.steadyReads + 2);
    expect(waiting()).toEqual([]);
    await look("building", 2);
    await look("success", config.rebuild.steadyReads - 1);
    expect(waiting()).toEqual([]);
    await look("success");
    expect(waiting()).toEqual([{ type: "incremental", requested_by: JSON.stringify(["editor@example.org"]) }]);
    expect(auth.rebuildOf(accounts, siteId)).toMatchObject({ state: "done", why: null });
    await look("success", 5);
    expect(waiting()).toHaveLength(1);
  });
  it("scans nothing after a build that failed, was canceled, never started or never ended", async () => {
    for (const [says, why] of [["failed", /failed/], ["canceled", /canceled/]] as const) {
      badge = "success";
      await ask();
      await look("building");
      await look(says, config.rebuild.steadyReads);
      expect(auth.rebuildOf(accounts, siteId)).toMatchObject({ state: "failed", site: "unchanged", why: expect.stringMatching(why) });
    }
    badge = "success";
    await ask();
    clock = config.rebuild.startWithinMs + 1000;
    await look("success");
    expect(auth.rebuildOf(accounts, siteId)?.why).toMatch(/did not show a build starting/);
    clock = 0;
    await ask();
    await look("building");
    clock = config.rebuild.longestMs + 1000;
    await look("building");
    expect(auth.rebuildOf(accounts, siteId)?.why).toMatch(/ending in time/);
    expect(waiting()).toEqual([]);
  });
  it("starts nothing beside another build, a rebuild or a scan, nor where the badge cannot be read", async () => {
    badge = "building";
    await expect(ask()).rejects.toThrow(/already building/);
    badge = "";
    await expect(ask()).rejects.toThrow(/project ID/);
    badge = "success";
    const both = await Promise.allSettled([ask(), ask()]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    auth.forgetRebuilds(accounts, siteId);
    await expect(ask()).rejects.toThrow(/no webhook/);
    auth.setRebuildHook(accounts, siteId, { hook: HOOK, project: PROJECT });
    db.prepare("insert into scans (site_id, type, state, trigger, started_at, versions, rule_map_version, formula_version, engine_versions) values (?, 'full', 'scanning', 'user', '2026-12-28T00:00:00Z', '{}', '1', '1', 'x')").run(siteId);
    await expect(ask()).rejects.toThrow(/scan of this site is under way/);
    expect(calls.filter((c) => c.init?.method === "POST")).toHaveLength(1);
  });
  it("says why Netlify refused, without the address, and may be asked again", async () => {
    hookStatus = 404;
    await expect(ask()).rejects.toThrow(/may have been deleted/);
    expect(JSON.stringify(auth.rebuildOf(accounts, siteId))).not.toContain("build_hooks");
    hookStatus = 200;
    await ask();
  });
  it("is forgotten with the site, so that a new site with its number has no button", () => {
    auth.forgetSite(accounts, siteId);
    expect(auth.rebuildHook(accounts, siteId)).toBeNull();
  });
  it("writes a ticket that says which site, when, and that new content is not live, and says so only where it is known", async () => {
    badge = "success";
    await ask();
    await look("building");
    await look("failed", config.rebuild.steadyReads);
    const failed = auth.rebuildOf(accounts, siteId)!;
    const ticket = (r: lib.Rebuild) => rebuildTicket({ name: "Example", baseUrl: "https://example.org/" }, { ...r, askedAt: "2026-12-28T18:00:00Z", endedAt: "2026-12-28T18:04:00Z" }, "America/Chicago");
    expect(ticket(failed)).toMatch(/^Subject: Website rebuild failed: Example\n/);
    for (const part of ["https://example.org/", "Rebuild requested: ", "12:00", "Requested by: Eddy Example (editor@example.org)", "Access level in a11yblick: Editor", "The build failed on Netlify.", "remains as it was", "not live yet"]) expect(ticket(failed)).toContain(part);
    expect(ticket(failed)).not.toContain("build_hooks");
    expect(ticket({ ...failed, site: "unknown" })).toMatch(/not confirmed/);
    expect(ticket({ ...failed, site: "unknown" })).not.toContain("not live yet");
    expect(ticket({ ...failed, site: "rebuilt" })).toContain("new content is live");
  });
  it("knows no word but the badge's own", async () => {
    badge = "surprise";
    expect(await askBadge(PROJECT, get)).toBeNull();
  });
});
