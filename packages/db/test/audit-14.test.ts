import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { compareWithLedger, contentAt, elsewhereChanged, elsewhereCut, elsewhereList, finishScan, keepElsewhere, ledgerEntries, markIssue, newsBetween, openDb, pagesNamed, reviewList, siteScore, siteSummaries, startScan, storePage, upsertSite, verifyElsewhere, verifyLedger } from "../src/index.ts";
import { auth } from "../src/index.ts";

// What the audit of December 31, 2026, found in the storing of results.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const STORY = (n: number) => `https://storymaps.arcgis.com/stories/story${n}`;
interface Shown { fails?: { path?: string; frame?: string }[]; asks?: string[]; links?: string[]; embeds?: string[]; framesUnread?: string[] }

function rig(input: { hashRouting?: boolean } = {}) {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/", ...input }).id;
  const begin = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
  const store = (scan: number, path: string, { fails = [], asks = [], links = [], embeds = [], framesUnread }: Shown = {}) =>
    storePage(db, site, scan, {
      url: `https://one.test${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], links, embeds, ...(framesUnread ? { framesUnread } : {}),
      findings: [
        ...fails.map(({ path: nodePath = null, frame }) => ({ check: "image-alt", outcome: "failed", label: "axe-only", nodePath, criteria: ["1.1.1"], scored: true, kind: null, foundBy: ["axe"], snippet: "<img>", fingerprint: "img", rules: [{ engine: "axe", ruleId: "image-alt", outcome: "failed", message: "No alt", ...(frame ? { frame } : {}) }] })),
        ...asks.map((nodePath) => ({ check: "color-contrast", outcome: "needsReview", label: "needs-review", nodePath, criteria: ["1.4.3"], scored: true, kind: null, rules: [], foundBy: [], snippet: "<p>", fingerprint: nodePath })),
      ],
      score: { score: null, notTestable: [], criteria: [{ criterion: "1.1.1", outcome: fails.length ? "failed" : "passed", passed: 1, failed: fails.length, needsReview: 0 }, { criterion: "2.4.2", outcome: "passed", passed: 1, failed: 0, needsReview: 0 }], passed: fails.length ? 1 : 2, failed: fails.length ? 1 : 0, needsReview: 0, notApplicable: 0 },
    } as never, { map: loadRuleMap(), versionsChanged: false });
  const scan = (pages: Record<string, Shown>) => {
    const id = begin();
    for (const [path, page] of Object.entries(pages)) store(id, path, page);
    finishScan(db, id, "completed");
    return id;
  };
  const pageId = (path = "/") => (db.prepare("select id from pages where url = ?").get(`https://one.test${path}`) as { id: number }).id;
  return { db, site, begin, store, scan, pageId };
}

describe("a frame whose content did not come", () => {
  it("leaves what was found inside it open, in the score and in the ledger, and what is fixed on the page itself is fixed", async () => {
    const { db, site, begin, store, scan } = rig();
    scan({ "/": { fails: [{ frame: "maps.example" }, { path: "/img[1]" }] } });
    const before = siteScore(db, site);
    expect(before).toMatchObject({ passed: 1, failed: 1 });
    const second = begin();
    expect(store(second, "/", { framesUnread: ["maps.example"] })).toMatchObject({ fixed: 1, notReported: 0 });
    finishScan(db, second, "completed");
    expect(siteScore(db, site)).toMatchObject({ score: before.score, passed: 1, failed: 1 });
    expect((db.prepare("select state, count(*) as n from occurrences group by state order by state").all() as object[]).map((r) => ({ ...r }))).toEqual([{ state: "fixed", n: 1 }, { state: "open", n: 1 }]);
    const entry = ledgerEntries(db, { siteId: site }).rows.find((e) => e.kind === "page" && e.scanId === second)!;
    expect(JSON.stringify(entry)).toContain("maps.example");
    expect(verifyLedger(db).ok).toBe(true);
    expect(await compareWithLedger(db)).toMatchObject({ ok: true, differing: 0 });
    // It is back, and the failure in it is gone: that is a fix.
    scan({ "/": {} });
    expect(siteScore(db, site)).toMatchObject({ score: 100, failed: 0, held: null });
  });

  it("keeps the site from 100, as a test that did not finish, when nothing was known of it", () => {
    const { db, site, scan } = rig();
    scan({ "/": { framesUnread: ["maps.example"] } });
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, failed: 0, held: "tests" });
  });
});

describe("third-party content", () => {
  it("that a page leads to now and did not before makes it a changed page", () => {
    const { db, site, scan, pageId } = rig();
    scan({ "/": { links: [STORY(1), "https://elsewhere.test/"], embeds: [STORY(2)] } });
    const changed = (links: string[], embeds: string[]) => elsewhereChanged(db, site, pageId(), links, [], embeds);
    expect(changed([STORY(1)], [STORY(2)])).toBe(false);
    expect(changed([`${STORY(1)}/?cover=false`, "https://other.test/"], [STORY(2)])).toBe(false);
    expect(changed([STORY(1), STORY(3)], [STORY(2)])).toBe(true);
    expect(changed([STORY(3)], [STORY(2)])).toBe(true);
    expect(changed([], [STORY(2)])).toBe(true);
    expect(changed([STORY(2)], [STORY(1)])).toBe(true);
  });

  it("is, after a scan that was cancelled, what the score says it is", () => {
    const { db, site, begin, store, scan, pageId } = rig();
    scan({ "/": { links: [STORY(1)] }, "/b": {} });
    const card = () => siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere.waiting;
    expect([card(), siteScore(db, site).held]).toEqual([1, "third"]);
    const cut = begin();
    store(cut, "/", {});
    store(cut, "/b", { embeds: [STORY(2)] });
    finishScan(db, cut, "cancelled");
    expect(elsewhereList(db, site).map((c) => [c.url, c.pages.map((p) => [p.id, p.how])])).toEqual([[STORY(1), [[pageId(), "link"]]]]);
    expect([card(), siteScore(db, site).held]).toEqual([1, "third"]);
  });

  it("past what is kept for a site holds the score from 100, and the list says that it is not complete", () => {
    const { db, site, scan } = rig();
    const most = config.elsewhere.perSite;
    scan({ "/": { links: Array.from({ length: most }, (_, i) => STORY(i)) } });
    db.exec("update elsewhere set verified_at = '2026-12-31', verified_by = 'ada', verified_said = 'It is fine'");
    scan({ "/": { links: Array.from({ length: most }, (_, i) => STORY(i)) } });
    expect([siteScore(db, site).score, elsewhereCut(db, site)]).toEqual([100, false]);
    scan({ "/": { links: Array.from({ length: most + 1 }, (_, i) => STORY(i)) } });
    expect(elsewhereList(db, site)).toHaveLength(most);
    expect([siteScore(db, site).held, elsewhereCut(db, site)]).toEqual(["third", true]);
  });

  it("linked from a great many pages is bounded, and is listed in a moment", { timeout: 60_000 }, () => {
    const { db, site, scan } = rig();
    const links = Array.from({ length: config.elsewhere.perSite }, (_, i) => STORY(i));
    scan(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`/${i}`, { links }])));
    expect((db.prepare("select count(*) as n from elsewhere_links").get() as { n: number }).n).toBe(config.elsewhere.linksPerSite);
    const began = performance.now();
    expect(elsewhereList(db, site)).toHaveLength(config.elsewhere.perSite);
    expect(performance.now() - began).toBeLessThan(2_000);
    expect(siteScore(db, site).held).toBe("third");
  });

  it("with an address full of slashes takes no longer than another", () => {
    const began = performance.now();
    for (let i = 0; i < 2_000; i++) contentAt(`${STORY(i)}${"/".repeat(1_800)}x`);
    expect(performance.now() - began).toBeLessThan(1_000);
    expect(contentAt(`${STORY(1)}///`)!.url).toBe(STORY(1));
  });

  it("that was tested and is clean is not in the email as something to fix or pass", () => {
    const { db, site, scan } = rig();
    scan({ "/": { embeds: [STORY(1), STORY(2)] } });
    const news = () => newsBetween(db, "2000-01-01", "9999-12-31")[0]?.content ?? 0;
    expect(news()).toBe(2);
    const [one, two] = elsewhereList(db, site);
    keepElsewhere(db, one!, { page: { status: "scanned", title: "Map", findings: [] } as never });
    expect(news()).toBe(1);
    verifyElsewhere(db, site, two!.id, "The author tested it by hand.", "ada@example.org");
    expect(news()).toBe(0);
  });
});

it("a new failing element of an issue somebody has acknowledged is news", () => {
  const { db, scan } = rig();
  const first = scan({ "/": { fails: [{ path: "/img[1]" }] } });
  db.prepare("update scans set finished_at = '2026-12-01T00:00:00.000Z' where id = ?").run(first);
  markIssue(db, (db.prepare("select id from issues").get() as { id: number }).id, "acknowledged", "Known", "ada@example.org");
  scan({ "/": { fails: [{ path: "/img[1]" }] }, "/b": { fails: [{ path: "/img[1]" }] } });
  expect(newsBetween(db, "2026-12-02", "9999-12-31")).toMatchObject([{ failures: 1, failurePages: 1 }]);
});

it("a question that another scan, still running, no longer finds is not lost when the first one ends", () => {
  const { db, site, begin, store } = rig();
  const [one, two] = [begin(), begin()];
  store(one, "/", { asks: ["/p[1]"] });
  store(two, "/", {});
  finishScan(db, one, "completed");
  finishScan(db, two, "cancelled");
  expect(siteScore(db, site).waiting + Number(siteScore(db, site).held === "review")).toBeGreaterThan(0);
  expect(reviewList(db, site).rows).toHaveLength(1);
});

describe("a pasted list on a site whose pages are told apart by what follows the #", () => {
  const listed = () => {
    const r = rig({ hashRouting: true });
    const add = r.db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status) values (?, ?, '2026-01-01', '2026-01-01', 'scanned')");
    for (let i = 0; i < 5_000; i++) add.run(r.site, `https://one.test/#/p${i}`);
    return r;
  };
  it("names the page that was written, and says back one there is not", () => {
    const { db, site } = listed();
    expect(pagesNamed(db, site, "https://one.test/#/p7 /#/p8/ https://one.test/#/none")).toEqual({ urls: ["https://one.test/#/p7", "https://one.test/#/p8"], setAside: [], unknown: ["https://one.test/#/none"] });
  });
  it("is read in a moment however often it says the same", () => {
    const { db, site } = listed();
    const began = performance.now();
    pagesNamed(db, site, "/ ".repeat(99_999));
    pagesNamed(db, site, Array.from({ length: 20_000 }, (_, i) => `/#/x${i}`).join(" "));
    expect(performance.now() - began).toBeLessThan(3_000);
  });
});

describe("a link to a report of a site that stands behind a password", () => {
  const password = { password: "a password", origin: "https://one.test" };
  it("stops working when the password is set, stays off when it is removed, and none is made meanwhile", () => {
    const db = auth.openAuthDb(":memory:");
    const made = auth.shareReport(db, { siteId: 1, report: "others", by: "ada@example.org" });
    const other = auth.shareReport(db, { siteId: 2, report: "others", by: "ada@example.org" });
    expect(auth.sharedReportFor(db, made.token)).not.toBeNull();
    expect(auth.setSitePassword(db, 1, password)).toBe(1);
    expect(auth.sharedReportFor(db, made.token)).toBeNull();
    expect(() => auth.shareReport(db, { siteId: 1, report: "images", by: "ada@example.org" })).toThrow(/behind a password/);
    auth.endSitePassword(db, 1);
    expect(auth.sharedReportFor(db, made.token)).toBeNull();
    expect(auth.sharedReportFor(db, other.token)).not.toBeNull();
  });
  it("made before this version, for a site that has a password already, opens nothing, also when the password is removed", () => {
    const db = auth.openAuthDb(":memory:");
    const made = auth.shareReport(db, { siteId: 1, report: "others", by: "ada@example.org" });
    db.prepare("insert into settings (key, value) values ('site-password:1', ?)").run(JSON.stringify(password));
    expect(auth.sharedReportFor(db, made.token)).toBeNull();
    auth.endSitePassword(db, 1);
    expect(auth.sharedReportFor(db, made.token)).toBeNull();
  });
});
