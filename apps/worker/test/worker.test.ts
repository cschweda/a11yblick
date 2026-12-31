import { alerts, cancelScan, issueRescanPages, queuedRequest, requestScan, resumeScan, siteScore, siteStatus, upsertSite } from "@a11yblick/db";
import { DISALLOWED_PAGES, PUBLIC_PAGES, planted } from "@a11yblick/demo-site";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIMITS } from "@a11yblick/scan-core";
import { Slots } from "../src/run-scan.ts";
import { openByPage, rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// The worker against the demo site (design §16, Phase 2). The demo site
// says exactly which defects were planted where; the worker has to find
// every one of them, by crawling, without being told the pages.

const want = (fixed: string[] = []) => Object.fromEntries(planted(fixed).map((p) => [`${p.page} ${p.check}`, p.count]));
const scanRow = (r: Rig, scanId: number) => r.db.prepare("select * from scans where id = ?").get(scanId) as Record<string, unknown>;
const lastScan = (r: Rig) => r.db.prepare("select * from scans where site_id = ? order by id desc limit 1").get(r.siteId) as { id: number; state: string; type: string; pages_found: number; pages_done: number; status_counts: string; note: string };
const paths = (r: Rig, scanId: number, state: string) => (r.db.prepare("select url from frontier where scan_id = ? and state = ? order by url").all(scanId, state) as { url: string }[]).map((f) => new URL(f.url).pathname + new URL(f.url).search);

describe("a full scan of the demo site", { timeout: 180_000 }, () => {
  let r: Rig;
  let seconds = 0;
  beforeAll(async () => {
    r = await rig();
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    const started = performance.now();
    await r.worker().drain();
    seconds = (performance.now() - started) / 1000;
  }, 180_000);
  afterAll(() => r.close());

  it("completes, and finds every planted issue and nothing else that scores", () => {
    const scan = lastScan(r);
    expect(scan.state).toBe("completed");
    expect(scan.pages_done).toBe(scan.pages_found);
    const found = openByPage(r.db, r.siteId);
    // Pages of the endless calendar carry the footer's defect too; they are
    // the site's pages, just not ones the truth list names one by one.
    const calendar = Object.keys(found).filter((k) => k.startsWith("/events/calendar/"));
    for (const key of calendar) {
      expect(key.endsWith(" link-name")).toBe(true);
      delete found[key];
    }
    expect(found).toEqual(want());
  });

  it("reaches pages the sitemap does not list, by following links", () => {
    const scan = lastScan(r);
    const done = paths(r, scan.id, "done");
    for (const page of PUBLIC_PAGES) expect(done).toContain(page);
    expect(done).toContain("/events/seed-swap/"); // linked from /events/, not in the sitemap
    const sources = Object.fromEntries((r.db.prepare("select source, count(*) as n from frontier where scan_id = ? and state = 'done' group by source").all(scan.id) as { source: string; n: number }[]).map((s) => [s.source, s.n]));
    expect(sources.sitemap).toBe(9);
    expect(sources.link).toBeGreaterThanOrEqual(2);
  });

  it("respects robots.txt: the disallowed page is never requested", () => {
    for (const page of DISALLOWED_PAGES) expect(r.demo.hits.get(page)).toBeUndefined();
    const skipped = r.db.prepare("select url, reason from frontier where scan_id = ? and state = 'skipped'").all(lastScan(r).id) as { url: string; reason: string }[];
    expect(skipped.find((s) => s.url.endsWith("/staff/"))?.reason).toBe("disallowed by robots.txt");
  });

  it("does not load files that are not pages, and stops at the depth cap on the endless calendar", () => {
    const scan = lastScan(r);
    const skipped = Object.fromEntries((r.db.prepare("select url, reason from frontier where scan_id = ? and state = 'skipped'").all(scan.id) as { url: string; reason: string }[]).map((s) => [new URL(s.url).pathname + new URL(s.url).search, s.reason]));
    expect(skipped["/files/events.pdf"]).toBe("not a page");
    expect(paths(r, scan.id, "done").filter((p) => p.startsWith("/events/calendar/"))).toEqual(["/events/calendar/?month=1", "/events/calendar/?month=2", "/events/calendar/?month=3"]);
    expect(skipped["/events/calendar/?month=4"]).toBe("beyond the depth cap");
  });

  it("groups the footer's defect as one issue with an occurrence on every page", () => {
    const issue = r.db.prepare("select i.id, count(o.id) as n, count(distinct o.page_id) as pages from issues i join occurrences o on o.issue_id = i.id where i.site_id = ? and i.check_id = 'link-name' group by i.id").all(r.siteId) as { n: number; pages: number }[];
    expect(issue).toHaveLength(1);
    expect(issue[0]!.pages).toBe(lastScan(r).pages_done);
  });

  it("a small site takes well under a minute", () => {
    // 14 pages, three at a time.
    expect(seconds).toBeLessThan(60);
  });

  it("reports one score, from the completed scan, and the status says when", () => {
    const score = siteScore(r.db, r.siteId);
    expect(score.score).not.toBeNull();
    expect(score.pagesIncluded).toBe(lastScan(r).pages_done);
    const status = siteStatus(r.db, r.siteId);
    expect(status.current).toBeNull();
    expect(status.lastScan).toMatchObject({ scanId: lastScan(r).id, type: "full" });
  });

  it("an incremental scan with nothing changed scans no page", async () => {
    const before = lastScan(r);
    const full = r.events.filter((e) => e.event === "page" && e.scanId === before.id).length;
    requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
    const started = performance.now();
    await r.worker().drain();
    const took = (performance.now() - started) / 1000;
    const scan = lastScan(r);
    expect(scan).toMatchObject({ type: "incremental", state: "completed", pages_done: 0 });
    expect(r.events.filter((e) => e.event === "page" && e.scanId === scan.id)).toHaveLength(0);
    expect(paths(r, scan.id, "skipped").filter((p) => PUBLIC_PAGES.includes(p))).toHaveLength(PUBLIC_PAGES.length);
    expect(openByPage(r.db, r.siteId)).toMatchObject(want()); // nothing was "fixed" by not looking
    expect(siteScore(r.db, r.siteId).pagesIncluded).toBe(full);
    r.events.push({ event: "measured", what: "incremental-unchanged-seconds", took, fullSeconds: seconds });
  });

  it("after one page is edited, an incremental scan rescans that page only and records the fix", async () => {
    r.demo.fixed.add("/ image-alt");
    requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
    await r.worker().drain();
    const scan = lastScan(r);
    expect(scan).toMatchObject({ type: "incremental", state: "completed", pages_done: 1 });
    expect(paths(r, scan.id, "done")).toEqual(["/"]);
    const found = openByPage(r.db, r.siteId);
    expect(found["/ image-alt"]).toBeUndefined();
    expect(found["/news/2026-winter-hours/ image-alt"]).toBe(2);
    const fixed = r.db.prepare("select count(*) as n from occurrences o join issues i on i.id = o.issue_id where i.check_id = 'image-alt' and o.state = 'fixed' and o.fixed_scan = ?").get(scan.id) as { n: number };
    expect(fixed.n).toBe(1);
  });

  it("a page that is the same but whose newest result is from a cancelled scan is read again", async () => {
    // As a scan that read the page after an edit, and was then cancelled, leaves it: its result does not count.
    const page = r.db.prepare("select id, latest_scanned_result_id as result from pages where site_id = ? and url like '%/news/2026-winter-hours/'").get(r.siteId) as { id: number; result: number };
    const cut = Number(r.db.prepare("insert into scans (site_id, type, trigger, state, versions, engine_versions, rule_map_version, formula_version, started_at) select site_id, type, trigger, 'cancelled', versions, engine_versions, rule_map_version, formula_version, started_at from scans order by id desc limit 1").run().lastInsertRowid);
    const at = Number(r.db.prepare("insert into page_results (page_id, scan_id, pairs, passed, failed, needs_review, not_applicable, comparison, created_at) select page_id, ?, pairs, passed, failed, needs_review, not_applicable, comparison, created_at from page_results where id = ?").run(cut, page.result).lastInsertRowid);
    r.db.prepare("update pages set latest_scanned_result_id = ? where id = ?").run(at, page.id);
    requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
    await r.worker().drain();
    expect(paths(r, lastScan(r).id, "done")).toEqual(["/news/2026-winter-hours/"]);
  });

  it("a page that is the same but leads to other third-party content than before is read again", async () => {
    // As if its last result had led to a map: what the page leads to is not the same any more.
    const page = r.db.prepare("select id, latest_scanned_result_id as result from pages where site_id = ? and url like '%/news/2026-winter-hours/'").get(r.siteId) as { id: number; result: number };
    r.db.prepare("insert into elsewhere (id, site_id, url) values (77, ?, 'https://storymaps.arcgis.com/stories/gone')").run(r.siteId);
    r.db.prepare("update page_results set third_party = '[[77,1]]' where id = ?").run(page.result);
    requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
    await r.worker().drain();
    expect(paths(r, lastScan(r).id, "done")).toEqual(["/news/2026-winter-hours/"]);
    expect(siteScore(r.db, r.siteId).held).toBeNull();
  });

  it("scanning an issue's pages again, after a fix, marks it fixed, moves the score and keeps the new score in the history", async () => {
    const issue = r.db.prepare("select id from issues where site_id = ? and check_id = 'image-alt' and state = 'open'").get(r.siteId) as { id: number };
    // The home page's was fixed above: only the page it is still open on is read again.
    const pages = issueRescanPages(r.db, issue.id)!;
    expect(pages.urls.map((url) => new URL(url).pathname)).toEqual(["/news/2026-winter-hours/"]);
    const before = siteScore(r.db, r.siteId);
    const history = () => r.db.prepare("select scan_id, cause, score, failed from score_history where site_id = ? order by id desc limit 1").get(r.siteId) as { scan_id: number | null; cause: string; score: number; failed: number };

    r.demo.fixed.add("/news/2026-winter-hours/ image-alt");
    requestScan(r.db, r.siteId, { type: "urls", trigger: "user", by: "test", urls: pages.urls });
    await r.worker().drain();
    const scan = lastScan(r);
    expect(scan).toMatchObject({ type: "urls", state: "completed", pages_done: 1 });
    expect(openByPage(r.db, r.siteId)["/news/2026-winter-hours/ image-alt"]).toBeUndefined();
    expect((r.db.prepare("select state from issues where id = ?").get(issue.id) as { state: string }).state).toBe("fixed");
    const after = siteScore(r.db, r.siteId);
    expect(after.failed).toBe(before.failed - 1);
    expect(after.score!).toBeGreaterThan(before.score!);
    expect(after.pagesIncluded).toBe(before.pagesIncluded); // the other pages keep their results
    expect(history()).toMatchObject({ scan_id: scan.id, cause: "scan", score: after.score, failed: after.failed });
    expect(issueRescanPages(r.db, issue.id)!.urls).toEqual([]);

    // And the other way: the defect comes back, the same button's scan lowers the score again.
    r.demo.fixed.delete("/news/2026-winter-hours/ image-alt");
    requestScan(r.db, r.siteId, { type: "urls", trigger: "user", by: "test", urls: pages.urls });
    await r.worker().drain();
    expect(siteScore(r.db, r.siteId).score).toBe(before.score);
    expect(history()).toMatchObject({ scan_id: lastScan(r).id, cause: "scan", score: before.score });
    expect(issueRescanPages(r.db, issue.id)!.urls).toEqual(pages.urls);
  });

  it("a page taken down is recorded as gone at the next full scan, not as fixed", async () => {
    r.demo.removed.add("/catalog/");
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    const scan = lastScan(r);
    expect(scan.state).toBe("completed");
    // The sitemap no longer lists it and nothing… the navigation still links
    // to it; either way it is visited because the site is known to have had it.
    const occurrence = r.db.prepare("select o.state from occurrences o join pages p on p.id = o.page_id join issues i on i.id = o.issue_id where p.url like '%/catalog/' and i.check_id = 'form-label'").get() as { state: string };
    expect(occurrence.state).toBe("page-gone");
    expect(JSON.parse(scan.status_counts).gone).toBe(1);
  });

  it("a page on record under both spellings is scanned once, and the second copy is retired", async () => {
    // As an earlier version left it: "/hours" on record beside "/hours/", and never read.
    const twin = `${r.demo.origin}/hours`;
    r.db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status) values (?, ?, '2026-01-01', '2026-01-01', 'failed')").run(r.siteId, twin);
    const pageId = (r.db.prepare("select id from pages where url = ?").get(twin) as { id: number }).id;
    r.db.prepare("insert into page_attempts (scan_id, page_id, status, reason, timing, network, attempts, created_at) values (?, ?, 'failed', 'network: net::ERR_TIMED_OUT', '{}', '{}', 1, '2026-01-01')").run(lastScan(r).id, pageId);
    expect(siteScore(r.db, r.siteId)).toMatchObject({ provisional: true, pagesNotRead: 1 });

    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    const scan = lastScan(r);
    expect(scan.state).toBe("completed");
    // Never requested: the scan visited "/hours/" and set the other spelling aside.
    expect(r.events.filter((e) => e.event === "page" && e.scanId === scan.id && e.url === twin)).toHaveLength(0);
    const attempt = r.db.prepare("select status, reason from page_attempts where scan_id = ? and page_id = ?").get(scan.id, pageId) as { status: string; reason: string };
    expect(attempt).toEqual({ status: "skipped", reason: `the same page, with or without a trailing slash, as ${twin}/` });
    // Retired, so it is no longer a page the score is waiting for, and not counted among the scan's pages.
    expect(siteScore(r.db, r.siteId)).toMatchObject({ provisional: false, pagesNotRead: 0 });
    expect(scan.pages_done).toBe(r.events.filter((e) => e.event === "page" && e.scanId === scan.id).length);
    expect(JSON.parse((r.db.prepare("select note from scans where id = ?").get(scan.id) as { note: string }).note).join(" ")).toMatch(/1 address was set aside as a second spelling/);
  });

  it("a stored http copy of an https page is retired once the page itself was read", async () => {
    // The demo site is http only, so the copy and its note are put in place by hand.
    const copy = `${r.demo.origin}/http-copy`;
    r.db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status) values (?, ?, '2026-01-01', '2026-01-01', 'failed')").run(r.siteId, copy);
    const pageId = (r.db.prepare("select id from pages where url = ?").get(copy) as { id: number }).id;
    // The scan's row is made when the worker takes the request up: noted then.
    r.db.exec(`create trigger note_copy after insert on scans begin insert into frontier (scan_id, url, source, state, reason) values (new.id, '${copy}', 'known', 'skipped', 'the same page, by its http address, as ${r.demo.origin}/hours/'); end`);
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    r.db.exec("drop trigger note_copy");
    const { id, state } = lastScan(r);
    expect(state).toBe("completed");
    expect(r.db.prepare("select status, reason from page_attempts where scan_id = ? and page_id = ?").get(id, pageId)).toEqual({ status: "skipped", reason: `the same page, by its http address, as ${r.demo.origin}/hours/` });
  });

  it("a page the settings leave out after it was read drops out of the score, and is not called fixed", async () => {
    const scope = (exclude: string[]) => r.db.prepare("update sites set scope = ? where id = ?").run(JSON.stringify({ include: [], exclude }), r.siteId);
    const scan = async (type: "full" | "incremental") => {
      requestScan(r.db, r.siteId, { type, trigger: "user", by: "test" });
      await r.worker().drain();
      return lastScan(r);
    };
    // The page with the most open findings.
    const page = r.db.prepare("select p.id, p.url, count(*) as open from occurrences o join pages p on p.id = o.page_id where p.site_id = ? and o.state = 'open' group by p.id order by open desc limit 1").get(r.siteId) as { id: number; url: string; open: number };
    const states = () => Object.fromEntries((r.db.prepare("select state, count(*) as n from occurrences where page_id = ? group by state").all(page.id) as { state: string; n: number }[]).map((s) => [s.state, s.n]));
    const before = siteScore(r.db, r.siteId);
    const gone = states()["page-gone"] ?? 0;
    const fixed = states().fixed ?? 0;

    scope([new URL(page.url).pathname]);
    expect(siteScore(r.db, r.siteId)).toEqual(before); // the score moves with a scan, never with a setting alone
    const left = await scan("incremental");
    expect(left.state).toBe("completed");
    expect(r.events.filter((e) => e.event === "page" && e.scanId === left.id && e.url === page.url)).toHaveLength(0);
    expect(r.db.prepare("select status, reason from page_attempts where scan_id = ? and page_id = ?").get(left.id, page.id)).toEqual({ status: "skipped", reason: "excluded by the site's scope" });
    const after = siteScore(r.db, r.siteId);
    expect(after.pagesIncluded).toBe(before.pagesIncluded - 1);
    expect(after.failed).toBeLessThan(before.failed);
    expect(after.pagesNotRead).toBe(before.pagesNotRead);
    expect(states().open).toBeUndefined();
    expect(states()["page-gone"]).toBe(gone + page.open);
    expect(states().fixed ?? 0).toBe(fixed);

    // Once only; and back among the site's pages, it is read again and counts again.
    const again = await scan("incremental");
    expect(r.db.prepare("select 1 from page_attempts where scan_id = ? and page_id = ?").get(again.id, page.id)).toBeUndefined();
    scope([]);
    await scan("full");
    expect(siteScore(r.db, r.siteId)).toMatchObject({ pagesIncluded: before.pagesIncluded, passed: before.passed, failed: before.failed });
    expect(states().open).toBe(page.open);
  });
});

describe("without a sitemap", { timeout: 180_000 }, () => {
  it("finds every page by following links from the base page", async () => {
    const r = await rig({ noSitemap: true });
    try {
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      await r.worker().drain();
      const scan = lastScan(r);
      expect(scan.state).toBe("completed");
      const done = paths(r, scan.id, "done");
      for (const page of PUBLIC_PAGES) expect(done).toContain(page);
      expect(JSON.parse(scan.note)).toContain("no sitemap pages were found; the scan follows links from the base page");
      const found = openByPage(r.db, r.siteId);
      for (const [key, count] of Object.entries(want())) expect(found[key], key).toBe(count);
    } finally {
      await r.close();
    }
  });
});

describe("a site that blocks the scanner", { timeout: 180_000 }, () => {
  it("is never scored; the scan pauses and alerts, and carries on when resumed", async () => {
    const r = await rig({ blocking: { on: true } });
    try {
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      await r.worker({ blockedAfter: 4, concurrency: 2 }).drain();
      let scan = lastScan(r);
      expect(scan.state).toBe("paused");
      const counts = JSON.parse(scan.status_counts) as Record<string, number>;
      expect(counts.blocked).toBeGreaterThanOrEqual(4);
      expect(counts.scanned).toBeUndefined();
      expect(String(scanRow(r, scan.id).pause_reason)).toMatch(/were blocked/);
      expect(alerts(r.db, { unseenOnly: true }).map((a) => a.kind)).toEqual(["paused-blocked"]);
      // A challenge page is not a page of the site: no score, no issues.
      expect(siteScore(r.db, r.siteId)).toMatchObject({ score: null, passed: 0, failed: 0 });
      expect(openByPage(r.db, r.siteId)).toEqual({});
      // Paused, it still holds the site: a new request waits.
      requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
      await r.worker().drain();
      expect(lastScan(r).id).toBe(scan.id);
      expect(queuedRequest(r.db, r.siteId)).not.toBeNull();

      // The firewall is opened; an admin resumes. The blocked pages are tried again.
      r.demo.blocking.on = false;
      expect(resumeScan(r.db, scan.id)).toBe(true);
      const worker = r.worker();
      await worker.drain();
      scan = r.db.prepare("select * from scans where id = ?").get(scan.id) as typeof scan;
      expect(scan.state).toBe("completed");
      expect(JSON.parse(scan.status_counts).blocked).toBeUndefined();
      expect(scan.pages_done).toBe(scan.pages_found);
      const found = openByPage(r.db, r.siteId);
      for (const [key, count] of Object.entries(want())) expect(found[key], key).toBe(count);
      // …and the request that waited started by itself afterwards.
      expect(lastScan(r)).toMatchObject({ type: "incremental", state: "completed" });
      expect(queuedRequest(r.db, r.siteId)).toBeNull();
    } finally {
      await r.close();
    }
  });
});

describe("a rescan during a long scan", { timeout: 180_000 }, () => {
  it("is read at once, moves the score, and the long scan still ends right", async () => {
    const r = await rig({ delayMs: 150 });
    try {
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      await r.worker().drain();
      const before = siteScore(r.db, r.siteId).score!;
      requestScan(r.db, r.siteId, { type: "full", trigger: "schedule", by: "schedule" });
      // One page at a time: the rescan has to get past the long scan's pages.
      const worker = r.worker({ concurrency: 1 });
      await worker.tick();
      const long = lastScan(r).id;
      while (Number(scanRow(r, long).pages_done) < 2) await new Promise((resolve) => setTimeout(resolve, 20));
      // The last page of the long scan's list, fixed and asked for now.
      const url = (r.db.prepare("select url from frontier where scan_id = ? and state = 'pending' and url like '%/hours/'").get(long) as { url: string } | undefined)?.url ?? `${r.demo.origin}/hours/`;
      for (const p of planted().filter((p) => p.page === "/hours/")) r.demo.fixed.add(`${p.page} ${p.check}`);
      requestScan(r.db, r.siteId, { type: "urls", urls: [url], trigger: "user", by: "test" });
      await worker.tick();
      const rescan = lastScan(r).id;
      expect(rescan).toBeGreaterThan(long);
      while (scanRow(r, rescan).state !== "completed") await new Promise((resolve) => setTimeout(resolve, 20));
      expect(scanRow(r, long).state).toBe("scanning");
      expect(siteScore(r.db, r.siteId).score!).toBeGreaterThan(before);
      const settled = siteScore(r.db, r.siteId);
      await worker.drain();
      expect(scanRow(r, long).state).toBe("completed");
      expect(siteScore(r.db, r.siteId)).toEqual(settled);
      // For every page, the latest scan to hold it is the one that read it last.
      const order = r.db.prepare("select page_id, scan_id from page_attempts order by created_at, id").all() as { page_id: number; scan_id: number }[];
      const newest = new Map<number, number>();
      for (const row of order) {
        expect(row.scan_id).toBeGreaterThan(newest.get(row.page_id) ?? 0);
        newest.set(row.page_id, row.scan_id);
      }
    } finally {
      await r.close();
    }
  });
});

describe("two scans at once", { timeout: 240_000 }, () => {
  it("holds for full scans, rescans and a resumed scan together, with room for more pages than that; a killed worker's scans take their places again", async () => {
    const r = await rig({ delayMs: 60 });
    try {
      const more = Array.from({ length: 4 }, (_, i) => upsertSite(r.db, { name: `S${i}`, baseUrl: `${r.demo.origin}${["/hours/", "/events/", "/about/", "/branches/"][i]}`, depthCap: 1 }).id);
      const sites = [...new Set([r.siteId, ...more])];
      for (const site of sites) {
        requestScan(r.db, site, { type: "full", trigger: "user", by: "test" });
        requestScan(r.db, site, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
      }
      const asked = sites.length * 2;
      const active = () => (r.db.prepare("select count(*) as n from scans where state in ('discovering', 'scanning', 'finalizing', 'stalled')").get() as { n: number }).n;
      let most = 0;
      const watch = setInterval(() => (most = Math.max(most, active())), 5);
      const first = r.worker({ concurrency: 6, maxScans: 6 });
      await first.tick();
      expect(active()).toBe(2);
      // Stopped in the middle, and another one starts: the two go on, and no third beside them.
      await first.stop();
      const second = r.worker({ concurrency: 6 });
      await second.tick();
      expect(active()).toBeLessThanOrEqual(2);
      await second.drain();
      clearInterval(watch);
      expect(most).toBe(2);
      expect(r.db.prepare("select count(*) as n, count(distinct request_id) as d from scans where state = 'completed'").get()).toEqual({ n: asked, d: asked });
      expect(r.db.prepare("select count(*) as n from scan_requests where state <> 'started'").get()).toEqual({ n: 0 });
    } finally {
      await r.close();
    }
  });
});

describe("a scan that does not end", { timeout: 120_000 }, () => {
  it("gives its place to who waits when its turn is over, and goes on after", async () => {
    const r = await rig({ delayMs: 150 });
    try {
      const other = upsertSite(r.db, { name: "Other", baseUrl: `${r.demo.origin}/hours/`, depthCap: 1 }).id;
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      const worker = r.worker({ maxScans: 1, concurrency: 1, turnMinutes: 0.03 });
      await worker.tick();
      const long = lastScan(r).id;
      requestScan(r.db, other, { type: "full", trigger: "user", by: "test" });
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const run = worker.run(200);
      while (r.db.prepare("select count(*) as n from scans where state = 'completed'").get()!.n !== 2) await new Promise((resolve) => setTimeout(resolve, 100));
      await worker.stop();
      await run;
      const [first, second] = r.db.prepare("select id from scans order by finished_at").all() as { id: number }[];
      expect(first!.id).not.toBe(long);
      expect(second!.id).toBe(long);
      expect(r.events.filter((e) => e.event === "scan-yields").length).toBeGreaterThan(0);
      expect(r.db.prepare("select count(*) as n, count(distinct page_id) as d from page_attempts where scan_id = ?").get(long)).toMatchObject({ n: scanRow(r, long).pages_done, d: scanRow(r, long).pages_done });
    } finally {
      await r.close();
    }
  });

  it("goes on alone when the scanner went down with it, and still gives way when its turn is over", async () => {
    const r = await rig({ delayMs: 150 });
    try {
      const other = upsertSite(r.db, { name: "Other", baseUrl: `${r.demo.origin}/hours/`, depthCap: 1 }).id;
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      const worker = r.worker({ concurrency: 1, turnMinutes: 0.03 });
      await worker.tick();
      const long = lastScan(r).id;
      r.db.prepare("update scans set beside = 9 where id = ?").run(long);
      requestScan(r.db, other, { type: "full", trigger: "user", by: "test" });
      await worker.tick();
      expect(r.db.prepare("select count(*) as n from scans").get()!.n).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const run = worker.run(200);
      while (r.db.prepare("select count(*) as n from scans where state = 'completed'").get()!.n !== 2) await new Promise((resolve) => setTimeout(resolve, 100));
      await worker.stop();
      await run;
      expect((r.db.prepare("select id from scans order by finished_at limit 1").get() as { id: number }).id).not.toBe(long);
    } finally {
      await r.close();
    }
  });

  it("gives way as well when the other place is kept empty for one that goes on alone", async () => {
    const r = await rig({ delayMs: 400 });
    try {
      const other = upsertSite(r.db, { name: "Other", baseUrl: `${r.demo.origin}/hours/`, depthCap: 1 }).id;
      requestScan(r.db, other, { type: "full", trigger: "user", by: "test" });
      const first = r.worker({ concurrency: 1 });
      await first.tick();
      await first.stop();
      const alone = (r.db.prepare("select max(id) as id from scans").get() as { id: number }).id;
      const worker = r.worker({ concurrency: 1, turnMinutes: 0.02 });
      r.db.prepare("update scans set state = 'paused' where id = ?").run(alone);
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      await worker.tick();
      const long = lastScan(r).id;
      expect(long).not.toBe(alone);
      // It gave its place up earlier and waits to go on, alone.
      r.db.prepare("update scans set state = 'queued', beside = 9, waits_since = ? where id = ?").run(new Date().toISOString(), alone);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await worker.tick();
      expect(r.events.filter((e) => e.event === "scan-yields").map((e) => e.scanId)).toEqual([long]);
    } finally {
      await r.close();
    }
  });

  it("is paused, with an alert, when page after page uses up its time", async () => {
    const r = await rig();
    try {
      const urls = Array.from({ length: 30 }, (_, n) => `${r.demo.origin}/hours/?day=${n}`);
      requestScan(r.db, r.siteId, { type: "urls", urls, trigger: "user", by: "test" });
      await r.worker({ scan: { limits: { ...LIMITS, pageMs: 1 } } }).drain();
      expect(lastScan(r).state).toBe("paused");
      expect(alerts(r.db, { unseenOnly: true }).map((a) => a.kind)).toEqual(["paused-slow"]);
      expect(lastScan(r).pages_done).toBeLessThan(15);
    } finally {
      await r.close();
    }
  });
});

describe("page slots", () => {
  it("give a page someone is waiting for the next free place, ahead of a long scan's", async () => {
    const slots = new Slots(1);
    const order: string[] = [];
    await slots.take();
    const all = [slots.take().then(() => order.push("long 1")), slots.take().then(() => order.push("long 2")), slots.take(true).then(() => order.push("rescan"))];
    for (const one of [0, 1, 2]) {
      slots.give();
      await new Promise((resolve) => setTimeout(resolve, one));
    }
    await Promise.all(all);
    expect(order).toEqual(["rescan", "long 1", "long 2"]);
  });
});

describe("cancelling", { timeout: 180_000 }, () => {
  it("stops a running scan; its results never reach the score", async () => {
    const r = await rig({ delayMs: 150 });
    try {
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      const worker = r.worker({ concurrency: 1 });
      await worker.tick();
      for (;;) {
        const scan = lastScan(r);
        if (scan.pages_done >= 2) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const mid = siteStatus(r.db, r.siteId);
      expect(mid.current).toMatchObject({ state: "scanning" });
      expect(siteScore(r.db, r.siteId).score).toBeNull(); // the score does not move mid-scan
      expect(cancelScan(r.db, lastScan(r).id)).toBe(true);
      await worker.drain();
      const scan = lastScan(r);
      expect(scan.state).toBe("cancelled");
      expect(scan.pages_done).toBeGreaterThanOrEqual(2);
      expect(scan.pages_done).toBeLessThan(PUBLIC_PAGES.length);
      // Kept for viewing…
      expect((r.db.prepare("select count(*) as n from page_results where scan_id = ?").get(scan.id) as { n: number }).n).toBeGreaterThanOrEqual(2);
      // …and never part of the score.
      expect(siteScore(r.db, r.siteId)).toMatchObject({ score: null, why: "nothing scanned yet" });
    } finally {
      await r.close();
    }
  });
});

describe("when the scanner's own proxy is unreachable", { timeout: 120_000 }, () => {
  let r: Rig;
  beforeAll(async () => {
    r = await rig();
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    // A proxy address nothing listens on: every page load fails before it reaches the site.
    await r.worker({ browser: { sandbox: false, proxy: "http://127.0.0.1:9" }, proxyRetries: 2, proxyRetryWaitMs: 20 }).drain();
  }, 120_000);
  afterAll(() => r.close());

  it("each page is put back and tried again before it is recorded as failed", () => {
    const tries = r.events.filter((e) => e.event === "proxy-unreachable");
    expect(tries.length).toBeGreaterThan(0);
    const first = tries[0]!.url as string;
    expect(tries.filter((e) => e.url === first).map((e) => e.tries)).toEqual([1, 2]);
    const scan = lastScan(r);
    expect((r.db.prepare("select count(*) as n from page_attempts where scan_id = ? and status = 'scanned'").get(scan.id) as { n: number }).n).toBe(0);
    // Nothing was read, so nothing is scored.
    expect(siteScore(r.db, r.siteId).score).toBeNull();
  });
});
