import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as lib from "@a11yblick/db";
import { rebuildTicket } from "../app/utils/rebuild-ticket.ts";
import config from "../../../a11yblick.config.ts";
import { forgetBadges, startRebuilds, askBadge, askRebuild, badgeNow, publishedNow, findProject, followRebuilds } from "../server/utils/rebuild.ts";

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
  if (init?.method === "POST") {
    if (hookStatus === 0) throw new Error("no answer");
    return new Response("ok", { status: hookStatus });
  }
  return badge ? new Response("<svg/>", { headers: { "content-disposition": `inline; filename="badge-${badge}.svg"; filename*=UTF-8''badge-${badge}.svg` } }) : new Response("", { status: 404 });
}) as typeof fetch;
const ask = (scan?: "full" | "incremental", site = siteId, email = "editor@example.org") => (forgetBadges(), askRebuild({ scan, accounts, db, lib, auth, siteId: site, by: { email, name: "Eddy Example", role: "editor" }, fetch: get, now: () => Date.now() + clock }));
const waiting = () => db.prepare("select type, requested_by from scan_requests where site_id = ? and state = 'queued'").all(siteId) as { type: string; requested_by: string }[];
const posts = () => calls.filter((c) => c.init?.method === "POST").length;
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
  it("refuses a webhook that another site has for another project, and does not repeat it", () => {
    const other = lib.createSite(db, { name: "Second", baseUrl: "https://second.example.org/" }).id;
    const theirs = "11111111-1111-4222-8333-444444444444";
    expect(() => auth.setRebuildHook(accounts, other, { hook: HOOK, project: theirs })).toThrow(/^(?!.*build_hooks)Another site here already has this webhook/);
    expect(auth.rebuildHook(accounts, other)).toBeNull();
    auth.setRebuildHook(accounts, other, { hook: `${HOOK}9`, project: theirs });
    // Saved again without a change, its own is no other site's; and one project may build two sites.
    auth.setRebuildHook(accounts, siteId, { hook: HOOK, project: PROJECT });
    auth.setRebuildHook(accounts, other, { hook: HOOK, project: PROJECT });
    expect(auth.rebuildHook(accounts, other)).toEqual({ hook: HOOK, project: PROJECT });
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
  it("reads when the live version was published, and tells a refusal from no answer", async () => {
    const at = "2026-12-28T16:44:05.658Z";
    let n = 0;
    const says = (body: unknown, status = 200) => (async (url: string | URL) => (calls.push({ url: String(url) }), new Response(JSON.stringify(body), { status }))) as typeof fetch;
    const read = (body: unknown, status?: number) => publishedNow(`00000000-1111-4222-8333-${String(++n).padStart(12, "0")}`, null, says(body, status));
    expect(await read({ published_deploy: { published_at: at, secret: "x" } })).toEqual({ at, told: true });
    expect(calls[0]!.url).toBe("https://api.netlify.com/api/v1/sites/00000000-1111-4222-8333-000000000001");
    expect(await read({ code: 401 }, 401)).toEqual({ at: null, told: false });
    for (const body of [{}, { published_deploy: null }, { published_deploy: { published_at: "soon" } }, { published_deploy: { published_at: 5 } }, null, "x"]) expect(await read(body)).toBeNull();
    expect(await read({}, 503)).toBeNull();
    expect(await publishedNow(PROJECT, null, (async () => { throw new Error("away"); }) as typeof fetch)).toBeNull();
  });
  it("reads that date once for all who look, and again as soon as the newest build has another state", async () => {
    const own = "00000000-1111-4222-8333-666666666666";
    const says = (async (url: string | URL) => (calls.push({ url: String(url) }), new Response("{}"))) as typeof fetch;
    await Promise.all([publishedNow(own, "building", says, 1000), publishedNow(own, "building", says, 2000)]);
    expect(calls).toHaveLength(1);
    await publishedNow(own, "success", says, 3000);
    expect(calls).toHaveLength(2);
    await publishedNow(own, "success", says, 3000 + config.rebuild.publishedMs);
    expect(calls).toHaveLength(3);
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
    expect(await ask()).toBe("waiting");
    expect(posts()).toBe(0);
    expect(auth.cancelRebuild(accounts, siteId)).toBe(true);
    badge = "";
    await expect(ask()).rejects.toThrow(/project ID/);
    badge = "success";
    const both = await Promise.allSettled([ask(), ask()]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]); // the second joined the first
    expect(posts()).toBe(1);
    auth.forgetRebuilds(accounts, siteId);
    await expect(ask()).rejects.toThrow(/no webhook/);
    auth.setRebuildHook(accounts, siteId, { hook: HOOK, project: PROJECT });
    db.prepare("insert into scans (site_id, type, state, trigger, started_at, versions, rule_map_version, formula_version, engine_versions) values (?, 'full', 'scanning', 'user', '2026-12-28T00:00:00Z', '{}', '1', '1', 'x')").run(siteId);
    expect(await ask()).toBe("waiting");
    expect(posts()).toBe(1);
    // It starts by itself when the scan is over.
    db.prepare("update scans set state = 'cancelled'").run();
    await look("success");
    expect(posts()).toBe(2);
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

describe("two rebuilds at once, and no more", () => {
  const limit = config.rebuild.atOnce;
  let sites: number[];
  beforeEach(() => {
    sites = Array.from({ length: 12 }, (_, i) => {
      const id = lib.createSite(db, { name: `S${i}`, baseUrl: `https://s${i}.example.org/` }).id;
      auth.setRebuildHook(accounts, id, { hook: `${HOOK}${i}`, project: PROJECT });
      return id;
    });
  });
  const running = () => auth.rebuildsUnderWay(accounts).length;
  const waitingBuilds = () => auth.rebuildsWaiting(accounts).map((r) => r.siteId);

  it("however many ask at the same moment, two start and the others wait in the order asked", async () => {
    expect(limit).toBe(2);
    const answers = await Promise.all(sites.flatMap((id) => [ask("incremental", id, `${id}@example.org`), ask("full", id, `${id}@example.org`)].map((p) => p.catch(() => "refused"))));
    expect(running()).toBe(limit);
    expect(posts()).toBe(limit);
    expect(waitingBuilds()).toHaveLength(sites.length - limit);
    expect(answers).toHaveLength(24);
    // The badge is one for all here: each round of an end lets the next two in, until none waits.
    for (let round = 0; round < 6; round++) {
      await look("building");
      expect(running()).toBeLessThanOrEqual(limit);
      await look("success", config.rebuild.steadyReads);
      expect(running()).toBeLessThanOrEqual(limit);
    }
    expect(waitingBuilds()).toEqual([]);
    expect(posts()).toBe(sites.length);
    expect(new Set(calls.filter((c) => c.init?.method === "POST").map((c) => c.url)).size).toBe(sites.length);
  });
  it("one person may have only so many waiting", async () => {
    const most = config.rebuild.waitingPerPerson;
    const last = lib.createSite(db, { name: "Last", baseUrl: "https://last.example.org/" }).id;
    auth.setRebuildHook(accounts, last, { hook: HOOK, project: PROJECT });
    for (const id of sites.slice(0, limit + most)) await ask("incremental", id);
    expect(waitingBuilds()).toHaveLength(most);
    await expect(ask("incremental", last)).rejects.toThrow(/already have 10 rebuilds waiting/);
    expect(auth.rebuildOf(accounts, last)).toBeNull();
  });
  it("one that waits outlives a restart, joins a second request, and ends only when it is cancelled", async () => {
    for (const id of sites.slice(0, 4)) await ask("incremental", id);
    expect(waitingBuilds()).toEqual(sites.slice(2, 4));
    expect(await ask("full", sites[2]!)).toBe("waiting");
    expect(auth.rebuildOf(accounts, sites[2]!)).toMatchObject({ state: "waiting", scan: "full" });
    follow.end();
    follow = followRebuilds({ accounts, db: () => db, lib, auth, say: () => undefined, fetch: get, now: () => Date.now() + clock });
    await look("success");
    expect(waitingBuilds()).toEqual(sites.slice(2, 4));
    expect(auth.cancelRebuild(accounts, sites[2]!)).toBe(true);
    expect(auth.cancelRebuild(accounts, sites[2]!)).toBe(false);
    expect(auth.cancelRebuild(accounts, sites[0]!)).toBe(false); // it runs on Netlify
    expect(posts()).toBe(limit);
    await look("building");
    await look("success", config.rebuild.steadyReads);
    expect(auth.rebuildOf(accounts, sites[3]!)?.state).toBe("building");
    expect(auth.rebuildOf(accounts, sites[2]!)?.state).toBe("cancelled");
  });
  it("taking a webhook away, or naming another project, makes no room while its build runs", async () => {
    for (const id of sites.slice(0, 3)) await ask("incremental", id);
    auth.removeRebuildHook(accounts, sites[0]!);
    auth.setRebuildHook(accounts, sites[1]!, { hook: "", project: "11111111-1111-4222-8333-444444444444" });
    calls = [];
    await look("building", 2);
    expect(running()).toBe(limit);
    expect(posts()).toBe(0);
    // Both are still followed by the project that is being built.
    expect(calls.filter((c) => c.url.includes("11111111"))).toEqual([]);
    await look("success", config.rebuild.steadyReads);
    expect(auth.rebuildOf(accounts, sites[2]!)?.state).toBe("building");
    // One that only waits goes with its webhook.
    await ask("incremental", sites[4]!);
    await ask("incremental", sites[5]!);
    auth.removeRebuildHook(accounts, sites[5]!);
    expect(auth.rebuildOf(accounts, sites[5]!)).toBeNull();
  });

  it("a build that Netlify starts but answers badly about, or not at all, keeps its place and is followed", async () => {
    for (const status of [502, 0]) {
      hookStatus = status;
      for (const id of sites) auth.setRebuildHook(accounts, id, { hook: HOOK, project: PROJECT });
      const before = posts();
      for (const id of sites.slice(0, 6)) await ask("incremental", id);
      expect(posts() - before).toBe(limit);
      expect(running()).toBe(limit);
      for (const id of sites) auth.forgetRebuilds(accounts, id);
      db.prepare("update sites set held_until = null").run();
    }
    hookStatus = 422; // a clear refusal frees the place, and says that nothing changed
    auth.setRebuildHook(accounts, sites[0]!, { hook: HOOK, project: PROJECT });
    await expect(ask("incremental", sites[0]!)).rejects.toThrow(/refused/);
    expect(auth.rebuildOf(accounts, sites[0]!)).toMatchObject({ state: "failed", site: "unchanged" });
    expect(running()).toBe(0);
  });
  it("one that waits goes on waiting however long Netlify does not say how the project stands", async () => {
    for (const id of sites.slice(0, 4)) await ask("incremental", id);
    clock = 30 * 60_000;
    await look("");
    clock = 50 * 60_000;
    await look("");
    expect(waitingBuilds()).toEqual(sites.slice(2, 4));
  });
  it("many who ask at once make one pass over the line, and a few questions to Netlify", async () => {
    for (const id of sites.slice(0, limit)) await ask("incremental", id);
    calls = [];
    await Promise.all(Array.from({ length: 500 }, (_, i) => askRebuild({ scan: "full", accounts, db, lib, auth, siteId: sites[2 + (i % 8)]!, by: { email: "a@example.org", name: "A", role: "admin" }, fetch: get }).catch(() => null)));
    expect(calls.length).toBeLessThan(20);
    // The line is read a few at a time, and only while there is room.
    auth.forgetRebuilds(accounts, sites[0]!);
    calls = [];
    await Promise.all([startRebuilds({ accounts, db, lib, auth, fetch: get }), startRebuilds({ accounts, db, lib, auth, fetch: get })]);
    expect(posts()).toBe(1);
    expect(calls.length).toBeLessThanOrEqual(config.rebuild.readsAtOnce + 1);
  });
  it("the app going down before Netlify answered puts the rebuild back in line; one that is seen to run stays", async () => {
    await ask("incremental", sites[0]!);
    const claimed = auth.rebuildOf(accounts, sites[0]!)!;
    auth.keepRebuild(accounts, sites[0]!, { ...claimed, posted: false });
    await look("success");
    expect(auth.rebuildOf(accounts, sites[0]!)?.state).toBe("building");
    clock = config.rebuild.unconfirmedMs + 1000;
    calls = [];
    await look("success");
    expect(posts()).toBe(1); // it waited again, and there was room
    auth.keepRebuild(accounts, sites[0]!, { ...auth.rebuildOf(accounts, sites[0]!)!, posted: false });
    clock *= 3;
    await look("building");
    await look("success");
    expect(auth.rebuildOf(accounts, sites[0]!)).toMatchObject({ state: "building", seen: true });
    expect(posts()).toBe(1);
  });
  it("deleting a site makes no room while its build runs, and does not mark a new site with its number", async () => {
    for (const id of sites.slice(0, 4)) await ask("incremental", id);
    for (const id of sites.slice(0, 2)) auth.forgetSite(accounts, id);
    expect(auth.rebuildOf(accounts, sites[0]!)).toBeNull();
    calls = [];
    await look("building", 3);
    expect(posts()).toBe(0);
    await look("success", config.rebuild.steadyReads);
    expect(auth.buildsLeft(accounts)).toEqual([]);
    expect(posts()).toBe(limit);
  });
  it("a clock that was ahead does not hold the places for days", async () => {
    clock = 10 * 86_400_000;
    for (const id of sites.slice(0, 3)) await ask("incremental", id);
    clock = 0;
    await look("");
    clock = config.rebuild.longestMs + 1000;
    await look("success");
    expect(auth.rebuildOf(accounts, sites[0]!)?.state).toBe("failed");
    expect(auth.rebuildOf(accounts, sites[2]!)?.state).toBe("building");
  });
  it("starts nothing for somebody who may no longer rebuild", async () => {
    const admin = (await auth.createUser(accounts, { email: "gone@example.org", name: "Gone", role: "admin", password: "orchard kettle violin 41 meadow" })).id;
    await ask("incremental", sites[0]!);
    await ask("incremental", sites[1]!);
    await ask("incremental", sites[2]!, "gone@example.org");
    auth.updateUser(accounts, admin, { disabled: true });
    await look("building");
    await look("success", config.rebuild.steadyReads);
    expect(auth.rebuildOf(accounts, sites[2]!)).toMatchObject({ state: "failed", why: expect.stringMatching(/no longer/) });
    expect(posts()).toBe(limit);
  });
  it("no scan of a site starts while it is built, and one that waits starts after", async () => {
    const versions = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
    await ask("incremental", sites[0]!);
    lib.requestScan(db, sites[0]!, { type: "full", trigger: "schedule", by: "schedule" });
    expect(lib.startNext(db, { versions })).toBeNull();
    // Not for ever, if the web app never comes back to say so.
    expect(lib.nextRequest(db, [], new Date(Date.now() + config.rebuild.longestMs + 1000))).not.toBeNull();
    await look("building");
    await look("success", config.rebuild.steadyReads);
    expect(lib.startNext(db, { versions })).not.toBeNull();
    // Nor the other way round.
    forgetBadges();
    expect(await ask("incremental", sites[0]!)).toBe("waiting");
  });
});
