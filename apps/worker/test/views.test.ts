import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSite,
  criteriaTable,
  deleteSite,
  engineDetail,
  engineFigures,
  exportCriteria,
  exportIssueReport,
  exportPageReport,
  exportScan,
  exportScans,
  exportIssues,
  exportOccurrences,
  exportPages,
  exportReport,
  exportReportAll,
  exportReview,
  alsoShown,
  issueShown,
  issuePages,
  getSpotCheck,
  issueDetail,
  issueGroups,
  issueList,
  markIssue,
  instanceCounts,
  pageDetail,
  pageList,
  pointsGained,
  publicSitePage,
  publicSummary,
  requestScan,
  requestSpotCheck,
  requestPageCheck,
  recentPageChecks,
  recentSpotChecks,
  PAGE_CHECKS_PER_HOUR,
  SPOT_CHECKS_AT_ONCE,
  reviewGroups,
  reviewList,
  scanDetail,
  scanList,
  scoreHistory,
  setPageAside,
  setVerdict,
  siteEvidence,
  siteOverview,
  siteRecord,
  siteScore,
  siteSummaries,
  updateSite,
  whyNotCounted,
} from "@a11yblick/db";
import { loadRuleMap, scoredCriteria } from "@a11yblick/scan-core";
import type { SpotResult } from "../src/spot-check.ts";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// The screens' data, read from a real scan of the demo site.

let r: Rig;
beforeAll(async () => {
  r = await rig();
  requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
  await r.worker().drain();
}, 120_000);
afterAll(() => r.close());

const text = (lines: Iterable<string>) => [...lines].join("");

describe("the overview and the one score", () => {
  it("shows siteScore's number, and breakdowns that add up to it", () => {
    const score = siteScore(r.db, r.siteId);
    const overview = siteOverview(r.db, r.siteId);
    expect(overview.score.score).toBe(score.score);
    expect(overview.levels.A.passed + overview.levels.AA.passed).toBe(score.passed);
    expect(overview.levels.A.failed + overview.levels.AA.failed).toBe(score.failed);
    expect(overview.levels.A.waiting + overview.levels.AA.waiting).toBe(score.waiting);
    expect(pointsGained(r.db, r.siteId).score).toBe(score.score);
    expect(overview.score.pagesIncluded).toBe(14);
    expect(overview.versions?.engines).toMatch(/^alfa .* \/ axe /);
    expect(overview.notTestable.length).toBeGreaterThan(5);
    expect(Object.values(overview.agreement).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it("lists the site with its score, open issues by owner and a trend point", () => {
    const [site] = siteSummaries(r.db, null);
    expect(site).toMatchObject({ name: "Harbor County Library", score: siteScore(r.db, r.siteId).score, pagesIncluded: 14 });
    expect(site!.openIssues.content + site!.openIssues.code + site!.openIssues.other).toBe(issueList(r.db, r.siteId).total);
    // What is affected, not how many groups it was sorted into: pages and elements, each once.
    const rows = r.db.prepare("select o.page_id, i.check_id, i.owner from occurrences o join issues i on i.id = o.issue_id where i.site_id = ? and i.scored = 1 and i.state = 'open' and o.state = 'open'").all(r.siteId) as { page_id: number; check_id: string; owner: string }[];
    expect(site!.failing).toEqual({ pages: new Set(rows.map((o) => o.page_id)).size, elements: rows.length, groups: issueList(r.db, r.siteId).total, problems: new Set(rows.map((o) => o.check_id)).size, content: rows.filter((o) => o.owner === "likely content").length, code: rows.filter((o) => o.owner === "likely code").length, other: rows.filter((o) => !["likely content", "likely code"].includes(o.owner)).length, thirdParty: { pages: 0, elements: 0, from: [], elsewhere: { waiting: 0, passed: 0, clear: 0, failing: 0, notScanned: 0, first: [] } }, fixed: { pages: 0, elements: 0, groups: 0, notReported: 0 } });
    expect(siteOverview(r.db, r.siteId).failing).toEqual(site!.failing);
    expect(site!.failing.pages).toBe(14); // the footer's defect alone is on every page
    expect(site!.failing.elements).toBeGreaterThan(issueList(r.db, r.siteId).total);
    expect(site!.trend).toEqual([{ at: expect.any(String), score: siteScore(r.db, r.siteId).score }]);
    expect(siteSummaries(r.db, [])).toEqual([]);
    expect(siteSummaries(r.db, [r.siteId])).toHaveLength(1);
  });

  it("says what has been fixed, by element, page and group, and never more than was", () => {
    const issue = issueList(r.db, r.siteId).all.find((i) => i.pages > 2)!;
    const spots = r.db.prepare("select id, page_id from occurrences where issue_id = ? and state = 'open' order by page_id").all(issue.id) as { id: number; page_id: number }[];
    const before = siteOverview(r.db, r.siteId).failing;
    const set = (id: number, state: string) => r.db.prepare("update occurrences set state = ? where id = ?").run(state, id);
    set(spots[0]!.id, "fixed");
    let now = siteOverview(r.db, r.siteId).failing;
    expect(now.elements).toBe(before.elements - 1);
    expect(now.fixed).toMatchObject({ elements: 1, groups: 0 });
    expect(issueList(r.db, r.siteId).all.find((i) => i.id === issue.id)).toMatchObject({ pages: issue.pages - 1, fixedOccurrences: 1, fixedPages: 1 });
    // A page is cleared only when nothing scored is left on it.
    const others = (page: number) => (r.db.prepare("select count(*) as n from occurrences o join issues i on i.id = o.issue_id where o.page_id = ? and o.state = 'open' and i.state = 'open' and i.scored = 1").get(page) as { n: number }).n;
    expect(now.fixed.pages).toBe(others(spots[0]!.page_id) ? 0 : 1);
    // Rewritten and still wrong: the same problem is open on that page under another issue, so it is not said to be fixed.
    const copy = Number(r.db.prepare("insert into issues (site_id, fingerprint, check_id, criteria, scored, state, first_seen_scan, last_seen_scan) select site_id, 'rewritten', check_id, criteria, scored, 'open', first_seen_scan, last_seen_scan from issues where id = ?").run(issue.id).lastInsertRowid);
    r.db.prepare("insert into occurrences (issue_id, page_id, node_path, found_by, agreement, criteria, state, first_seen_scan, last_seen_scan) select ?, page_id, node_path, found_by, agreement, criteria, 'open', first_seen_scan, last_seen_scan from occurrences where id = ?").run(copy, spots[0]!.id);
    expect(siteOverview(r.db, r.siteId).failing.fixed).toEqual({ pages: 0, elements: 0, groups: 0, notReported: 0 });
    r.db.prepare("delete from occurrences where issue_id = ?").run(copy);
    r.db.prepare("delete from issues where id = ?").run(copy);
    // Every element of it fixed: one group finished.
    for (const s of spots) set(s.id, "fixed");
    r.db.prepare("update issues set state = 'fixed' where id = ?").run(issue.id);
    now = siteOverview(r.db, r.siteId).failing;
    expect(now.fixed).toMatchObject({ elements: spots.length, groups: 1 });
    expect(now.groups).toBe(before.groups - 1);
    for (const s of spots) set(s.id, "open");
    r.db.prepare("update issues set state = 'open' where id = ?").run(issue.id);
    expect(siteOverview(r.db, r.siteId).failing).toEqual(before);
  });

  it("puts the footer defect first: one issue, on every page", () => {
    const { fixFirst } = siteOverview(r.db, r.siteId);
    expect(fixFirst[0]).toMatchObject({ check: "link-name", owner: "likely code" });
    expect(fixFirst[0]!.pages).toBeGreaterThanOrEqual(10);
    expect(fixFirst[0]!.alone).toBeGreaterThan(0);
    // A link's name is usually an editor's to fix; the same one in the same
    // place on every page is the template's.
    expect(issueList(r.db, r.siteId, { owner: "content" }).rows.some((row) => row.check === "image-alt")).toBe(true);
  });
});

describe("points gained", () => {
  it("is what the score really gains: setting the issue aside moves the score by that much, and the step is in the history", () => {
    const before = siteScore(r.db, r.siteId).score!;
    const top = siteOverview(r.db, r.siteId).fixFirst[0]!;
    const history = scoreHistory(r.db, r.siteId).length;
    markIssue(r.db, top.issueId, "false-positive", "test: checking the simulation", "ada@example.org");
    const after = siteScore(r.db, r.siteId);
    expect(Math.round((after.score! - before) * 10) / 10).toBe(top.alone);
    expect(after.falsePositives).toBeGreaterThan(0);
    const steps = scoreHistory(r.db, r.siteId);
    expect(steps).toHaveLength(history + 1);
    expect(steps.at(-1)).toMatchObject({ cause: "review", score: after.score });
    expect(steps.at(-1)!.note).toMatch(/marked a false positive by ada@example.org/);
    expect(siteOverview(r.db, r.siteId).falsePositiveIssues).toBe(1);
    expect(issueDetail(r.db, top.issueId)).toMatchObject({ state: "false-positive", decidedBy: "ada@example.org" });

    markIssue(r.db, top.issueId, "open", "", "ada@example.org");
    expect(siteScore(r.db, r.siteId).score).toBe(before);
    expect(scoreHistory(r.db, r.siteId).at(-1)).toMatchObject({ cause: "review", score: before });
  });

  it("an acknowledged issue stays in the score", () => {
    const before = siteScore(r.db, r.siteId).score;
    const issue = issueList(r.db, r.siteId).rows[0]!;
    const history = scoreHistory(r.db, r.siteId).length;
    markIssue(r.db, issue.id, "acknowledged", "known; fix planned", "ada@example.org");
    expect(siteScore(r.db, r.siteId).score).toBe(before);
    expect(scoreHistory(r.db, r.siteId)).toHaveLength(history);
    markIssue(r.db, issue.id, "open", "");
  });
});

describe("tables", () => {
  it("success criteria: every A and AA criterion, with a status", () => {
    const table = criteriaTable(r.db, r.siteId);
    expect(table).toHaveLength(scoredCriteria(loadRuleMap()).length);
    expect(table.find((row) => row.id === "1.1.1")).toMatchObject({ status: "failing", level: "A" });
    expect(table.find((row) => row.id === "1.1.1")!.pagesFailing).toBeGreaterThanOrEqual(2);
    expect(table.find((row) => row.id === "1.1.1")!.understanding).toBe("https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html");
    expect(table.some((row) => row.status === "not testable automatically")).toBe(true);
    expect(table.find((row) => row.id === "4.1.1")).toBeUndefined();
  });

  it("issues: filter, sort and page on the server", () => {
    const all = issueList(r.db, r.siteId);
    expect(all.total).toBeGreaterThanOrEqual(8);
    expect(all.rows.map((row) => row.pointsAlone)).toEqual([...all.rows.map((row) => row.pointsAlone)].sort((a, b) => b - a));
    const images = issueList(r.db, r.siteId, { criterion: "1.1.1" });
    expect(images.total).toBeGreaterThan(0);
    expect(images.rows.every((row) => row.criteria.includes("1.1.1"))).toBe(true);
    expect(issueList(r.db, r.siteId, { owner: "code" }).rows.every((row) => row.owner === "likely code")).toBe(true);
    expect(issueList(r.db, r.siteId, { state: "fixed" }).total).toBe(0);
    expect(issueList(r.db, r.siteId, { limit: 2, offset: 1 }).rows.map((row) => row.id)).toEqual(all.rows.slice(1, 3).map((row) => row.id));
    expect(issueList(r.db, r.siteId, { q: "link" }).rows.every((row) => /link/i.test(row.title + row.check))).toBe(true);
    const byTitle = issueList(r.db, r.siteId, { sort: "title" }).rows.map((row) => row.title);
    expect(byTitle).toEqual([...byTitle].sort((a, b) => a.localeCompare(b)));
    // Engine filter: each row was reported by that engine somewhere.
    for (const engine of ["both", "alfa", "axe"] as const) expect(issueList(r.db, r.siteId, { engine }).total).toBeLessThanOrEqual(all.total);
  });

  it("an issue: what is wrong, how to fix it, where it is", () => {
    const row = issueList(r.db, r.siteId, { q: "image-alt" }).rows[0]!;
    const detail = issueDetail(r.db, row.id)!;
    expect(detail.help.wrong).toMatch(/text alternative/);
    expect(detail.help.url).toMatch(/^https:\/\/www\.w3\.org\/WAI\/standards-guidelines\/act\/rules\//);
    expect(detail.criteriaInfo[0]).toMatchObject({ id: "1.1.1", level: "A" });
    expect(detail.occurrenceRows.length).toBe(detail.occurrencesTotal);
    expect(detail.occurrenceRows[0]!.snippet).toMatch(/<img/);
    // Each engine's own reason is kept with the element, and nothing is fixed yet.
    for (const o of detail.occurrenceRows) {
      expect(o.notes.length).toBeGreaterThan(0);
      for (const note of o.notes.filter((n) => n.outcome === "failed")) expect(note.message).toMatch(/\w/);
      for (const engine of o.foundBy) expect(o.notes.some((n) => n.engine === engine)).toBe(true);
    }
    expect(detail.fixed).toBeNull();
    expect(detail.rules.length).toBeGreaterThan(0);
    // Both engines' own rules for the check, each with the engine's page for it, and no rule of one filed under the other.
    for (const rule of detail.engineRules.alfa) expect(rule.url).toBe(`https://alfa.siteimprove.com/rules/${rule.id}`);
    for (const rule of detail.engineRules.axe) expect(rule.url).toMatch(new RegExp(`^https://dequeuniversity\\.com/rules/axe/\\d+\\.\\d+/${rule.id}$`));
    expect([...detail.engineRules.alfa.map((x) => `alfa:${x.id}`), ...detail.engineRules.axe.map((x) => `axe:${x.id}`)].sort()).toEqual([...detail.rules].sort());
    expect(issueDetail(r.db, 999_999)).toBeNull();
  });

  it("pages, and one page with both engines side by side", () => {
    const pages = pageList(r.db, r.siteId, { sort: "url" });
    expect(pages.total).toBeGreaterThanOrEqual(14);
    expect(pages.rows.filter((row) => row.included)).toHaveLength(14);
    const hours = pages.all.find((row) => new URL(row.url).pathname === "/hours/")!;
    expect(hours).toMatchObject({ status: "scanned", openIssues: 2 });
    const detail = pageDetail(r.db, hours.id)!;
    expect(detail.findings.filter((f) => f.scored).map((f) => f.check).sort()).toEqual(["color-contrast", "link-name"]);
    // Only what is about WCAG 2.1 A or AA is shown, unless the site asks for more; then it is marked as not counting.
    expect(detail.findings.every((f) => f.scored)).toBe(true);
    const levels = new Map(criteriaTable(r.db, r.siteId).map((c) => [c.id, c.level]));
    expect((detail.comparison as { criterion: string }[]).filter((c) => !levels.has(c.criterion))).toEqual([]);
    updateSite(r.db, r.siteId, { alsoShow: ["aaa", "other"] });
    expect(pageDetail(r.db, hours.id)!.findings.some((f) => !f.scored)).toBe(true);
    updateSite(r.db, r.siteId, { alsoShow: [] });
    expect(detail.history).toHaveLength(1);
    expect(detail.comparison.length).toBeGreaterThan(0);
    expect(detail.comparison[0]).toHaveProperty("alfa");
    expect(detail.comparison[0]).toHaveProperty("axe");
    expect(detail.criteria.some((c) => c.outcome === "failed")).toBe(true);
    expect(pageList(r.db, r.siteId, { q: "/hours/" }).total).toBe(1);
  });

  it("scans, and the pages of one scan", () => {
    const scans = scanList(r.db, r.siteId);
    expect(scans.rows).toHaveLength(1);
    expect(scans.rows[0]).toMatchObject({ type: "full", state: "completed", score: scoreHistory(r.db, r.siteId)[0]!.score });
    const detail = scanDetail(r.db, scans.rows[0]!.id)!;
    expect(detail.total).toBeGreaterThanOrEqual(14);
    expect(scanDetail(r.db, scans.rows[0]!.id, { status: "scanned" })!.total).toBe(14);
  });

  it("a page no scan could read can be set aside by an admin, and put back: it leaves the count, and the score says so", () => {
    const before = siteScore(r.db, r.siteId);
    const scan = scanList(r.db, r.siteId).rows[0]!.id;
    const url = `${r.demo.origin}/will-not-load/`;
    r.db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, ?, ?, ?)").run(r.siteId, url, "2026-01-01", "2026-01-01");
    const pageId = (r.db.prepare("select id from pages where url = ?").get(url) as { id: number }).id;
    r.db.prepare("insert into page_attempts (scan_id, page_id, status, reason, timing, network, attempts, created_at) values (?, ?, 'failed', 'network: net::ERR_TIMED_OUT', '{}', '{}', 1, '2026-01-01')").run(scan, pageId);
    expect(siteScore(r.db, r.siteId)).toMatchObject({ provisional: true, pagesNotRead: 1, pagesSetAside: 0 });
    const history = scoreHistory(r.db, r.siteId).length;

    expect(() => setPageAside(r.db, pageId, true, "  ", "ada@example.org")).toThrow(/reason/);
    setPageAside(r.db, pageId, true, "The vendor's calendar times out; ticket 4411.", "ada@example.org");
    const aside = siteScore(r.db, r.siteId);
    // Not waited for any more, and never passed off as read: counted, and said.
    expect(aside).toMatchObject({ score: before.score, passed: before.passed, failed: before.failed, pagesIncluded: before.pagesIncluded, provisional: false, pagesNotRead: 0, pagesSetAside: 1 });
    expect(aside.why).toMatch(/^1 page was set aside by an admin/);
    expect(pageList(r.db, r.siteId, { status: "unread" }).rows).toEqual([]);
    const listed = pageList(r.db, r.siteId, { status: "set-aside" }).rows;
    expect(listed.map((p) => p.url)).toEqual([url]);
    expect(listed[0]!.setAside).toMatchObject({ by: "ada@example.org", reason: "The vendor's calendar times out; ticket 4411." });
    expect(listed[0]!.included).toBe(false);
    expect(siteOverview(r.db, r.siteId).score.excluded).toContainEqual({ status: "set-aside", pages: 1 });
    expect(siteSummaries(r.db, null).find((s) => s.id === r.siteId)).toMatchObject({ provisional: false, pagesSetAside: 1 });
    // The step is in the score's history, with who and why.
    const points = scoreHistory(r.db, r.siteId);
    expect(points).toHaveLength(history + 1);
    expect(points.at(-1)).toMatchObject({ cause: "review", score: before.score });
    expect(points.at(-1)!.note).toMatch(/will-not-load\/ set aside by ada@example\.org: The vendor/);

    // Put back: a page of the site again, and the score waits for it again.
    setPageAside(r.db, pageId, false, "", "ada@example.org");
    expect(siteScore(r.db, r.siteId)).toMatchObject({ provisional: true, pagesNotRead: 1, pagesSetAside: 0 });
    expect(pageList(r.db, r.siteId, { status: "set-aside" }).rows).toEqual([]);

    // A page that was read has a result, and cannot be taken out of the score this way.
    const read = pageList(r.db, r.siteId, { status: "scanned" }).rows[0]!;
    expect(() => setPageAside(r.db, read.id, true, "It has too many failures.", "ada@example.org")).toThrow(/has been read/);
    expect(siteScore(r.db, r.siteId).pagesIncluded).toBe(before.pagesIncluded);

    r.db.prepare("delete from page_attempts where page_id = ?").run(pageId);
    r.db.prepare("delete from pages where id = ?").run(pageId);
  });

  it("a site with a page that could not be read has a provisional score, and says how many", () => {
    const before = siteScore(r.db, r.siteId);
    expect(before.score).not.toBeNull();
    expect(before.pagesNotRead).toBe(0);
    // A page of the site that the last completed scan tried and could not load, with no earlier result.
    const scan = scanList(r.db, r.siteId).rows[0]!.id;
    r.db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, ?, ?, ?)").run(r.siteId, `${r.demo.origin}/never-read/`, "2026-01-01", "2026-01-01");
    const pageId = (r.db.prepare("select id from pages where url = ?").get(`${r.demo.origin}/never-read/`) as { id: number }).id;
    r.db.prepare("insert into page_attempts (scan_id, page_id, status, reason, timing, network, attempts, created_at) values (?, ?, 'failed', 'network: net::ERR_PROXY_CONNECTION_FAILED', '{}', '{}', 1, '2026-01-01')").run(scan, pageId);
    const after = siteScore(r.db, r.siteId);
    // The figure is the one over the pages that were read, and it is marked: never passed off as the site's.
    expect(after.score).toBe(before.score);
    expect(after.provisional).toBe(true);
    expect(before.provisional).toBe(false);
    expect(after.pagesNotRead).toBe(1);
    expect(after.why).toMatch(/^Provisional: 1 of \d+ pages could not be read/);
    expect(after.passed).toBe(before.passed);
    // The list says which page, and the sites screen and the public summary carry the mark.
    expect(pageList(r.db, r.siteId, { status: "unread" }).rows.map((p) => p.url)).toEqual([`${r.demo.origin}/never-read/`]);
    expect(siteSummaries(r.db, null).find((s) => s.id === r.siteId)).toMatchObject({ provisional: true, pagesNotRead: 1 });
    // A page that is gone is not a page of the site: it withholds nothing.
    r.db.prepare("update page_attempts set status = 'gone' where page_id = ?").run(pageId);
    expect(siteScore(r.db, r.siteId).score).toBe(before.score);
    r.db.prepare("delete from page_attempts where page_id = ?").run(pageId);
    r.db.prepare("delete from pages where id = ?").run(pageId);
  });

  it("each engine's own figure opens into the checks behind it, and a page not read says why", () => {
    const figures = engineFigures(r.db, r.siteId);
    for (const engine of ["alfa", "axe"] as const) {
      for (const [outcome, n] of [["failed", figures[engine].failed], ["passed", figures[engine].passed], ["cantTell", figures[engine].couldNotTell]] as const) {
        const detail = engineDetail(r.db, r.siteId, { engine, outcome, limit: 500 });
        expect(detail.total).toBe(n);
        expect(detail.rows.every((row) => row[engine].outcome === outcome && row.url.startsWith("http"))).toBe(true);
        expect(Object.values(detail.countedAs).reduce((a, b) => a + b, 0)).toBe(n);
      }
    }
    // Every count in the success criteria table opens onto that many checks, whichever engine settled them.
    for (const row of criteriaTable(r.db, r.siteId)) {
      for (const [outcome, n] of [["failed", row.pagesFailing], ["passed", row.pagesPassing], ["cantTell", row.pagesWaiting], ["settled", row.pagesSettled]] as const) {
        expect(engineDetail(r.db, r.siteId, { engine: "score", outcome, criterion: row.id, limit: 500 }).total, `${row.id} ${outcome}`).toBe(n);
      }
    }
    const one = engineDetail(r.db, r.siteId, { engine: "axe", outcome: "failed", limit: 500 }).rows[0]!;
    expect(engineDetail(r.db, r.siteId, { engine: "axe", outcome: "failed", criterion: one.criterion, limit: 500 }).rows.every((row) => row.criterion === one.criterion)).toBe(true);
    const pages = pageList(r.db, r.siteId, { limit: 500 }).all;
    expect(pages.filter((p) => p.status === "scanned").every((p) => p.reason === null)).toBe(true);
    expect(pages.filter((p) => p.status !== "scanned" && p.status !== null).every((p) => p.triedAt !== null)).toBe(true);
  });

  it("an engine's own failure says what became of it: who judged it, when, why, and how to fix it", () => {
    const row = engineDetail(r.db, r.siteId, { engine: "axe", outcome: "passed", limit: 500 }).rows.find((x) => x.reconciled === "passed" && x.questions.waiting === 0)!;
    const scan = scanList(r.db, r.siteId).rows[0]!.id;
    const add = r.db.prepare("insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, first_seen_scan, last_seen_scan) values (?, ?, ?, 'color-contrast', ?, '<p>…</p>', 'low-trust-review', ?, ?, ?)");
    for (const n of [1, 2]) add.run(r.siteId, `fp-engine-${n}`, row.pageId, `/html/body/p[${n}]`, JSON.stringify([row.criterion]), scan, scan);
    // A scan keeps with each check which questions are about it.
    const result = r.db.prepare("select r.scan_id, r.pairs from page_results r join scans s on s.id = r.scan_id where r.page_id = ? and s.state = 'completed' order by r.scan_id desc limit 1").get(row.pageId) as { scan_id: number; pairs: string };
    const pairs = JSON.parse(result.pairs) as Record<string, { asks: number[] }>;
    pairs[row.criterion]!.asks.push(...(r.db.prepare("select id from review_items where fingerprint like 'fp-engine-%'").all() as { id: number }[]).map((x) => x.id));
    const keep = r.db.prepare("update page_results set pairs = ? where scan_id = ? and page_id = ?");
    keep.run(JSON.stringify(pairs), result.scan_id, row.pageId);
    const now = () => engineDetail(r.db, r.siteId, { engine: "axe", outcome: "passed", criterion: row.criterion, limit: 500 });
    const mine = () => now().rows.find((x) => x.pageId === row.pageId)!;
    const [a, b] = reviewList(r.db, r.siteId, { pageId: row.pageId, criterion: row.criterion }).rows.filter((x) => x.agreement === "low-trust-review");
    // Open: the check is not simply "passed", and the page can be told so.
    expect(mine().questions).toMatchObject({ waiting: 2, pass: 0, fail: 0, last: null });
    expect(now().standing.waiting).toBeGreaterThanOrEqual(1);
    expect(mine().reconciled).toBe("needsReview");
    expect(mine().questions.help[0]).toMatchObject({ wrong: expect.any(String), fix: expect.any(String) });
    // A failure an engine reported is set aside only with a reason.
    expect(() => setVerdict(r.db, a!.id, "pass", "ada@example.org")).toThrow(/reason/);
    setVerdict(r.db, a!.id, "pass", "ada@example.org", "measured by hand: 7.9 to 1");
    setVerdict(r.db, b!.id, "pass", "ada@example.org", "the same");
    expect(mine().questions).toMatchObject({ waiting: 0, pass: 2, fail: 0, last: { by: "ada@example.org", note: "the same", at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) } });
    setVerdict(r.db, b!.id, "fail", "ada@example.org");
    // The evidence page says how many of an engine's failures the score counts.
    for (const engine of ["alfa", "axe"] as const) expect(siteRecord(r.db, r.siteId)!.engineFailures[engine].counted).toBe(engineDetail(r.db, r.siteId, { engine, outcome: "failed", limit: 500 }).rows.filter((x) => x.reconciled === "failed").length);
    expect(mine().questions).toMatchObject({ waiting: 0, pass: 1, fail: 1 });
    r.db.prepare("delete from review_items where fingerprint like 'fp-engine-%'").run();
    keep.run(result.pairs, result.scan_id, row.pageId);
  });

  it("a check whose failure was marked a false positive counts as passed on an engine's own list, with who, when and why", () => {
    const failed = () => engineDetail(r.db, r.siteId, { engine: "axe", outcome: "failed", limit: 500 });
    const row = failed().rows.find((x) => x.reconciled === "failed" && x.issues.length === 1)!;
    expect(row.issues[0]).toMatchObject({ state: "open", wrong: expect.any(String), fix: expect.any(String) });
    const before = failed();
    markIssue(r.db, row.issues[0]!.id, "false-positive", "It is decoration.", "ada@example.org");
    const after = failed();
    const now = after.rows.find((x) => x.pageId === row.pageId && x.criterion === row.criterion)!;
    expect(now).toMatchObject({ reconciled: "passed", issues: [{ state: "false-positive", by: "ada@example.org", reason: "It is decoration.", at: expect.stringMatching(/T/) }] });
    expect(after.standing.falsePositive).toBeGreaterThan(before.standing.falsePositive);
    expect(after.countedAs.failed ?? 0).toBeLessThan(before.countedAs.failed!);
    markIssue(r.db, row.issues[0]!.id, "open", "", "ada@example.org");
    expect(failed().countedAs).toEqual(before.countedAs);
  });

  it("pages where a test did not finish are listed", () => {
    expect(pageList(r.db, r.siteId, { status: "unfinished" }).total).toBe(0);
    const page = pageList(r.db, r.siteId, { status: "scanned" }).all[0]!;
    const result = r.db.prepare("select id, images_unread from page_results where page_id = ? order by scan_id desc limit 1").get(page.id) as { id: number; images_unread: number | null };
    r.db.prepare("update page_results set images_unread = 2 where id = ?").run(result.id);
    expect(pageList(r.db, r.siteId, { status: "unfinished" }).all.map((p) => p.id)).toEqual([page.id]);
    expect(pageDetail(r.db, page.id)!.unfinished).toEqual({ images: 2, crossCheck: false, frames: 0 });
    r.db.prepare("update page_results set images_unread = ? where id = ?").run(result.images_unread, result.id);
    expect(pageDetail(r.db, page.id)!.unfinished).toEqual({ images: 0, crossCheck: false, frames: 0 });
  });

  it("a review verdict is recorded and counted, and never moves the score", () => {
    // The demo site plants only certain failures; make one uncertain item to judge.
    const page = pageList(r.db, r.siteId).all[0]!;
    const scan = scanList(r.db, r.siteId).rows[0]!.id;
    r.db.prepare("insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, first_seen_scan, last_seen_scan) values (?, 'fp-test', ?, 'color-contrast', '/html/body/p[1]', '<p>…</p>', 'needs-review', '[\"1.4.3\"]', ?, ?)").run(r.siteId, page.id, scan, scan);
    const before = siteScore(r.db, r.siteId);
    const [item] = reviewList(r.db, r.siteId, { criterion: "1.4.3" }).rows;
    expect(item).toMatchObject({ verdict: "unreviewed", agreement: "needs-review" });
    setVerdict(r.db, item!.id, "fail", "ada@example.org", "checked by eye: 2.9 to 1");
    expect(siteScore(r.db, r.siteId)).toEqual(before);
    expect(siteOverview(r.db, r.siteId).confirmedByReview).toBe(1);
    expect(reviewList(r.db, r.siteId, { verdict: "fail" }).rows[0]).toMatchObject({ reviewer: "ada@example.org", note: "checked by eye: 2.9 to 1" });
    setVerdict(r.db, item!.id, "unreviewed", "ada@example.org");
    expect(siteOverview(r.db, r.siteId).confirmedByReview).toBe(0);
    // A measured contrast ratio is shown with the item and can narrow the list; it moves nothing.
    expect(item!.measured).toBeNull();
    const measure = { nodePath: item!.nodePath, text: "#ffffff", background: "#e8e8e8", ratio: 1.22, required: 4.5, large: false, meets: false, uniform: true, suggestion: "#666666" };
    r.db.prepare("update review_items set measured = ?, measured_meets = 0 where id = ?").run(JSON.stringify(measure), item!.id);
    expect(reviewList(r.db, r.siteId, { measured: "fails" }).rows.map((row) => row.measured)).toEqual([measure]);
    expect(reviewList(r.db, r.siteId, { measured: "meets" }).total).toBe(0);
    expect(siteScore(r.db, r.siteId)).toEqual(before);

    // The same element on other pages: one judgment for all of them, and for nothing that differs.
    const others = r.db.prepare("select id from pages where site_id = ? and id <> ? order by id limit 4").all(r.siteId, item!.pageId) as { id: number }[];
    const copy = r.db.prepare("insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, measured, measured_meets, first_seen_scan, last_seen_scan) select site_id, fingerprint, ?, check_id, node_path, snippet, agreement, criteria, ?, measured_meets, first_seen_scan, last_seen_scan from review_items where id = ?");
    const [a, b, c, other] = others.map((p, i) => Number(copy.run(p.id, JSON.stringify(i === 3 ? { ...measure, background: "#dddddd" } : measure), item!.id).lastInsertRowid));
    const list = reviewGroups(r.db, r.siteId, { criterion: "1.4.3", measured: "fails" });
    expect(list).toMatchObject({ total: 2, items: 5 });
    expect(list.rows[0]).toMatchObject({ items: 4, pagesTotal: 4, verdict: "unreviewed", measured: measure });
    expect(list.rows[0]!.pages).toHaveLength(4);
    const verdictOf = (id: number) => (r.db.prepare("select verdict, reviewer from review_items where id = ?").get(id) as { verdict: string; reviewer: string | null });
    setVerdict(r.db, c!, "fail", "bo@example.org"); // judged by someone else before
    expect(setVerdict(r.db, item!.id, "pass", "ada@example.org", "It is part of a logo.", { everywhere: true })).toEqual({ siteId: r.siteId, items: 3 });
    expect([a!, b!].map(verdictOf)).toEqual([{ verdict: "pass", reviewer: "ada@example.org" }, { verdict: "pass", reviewer: "ada@example.org" }]);
    expect(verdictOf(c!)).toEqual({ verdict: "fail", reviewer: "bo@example.org" });
    expect(verdictOf(other!).verdict).toBe("unreviewed"); // over another background: another question
    expect(() => setVerdict(r.db, c!, "pass", "ada@example.org", "It is part of a logo.", { everywhere: true })).toThrow(/judged this already/);
    expect(siteScore(r.db, r.siteId)).toEqual(before);
    expect(setVerdict(r.db, a!, "unreviewed", "ada@example.org", null, { everywhere: true }).items).toBe(3);
    expect(verdictOf(c!).verdict).toBe("fail");
    r.db.prepare(`delete from review_items where id in (${[a, b, c, other].join(", ")})`).run();
  });

  it("only WCAG 2.1 A and AA is counted as waiting for review; the rest is kept, and listed apart", () => {
    const page = pageList(r.db, r.siteId).all[0]!;
    r.db.prepare("update sites set also_show = '[\"aaa\",\"other\"]' where id = ?").run(r.siteId);
    const scan = scanList(r.db, r.siteId).rows[0]!.id;
    const count = () => ({ site: siteOverview(r.db, r.siteId).needsReview, reasons: Object.values(siteOverview(r.db, r.siteId).reviewByLabel).reduce((a, b) => a + b, 0), page: pageList(r.db, r.siteId).all.find((p) => p.id === page.id)!.needsReview, instance: instanceCounts(r.db, [r.siteId]).needsReview });
    const list = (standard?: "aa" | "other") => reviewList(r.db, r.siteId, standard ? { standard } : {}).total;
    const before = count();
    const [all, aa, other] = [list(), list("aa"), list("other")];
    expect(all).toBe(aa + other);
    expect(before.site).toBe(aa);
    const add = (criteria: string[]) => Number(r.db.prepare("insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, first_seen_scan, last_seen_scan) values (?, 'fp-level', ?, 'color-contrast', '/html/body/p[2]', '<p>…</p>', 'needs-review', ?, ?, ?)").run(r.siteId, page.id, JSON.stringify(criteria), scan, scan).lastInsertRowid);
    // AAA, new in WCAG 2.2, a criterion that no longer scores (4.1.1), and a best practice.
    const outside = [["1.4.6"], ["2.4.9", "1.4.6"], ["2.5.8"], ["4.1.1"], []].map(add);
    expect(count()).toEqual(before);
    expect([list(), list("aa"), list("other")]).toEqual([all + 5, aa, other + 5]);
    expect(reviewGroups(r.db, r.siteId, { standard: "aa" }).items).toBe(aa);
    // An item about both is A/AA work.
    const both = add(["1.4.3", "1.4.6"]);
    // As a scan leaves it: the page's result names the question. The page's row counts by that (§7.3).
    r.db.prepare("update page_results set left_open = json_insert(coalesce(left_open, '[]'), '$[#]', ?) where page_id = ? and scan_id = (select max(scan_id) from page_results where page_id = ?)").run(both, page.id, page.id);
    expect(count()).toEqual({ site: before.site + 1, reasons: before.reasons + 1, page: before.page + 1, instance: before.instance + 1 });
    const detail = pageDetail(r.db, page.id)!;
    expect(detail.review.map((row) => row.id)).toContain(both);
    expect(detail.reviewOther.map((row) => row.id)).toEqual(expect.arrayContaining(outside));
    // Judged a failure: beside the score only when it is about A or AA.
    const confirmed = siteOverview(r.db, r.siteId).confirmedByReview;
    setVerdict(r.db, outside[0]!, "fail", "ada@example.org");
    expect(siteOverview(r.db, r.siteId).confirmedByReview).toBe(confirmed);
    setVerdict(r.db, both, "fail", "ada@example.org");
    expect(siteOverview(r.db, r.siteId).confirmedByReview).toBe(confirmed + 1);
    r.db.prepare(`delete from review_items where id in (${[...outside, both].join(", ")})`).run();
    r.db.prepare("update sites set also_show = '[]' where id = ?").run(r.siteId);
  });
});

describe("CSV exports", () => {
  it("match the table they are downloaded from, in the documented format", () => {
    const issues = exportIssues(r.db, r.siteId, { criterion: "1.1.1" }, new Date("2026-12-18T12:00:00Z"));
    expect(issues.filename).toBe("a11yblick-harbor-county-library-issues-2026-12-18.csv");
    const body = text(issues.lines);
    expect(body.startsWith("\uFEFFid,owner,check,criteria,level,")).toBe(true);
    const lines = body.trimEnd().split("\r\n");
    expect(lines).toHaveLength(issueList(r.db, r.siteId, { criterion: "1.1.1" }).total + 1);
    expect(body).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(text(exportPages(r.db, r.siteId).lines).trimEnd().split("\r\n").length).toBe(pageList(r.db, r.siteId).total + 1);
    expect(text(exportCriteria(r.db, r.siteId).lines).trimEnd().split("\r\n").length).toBe(scoredCriteria(loadRuleMap()).length + 1);
    const occurrences = text(exportOccurrences(r.db, r.siteId).lines);
    expect(occurrences.split("\r\n")[0]).toBe("\uFEFFissue id,check,page URL,element path,HTML (redacted),found by,engines,state,first seen,last seen,about this file");
  });

  it("does not let a page's markup run as a spreadsheet formula", () => {
    const occurrence = r.db.prepare("select o.id, o.snippet from occurrences o join issues i on i.id = o.issue_id where i.site_id = ? and i.scored = 1 and i.state = 'open' limit 1").get(r.siteId) as { id: number; snippet: string };
    r.db.prepare("update occurrences set snippet = ? where id = ?").run('=HYPERLINK("http://evil.example","x")', occurrence.id);
    const body = text(exportOccurrences(r.db, r.siteId).lines);
    expect(body).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(body).not.toMatch(/,=HYPERLINK/);
    r.db.prepare("update occurrences set snippet = ? where id = ?").run(occurrence.snippet, occurrence.id);
  });
});

describe("issues grouped by success criterion", () => {
  it("puts every issue of the table under each criterion it fails, in WCAG's order", () => {
    const { total, groups } = issueGroups(r.db, r.siteId);
    const list = issueList(r.db, r.siteId, { limit: 500 });
    expect(total).toBe(list.total);
    expect(new Set(groups.flatMap((g) => g.issues.map((i) => i.id)))).toEqual(new Set(list.all.map((i) => i.id)));
    for (const group of groups) {
      expect(group.criterion).toMatch(/^\d\.\d\.\d+$/);
      expect(group.level === "A" || group.level === "AA").toBe(true);
      for (const issue of group.issues) expect(issue.criteria).toContain(group.criterion);
      expect(group.elements).toBe(group.issues.reduce((n, i) => n + i.openOccurrences, 0));
      expect(group.pages).toBeGreaterThanOrEqual(Math.max(...group.issues.map((i) => i.pages)));
      expect(group.pages).toBeLessThanOrEqual(group.issues.reduce((n, i) => n + i.pages, 0));
    }
    const numbers = groups.map((g) => g.criterion!.split(".").map(Number)).map(([a, b, c]) => a! * 10_000 + b! * 100 + c!);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  });

  it("keeps checks outside WCAG 2.1 A and AA in a group of their own, last", () => {
    const { groups } = issueGroups(r.db, r.siteId, { scored: "all" });
    const other = groups.filter((g) => g.criterion === null);
    expect(other.length).toBeLessThanOrEqual(1);
    if (other.length) expect(groups.at(-1)!.criterion).toBeNull();
    expect(issueGroups(r.db, r.siteId, { criterion: "1.1.1" }).groups.map((g) => g.criterion)).toEqual(["1.1.1"]);
  });
});

describe("the engines behind the score", () => {
  it("accounts for every failed check once, and is not a score", () => {
    const overview = siteOverview(r.db, r.siteId);
    const e = overview.engines;
    expect(e.failed).toBe(overview.score.failed);
    expect(e.failed).toBeGreaterThan(0);
    expect(e.both + e.separately + e.alfaOnly + e.axeOnly + e.own).toBe(e.failed);
    expect(Object.keys(e).sort()).toEqual(["alfaOnly", "axeOnly", "both", "failed", "own", "separately"]);
    expect(e.own).toBe(0);
  });

  it("never credits a11yblick's own check to an engine", () => {
    const { all } = issueList(r.db, r.siteId, { limit: 500 });
    const issue = all.find((i) => i.scored && i.openOccurrences > 0)!;
    r.db.exec("begin");
    try {
      r.db.prepare("update occurrences set agreement = 'own-check', found_by = '[]' where issue_id = ?").run(issue.id);
      const row = issueList(r.db, r.siteId, { limit: 500 }).all.find((i) => i.id === issue.id)!;
      expect(row.foundBy).toBe("own");
      expect(row.enginesAgree).toBe(false);
      expect(issueList(r.db, r.siteId, { limit: 500, engine: "own" }).all.map((i) => i.id)).toEqual([issue.id]);
      for (const engine of ["alfa", "axe", "both"] as const) expect(issueList(r.db, r.siteId, { limit: 500, engine }).all.map((i) => i.id)).not.toContain(issue.id);
      const e = siteOverview(r.db, r.siteId).engines;
      expect(e.both + e.separately + e.alfaOnly + e.axeOnly + e.own).toBe(e.failed);
      const line = text(exportReport(r.db, r.siteId, {}, new Date("2026-12-18T12:00:00Z")).lines).split("\n").find((l) => l.includes("own-check"))!;
      expect(line).toContain("a11yblick");
    } finally {
      r.db.exec("rollback");
    }
  });
});

describe("the report CSV", () => {
  it("has one self-contained row for each element behind each issue", () => {
    const report = exportReport(r.db, r.siteId, {}, new Date("2026-12-18T12:00:00Z"));
    expect(report.filename).toBe("a11yblick-harbor-county-library-report-2026-12-18.csv");
    const lines = text(report.lines).trimEnd().split("\r\n");
    expect(lines[0]).toBe("\uFEFFsite,site address,page URL,WCAG success criteria,criterion names,level,counts toward the score,issue id,issue,check,what's wrong,how to fix,whose,severity,element path,HTML (redacted),found by,engines,state,label,first seen on this page,last seen on this page,help URL,what the engines said,about this file");
    const open = issueList(r.db, r.siteId, { limit: 500 }).all.reduce((n, i) => n + i.openOccurrences, 0);
    expect([...exportReport(r.db, r.siteId).lines]).toHaveLength(open + 1);
    expect(open).toBeGreaterThan(0);
    // Each row carries an engine's own words about its element.
    expect([...exportReport(r.db, r.siteId).lines].slice(1).every((line) => /(Alfa|axe-core) [\w-]+: \S/.test(line))).toBe(true);
    expect(lines[1]).toMatch(/^Harbor County Library,http/);
    expect(lines.slice(1).every((line) => /,(A|AA),yes,\d+,/.test(line))).toBe(true);
  });

  it("leaves out what is no longer there, and the list of an issue's pages does too", () => {
    const issue = issueList(r.db, r.siteId, { limit: 500 }).all.find((i) => i.pages > 1)!;
    const [first, ...others] = issuePages(r.db, [issue.id], 500)[issue.id]!;
    expect(others).toHaveLength(issue.pages - 1);
    r.db.exec("begin");
    try {
      r.db.prepare("update occurrences set state = 'page-gone' where issue_id = ? and page_id = ?").run(issue.id, first!.id);
      const now = issueList(r.db, r.siteId, { limit: 500 }).all.find((i) => i.id === issue.id)!;
      expect(now.pages).toBe(others.length);
      expect(issuePages(r.db, [issue.id], 500)[issue.id]).toEqual(others);
      const rows = (filter: object) => [...exportReport(r.db, r.siteId, filter).lines].filter((line) => line.startsWith(`Harbor County Library,${r.demo.origin}/,${first!.url},`) && line.includes(`,${issue.id},`));
      expect(rows({})).toHaveLength(0);
      // Asked for every state, it is there and says so.
      expect(rows({ state: "all" })[0]).toContain(",page-gone,");
      // An issue that is open nowhere is still listed where it was.
      r.db.prepare("update occurrences set state = 'fixed' where issue_id = ?").run(issue.id);
      expect(issuePages(r.db, [issue.id], 500)[issue.id]).toHaveLength(issue.pages);
    } finally {
      r.db.exec("rollback");
    }
  });

  it("says whose frame an element is in when it has no place on the page", () => {
    r.db.exec("begin");
    try {
      const row = r.db.prepare("select o.id, o.issue_id, o.note_id from occurrences o join issues i on i.id = o.issue_id where o.state = 'open' and i.scored = 1 and o.note_id is not null limit 1").get() as { id: number; issue_id: number; note_id: number };
      r.db.prepare("update engine_notes set body = json_set(body, '$[0].frame', 'charts.example') where id = ?").run(row.note_id);
      r.db.prepare("update occurrences set node_path = null where id = ?").run(row.id);
      expect([...exportIssueReport(r.db, row.issue_id)!.lines].join("")).toContain(",Inside an embedded frame from charts.example,");
    } finally {
      r.db.exec("rollback");
    }
  });

  it("lists one page's open elements, and no other page's", () => {
    const pages = r.db.prepare("select id, url from pages where site_id = ?").all(r.siteId) as { id: number; url: string }[];
    const shown = [...exportReport(r.db, r.siteId, { state: "open", scored: "all" }).lines].slice(1);
    let listed = 0;
    for (const page of pages) {
      const file = exportPageReport(r.db, r.siteId, page.id, new Date("2026-12-18T12:00:00Z"))!;
      expect(file.filename).toBe(`a11yblick-harbor-county-library-page-${page.id}-2026-12-18.csv`);
      const rows = [...file.lines].slice(1).filter((row) => !row.includes("NOTHING IS LISTED"));
      expect(rows.every((row) => row.includes(`,${page.url},`))).toBe(true);
      listed += rows.length;
    }
    expect(listed).toBeGreaterThan(0);
    expect(listed).toBe(shown.length);
    expect(exportPageReport(r.db, r.siteId + 1, pages[0]!.id)).toBeNull();
  });

  it("lists the scans, and the pages of one scan", () => {
    const { total, rows } = scanList(r.db, r.siteId);
    expect([...exportScans(r.db, r.siteId).lines]).toHaveLength(total + 1);
    const scan = rows[0]!;
    const file = [...exportScan(r.db, r.siteId, scan.id)!.lines];
    expect(file).toHaveLength(scan.pagesDone + 1);
    expect(exportScan(r.db, r.siteId + 1, scan.id)).toBeNull();
  });

  it("lists one issue's open elements, all of them and nothing else", () => {
    for (const issue of issueList(r.db, r.siteId, { state: "all", scored: "all", limit: 500 }).all) {
      const file = exportIssueReport(r.db, issue.id, new Date("2026-12-18T12:00:00Z"))!;
      expect(file.filename).toBe(`a11yblick-harbor-county-library-issue-${issue.id}-2026-12-18.csv`);
      const open = (r.db.prepare("select count(*) as n from occurrences where issue_id = ? and state = 'open'").get(issue.id) as { n: number }).n;
      const rows = [...file.lines].slice(1);
      expect(rows).toHaveLength(open);
      expect(rows.every((row) => row.includes(`,${issue.id},`))).toBe(true);
    }
    expect(exportIssueReport(r.db, 999_999)).toBeNull();
  });

  it("covers every site asked for, and only those", () => {
    const all = text(exportReportAll(r.db, null, new Date("2026-12-18T12:00:00Z")).lines).trimEnd().split("\r\n");
    const one = text(exportReport(r.db, r.siteId, { scored: "all" }).lines).trimEnd().split("\r\n");
    expect(all.length).toBe(one.length);
    expect(exportReportAll(r.db, null, new Date("2026-12-18T12:00:00Z")).filename).toBe("a11yblick-all-sites-report-2026-12-18.csv");
    expect(text(exportReportAll(r.db, []).lines).trimEnd().split("\r\n")).toEqual([expect.any(String), expect.stringContaining("NOTHING IS LISTED")]);
    expect(text(exportReportAll(r.db, [r.siteId + 999]).lines).trimEnd().split("\r\n")).toEqual([expect.any(String), expect.stringContaining("NOTHING IS LISTED")]);
  });
});

describe("what is outside WCAG 2.1 A and AA", () => {
  /** One issue made AAA (2.5.5) and one a best practice, for as long as `work` takes. */
  function withOthers(work: (aaa: number, best: number, pageId: number) => void) {
    r.db.exec("begin");
    try {
      const [aaa, best] = issueList(r.db, r.siteId, { limit: 500 }).all.map((i) => i.id) as [number, number];
      r.db.prepare("update issues set scored = 0, criteria = '[\"2.5.5\"]', label = 'regressed' where id = ?").run(aaa);
      r.db.prepare("update issues set scored = 0, criteria = '[]', label = 'regressed' where id = ?").run(best);
      const scan = scanList(r.db, r.siteId).rows[0]!.id;
      const pageId = issuePages(r.db, [aaa])[aaa]![0]!.id;
      for (const criteria of ['["1.4.6"]', "[]"]) r.db.prepare("insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, first_seen_scan, last_seen_scan) values (?, 'fp-beyond', ?, 'color-contrast', '/html/body/p[2]', '<p>…</p>', 'needs-review', ?, ?, ?)").run(r.siteId, pageId, criteria, scan, scan);
      work(aaa, best, pageId);
    } finally {
      r.db.exec("rollback");
    }
  }
  const show = (what: string[]) => r.db.prepare("update sites set also_show = ? where id = ?").run(JSON.stringify(what), r.siteId);
  const everywhere = (pageId: number) => {
    const ids = {
      list: issueList(r.db, r.siteId, { state: "all", scored: "all", limit: 500 }).all.map((i) => i.id),
      groups: issueGroups(r.db, r.siteId, { scored: "all" }).groups.flatMap((g) => g.issues.map((i) => i.id)),
      record: siteRecord(r.db, r.siteId)!.findings.flatMap((g) => g.issues.map((i) => i.id)),
      page: pageDetail(r.db, pageId)!.findings.map((f) => f.issueId),
      cameBack: siteOverview(r.db, r.siteId).regressed.map((i) => i.issueId),
      // The issue's number is the eighth column; what comes before it holds no quoted comma in this site's rows but the text columns do, so it is looked for by its neighbours.
      csv: [...exportReportAll(r.db, null).lines].slice(1).map((line) => Number(/,(?:yes|no),(\d+),/.exec(line)![1])),
    };
    return (id: number) => Object.entries(ids).filter(([, list]) => list.includes(id)).map(([name]) => name);
  };
  const ALL = ["list", "groups", "record", "page", "cameBack", "csv"];

  it("is shown nowhere unless the site's settings ask for it", () => {
    withOthers((aaa, best, pageId) => {
      const seen = everywhere(pageId);
      expect(seen(aaa)).toEqual([]);
      expect(seen(best)).toEqual([]);
      expect(issueShown(r.db, aaa)).toBe(false);
      expect(reviewList(r.db, r.siteId, { standard: "other" }).total).toBe(0);
      expect(reviewGroups(r.db, r.siteId, { standard: "other" }).total).toBe(0);
      expect(pageDetail(r.db, pageId)!.reviewOther).toEqual([]);
    });
  });

  it("is shown by kind when asked for, and never moves the score", () => {
    withOthers((aaa, best, pageId) => {
      const score = siteScore(r.db, r.siteId);
      show(["aaa"]);
      expect(everywhere(pageId)(aaa)).toEqual(ALL);
      expect(everywhere(pageId)(best)).toEqual([]);
      expect(issueShown(r.db, aaa)).toBe(true);
      const waiting = reviewList(r.db, r.siteId, { standard: "other" }).rows;
      expect(waiting.length).toBeGreaterThan(0);
      expect(waiting.every((row) => row.criteria.length > 0)).toBe(true);
      show(["other"]);
      expect(everywhere(pageId)(aaa)).toEqual([]);
      expect(everywhere(pageId)(best).filter((where) => where !== "page")).toEqual(ALL.filter((where) => where !== "page"));
      expect(siteScore(r.db, r.siteId)).toEqual(score);
    });
  });

  it("is a setting of the site, off to begin with, that takes only the kinds there are", () => {
    expect(alsoShown(r.db, r.siteId)).toEqual([]);
    expect(updateSite(r.db, r.siteId, { alsoShow: ["aaa"] }).changed).toEqual(["also_show"]);
    expect(alsoShown(r.db, r.siteId)).toEqual(["aaa"]);
    expect(() => updateSite(r.db, r.siteId, { alsoShow: ["everything"] as never })).toThrow();
    updateSite(r.db, r.siteId, { alsoShow: [] });
    expect(alsoShown(r.db, r.siteId)).toEqual([]);
  });
});

describe("the needs review CSV", () => {
  it("has a row for each element on the list, with why and what to look at", () => {
    const filter = { verdict: "unreviewed", standard: "aa" } as const;
    const once = [...exportReview(r.db, r.siteId, filter, true, new Date("2026-12-18T12:00:00Z")).lines];
    expect(exportReview(r.db, r.siteId, filter, true, new Date("2026-12-18T12:00:00Z")).filename).toBe("a11yblick-harbor-county-library-needs-review-2026-12-18.csv");
    expect(once[0]).toBe("\uFEFFsite,page URL,pages it is on,other pages (the first few),WCAG success criteria,check,issue,why it is uncertain,what's wrong if it fails,how to fix,element path,HTML (redacted),measured contrast,keyboard focus,what the engines said,verdict,reviewer,note,help URL,about this file\r\n");
    expect(once).toHaveLength(reviewGroups(r.db, r.siteId, filter).total + 1);
    expect([...exportReview(r.db, r.siteId, filter, false).lines]).toHaveLength(reviewList(r.db, r.siteId, filter).total + 1);
    expect(once.length).toBeGreaterThan(1);
  });
});

describe("each engine's own figure", () => {
  it("is the score's ratio over the checks that engine settled alone", () => {
    const { alfa, axe } = engineFigures(r.db, r.siteId);
    for (const engine of [alfa, axe]) {
      expect(engine.checks).toBe(engine.passed + engine.failed);
      expect(engine.checks).toBeGreaterThan(0);
      expect(engine.score).toBe(Math.round((engine.passed / engine.checks) * 1000) / 10);
    }
    // Neither engine settles more checks than the two together.
    const score = siteOverview(r.db, r.siteId).score;
    expect(alfa.checks).toBeLessThanOrEqual(score.passed + score.failed + score.needsReview);
    expect(axe.checks).toBeLessThanOrEqual(score.passed + score.failed + score.needsReview);
    expect(siteOverview(r.db, r.siteId).engineFigures).toEqual({ alfa, axe });
  });
});

describe("why a failure one engine reports is not in the score", () => {
  const asked = (outcome: "passed" | "failed" | "needsReview") => ({ outcome, issues: outcome === "failed" ? [1] : [], asks: [7] });
  it("names the one reason that holds", () => {
    expect(whyNotCounted({ outcome: "passed", issues: [], asks: [] }, "passed", false, ["w3c-exception"])).toBe("exception");
    expect(whyNotCounted(asked("needsReview"), "needsReview", true, ["low-trust"])).toBe("waiting");
    // On the published list, while a question from elsewhere about the same check waits or was judged: the list is the reason.
    expect(whyNotCounted(asked("needsReview"), "needsReview", true, ["w3c-exception"])).toBe("exception");
    expect(whyNotCounted(asked("passed"), "passed", false, ["w3c-exception"])).toBe("exception");
    expect(whyNotCounted(asked("passed"), "passed", false, ["low-trust"])).toBe("person");
    expect(whyNotCounted(asked("needsReview"), "needsReview", false, ["low-trust"])).toBe("person");
    expect(whyNotCounted({ outcome: "failed", issues: [1], asks: [] }, "passed", false, [])).toBe("marked");
    expect(whyNotCounted(asked("failed"), "failed", true, [])).toBeNull();
    // Several reasons at once: none of them is given for the whole.
    expect(whyNotCounted({ outcome: "failed", issues: [1], asks: [2] }, "needsReview", true, ["low-trust"])).toBe("other");
    expect(whyNotCounted(asked("passed"), "passed", false, ["low-trust", "w3c-exception"])).toBe("other");
    // A reason nobody has foreseen is said to be one, never put down to another.
    expect(whyNotCounted({ outcome: "passed", issues: [], asks: [] }, "passed", false, [])).toBe("other");
  });
});

describe("the public summary", () => {
  const choice = () => ({ owner: "Harbor County", contactName: "Ada Admin", contactEmail: "ada@example.org", siteIds: [r.siteId] });

  it("gives one site's own page its figures out of the summary, and says nothing of one that is not on it", () => {
    const { sites, ...rest } = publicSummary(r.db, choice());
    const slug = sites[0]!.slug!;
    expect(publicSitePage({ ...rest, sites }, slug)).toEqual({ ...rest, site: sites[0] });
    for (const name of ["", "nobody", String(r.siteId), slug.toUpperCase(), `${slug}/`, "__proto__"]) expect(publicSitePage({ ...rest, sites }, name), name).toBeNull();
    expect(publicSitePage(publicSummary(r.db, { ...choice(), siteIds: [] }), slug)).toBeNull();
    // A name that is no short name, whoever wrote it, never becomes a link.
    r.db.prepare("update sites set slug = ? where id = ?").run("../admin", r.siteId);
    expect(publicSummary(r.db, choice()).sites[0]!.slug).toBeNull();
    r.db.prepare("update sites set slug = ? where id = ?").run(slug, r.siteId);
  });

  it("holds only the chosen sites", () => {
    expect(publicSummary(r.db, { ...choice(), siteIds: [] }).sites).toEqual([]);
    expect(publicSummary(r.db, { ...choice(), siteIds: [r.siteId + 999] }).sites).toEqual([]);
    const summary = publicSummary(r.db, choice());
    expect(summary.sites).toHaveLength(1);
    expect(summary.sites[0]!.score).toBe(siteOverview(r.db, r.siteId).score.score);
    expect(summary.contact).toEqual({ name: "Ada Admin", email: "ada@example.org" });
  });

  it("says how many parts of the address the site's settings leave out, and never which", () => {
    expect(publicSummary(r.db, choice()).sites[0]!.partsLeftOut).toBe(0);
    const before = r.db.prepare("select scope from sites where id = ?").get(r.siteId) as { scope: string };
    r.db.prepare("update sites set scope = ? where id = ?").run(JSON.stringify({ include: [], exclude: ["/private-part", "/other-part"] }), r.siteId);
    const summary = publicSummary(r.db, choice());
    expect(summary.sites[0]!.partsLeftOut).toBe(2);
    expect(JSON.stringify(summary)).not.toContain("private-part");
    expect(siteOverview(r.db, r.siteId).score.partsLeftOut).toBe(2);
    // Limiting scans to some parts leaves out as surely as naming what to leave out.
    r.db.prepare("update sites set scope = ? where id = ?").run(JSON.stringify({ include: ["/only-this"], exclude: [] }), r.siteId);
    expect(publicSummary(r.db, choice()).sites[0]).toMatchObject({ partsLeftOut: 0, onlyParts: 1 });
    expect(JSON.stringify(publicSummary(r.db, choice()))).not.toContain("only-this");
    expect(siteOverview(r.db, r.siteId).score.onlyParts).toBe(1);
    r.db.prepare("update sites set scope = ? where id = ?").run(before.scope, r.siteId);
  });

  it("carries scores and dates and nothing that names a finding, a page or a person", () => {
    const summary = publicSummary(r.db, choice());
    expect(Object.keys(summary).sort()).toEqual(["contact", "engines", "owner", "record", "sites"]);
    expect(Object.keys(summary.sites[0]!).sort()).toEqual(["address", "change", "elsewhere", "embedded", "failed", "files", "first", "held", "lastScanAt", "name", "noScore", "onlyParts", "pages", "pagesBeyond", "pagesNotRead", "pagesSetAside", "partsLeftOut", "passed", "picture", "pictureSuppliedAt", "provisional", "robotsLeftOut", "scans", "score", "scoredSince", "slug", "splits", "tags", "trend", "waiting", "wholeSite"]);
    // How the score is made: each engine's own figure, as the overview shows it, and nothing more about either.
    const { score, engines } = siteEvidence(r.db, r.siteId)!;
    expect(summary.sites[0]).toMatchObject({ passed: score.passed, failed: score.failed });
    expect(Object.keys(summary.sites[0]!.splits).sort()).toEqual(["alfa", "axe"]);
    for (const engine of ["alfa", "axe"] as const) expect(summary.sites[0]!.splits[engine]).toEqual({ score: engines[engine].score, passed: engines[engine].passed, failed: engines[engine].failed, notCounted: { exception: expect.any(Number), waiting: expect.any(Number), person: expect.any(Number), marked: expect.any(Number), other: 0 } });
    for (const point of summary.sites[0]!.trend) expect(Object.keys(point).sort()).toEqual(["at", "by", "failed", "pages", "passed", "provisional", "score", "tools", "waiting"]);
    const text = JSON.stringify(summary);
    const paths = (r.db.prepare("select url from pages where site_id = ?").all(r.siteId) as { url: string }[]).map((p) => new URL(p.url).pathname).filter((path) => path.length > 1);
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) expect(text).not.toContain(path);
    for (const word of ["snippet", "issue", "check", "criteria", "requested", "accessible name"]) expect(text).not.toContain(word);
  });

  it("gives every number the score is made of, so that a reader can work it out", () => {
    // One check that passed is given a question nobody has answered.
    const result = r.db.prepare("select r.id, r.pairs from page_results r join pages p on p.latest_scanned_result_id = r.id where p.site_id = ? order by r.id limit 1").get(r.siteId) as { id: number; pairs: string };
    const pairs = JSON.parse(result.pairs) as Record<string, { outcome: string; asks?: number[] }>;
    Object.values(pairs).find((pair) => pair.outcome === "passed")!.asks = [999_999];
    r.db.prepare("update page_results set pairs = ? where id = ?").run(JSON.stringify(pairs), result.id);
    const site = publicSummary(r.db, choice()).sites[0]!;
    const waiting = siteScore(r.db, r.siteId).waiting;
    r.db.prepare("update page_results set pairs = ? where id = ?").run(result.pairs, result.id);
    expect(site.waiting).toBe(waiting);
    expect(site.waiting).toBeGreaterThan(0);
    expect(site.score).toBe(Math.round((site.passed / (site.passed + site.failed + site.waiting)) * 1000) / 10);
  });

  it("says of every failure an engine reports and the score does not count, why it does not", () => {
    const site = () => publicSummary(r.db, choice()).sites[0]!;
    const apart = (engine: "alfa" | "axe") => Object.values(site().splits[engine].notCounted).reduce((n, m) => n + m, 0);
    const agrees = () => {
      for (const engine of ["alfa", "axe"] as const) {
        const { total, countedAs } = engineDetail(r.db, r.siteId, { engine, outcome: "failed", limit: 0 });
        expect(total).toBeGreaterThan(0);
        expect(apart(engine)).toBe(total - (countedAs.failed ?? 0));
      }
    };
    agrees();
    // A failure a person marks as incorrect leaves the score at once, and the summary says that is why.
    const row = engineDetail(r.db, r.siteId, { engine: "axe", outcome: "failed", limit: 500 }).rows.find((x) => x.reconciled === "failed" && x.issues.length === 1 && x.questions.waiting === 0)!;
    const before = site().splits.axe.notCounted.marked;
    markIssue(r.db, row.issues[0]!.id, "false-positive", "test: why it is not counted", "ada@example.org");
    expect(site().splits.axe.notCounted.marked).toBeGreaterThan(before);
    agrees();
    markIssue(r.db, row.issues[0]!.id, "open", "test: put back", "ada@example.org");
    expect(site().splits.axe.notCounted.marked).toBe(before);
  });

  it("ends the trend at the score as it is now, when a person's decision has moved it since the last scan", () => {
    const site = () => publicSummary(r.db, choice()).sites[0]!;
    const now = site();
    const kept = r.db.prepare("select id, score from score_history where site_id = ?").all(r.siteId) as { id: number; score: number | null }[];
    r.db.prepare("update score_history set score = 1.5 where site_id = ? and score is not null").run(r.siteId);
    const { lastInsertRowid } = r.db.prepare("insert into score_history (site_id, cause, note, at, score, passed, failed, needs_review, pages_included, pages_excluded, false_positives) values (?, 'review', 'a verdict', '2030-01-01T00:00:00.000Z', ?, 1, 0, 0, 1, 0, 0)").run(r.siteId, now.score);
    const moved = site();
    expect(moved.trend.at(-1)).toMatchObject({ at: "2030-01-01T00:00:00.000Z", score: now.score, provisional: false, by: "decision", pages: expect.any(Number), passed: expect.any(Number) });
    expect(moved.trend[0]!.by).toMatch(/^(full|incremental|urls)$/);
    expect(moved.change).toBe(Math.round((moved.trend.at(-1)!.score - moved.trend[0]!.score) * 10) / 10);
    r.db.prepare("delete from score_history where id = ?").run(lastInsertRowid);
    for (const k of kept) r.db.prepare("update score_history set score = ? where id = ?").run(k.score, k.id);
    expect(site().trend).toEqual(now.trend);
  });

  it("gives each engine's figure as it is now, when a page is set aside and put back", () => {
    const split = () => publicSummary(r.db, choice()).sites[0]!.splits;
    const now = () => siteEvidence(r.db, r.siteId)!.engines;
    const before = split();
    const page = r.db.prepare("select id from pages where site_id = ? and latest_scanned_result_id is not null order by id desc limit 1").get(r.siteId) as { id: number };
    r.db.prepare("update pages set set_aside_at = '2026-12-24T00:00:00Z', set_aside_by = 'x', set_aside_reason = 'y' where id = ?").run(page.id);
    expect(split().axe.passed).toBe(now().axe.passed);
    r.db.prepare("update pages set set_aside_at = null, set_aside_by = null, set_aside_reason = null where id = ?").run(page.id);
    expect(split()).toEqual(before);
  });

  it("counts every check that read a page or gave a score, and never fewer than the trend shows", async () => {
    const own = await rig();
    try {
      const summary = () => publicSummary(own.db, { ...choice(), siteIds: [own.siteId] }).sites[0]!;
      const scan = async (type: "full" | "incremental") => {
        requestScan(own.db, own.siteId, { type, trigger: "schedule", by: "schedule" });
        await own.worker().drain();
        return own.db.prepare("select id, state, pages_done from scans order by id desc limit 1").get() as { id: number; state: string; pages_done: number };
      };
      const first = await scan("full");
      // A night on which nothing had changed: no page is read again, and the score stands.
      const quiet = await scan("incremental");
      own.db.prepare("update scans set pages_done = 0 where id = ?").run(quiet.id);
      expect(quiet.state).toBe("completed");
      expect(summary().scans).toBe(2);
      expect(summary().trend).toHaveLength(2);
      // A check that read pages and settled no score was still a check, with no point in the trend.
      own.db.prepare("update score_history set score = null where scan_id = ?").run(first.id);
      expect(summary().scans).toBe(2);
      expect(summary().trend).toHaveLength(1);
      // One that reached nothing was not.
      own.db.prepare("update scans set pages_done = 0 where id = ?").run(first.id);
      expect(summary().scans).toBe(1);
    } finally {
      await own.close();
    }
  }, 120_000);

  it("is not decided by the scan database, which the worker writes", () => {
    const tables = (r.db.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).not.toContain("instance_settings");
    const columns = (r.db.prepare("pragma table_info(sites)").all() as { name: string }[]).map((c) => c.name);
    expect(columns).not.toContain("public");
  });

  it("does not fail on a sort that is not one", () => {
    expect(() => issueList(r.db, r.siteId, { sort: "__proto__" })).not.toThrow();
    expect(() => pageList(r.db, r.siteId, { sort: "constructor" })).not.toThrow();
  });
});

describe("a site's record", () => {
  it("holds the score, each engine's figure, every page, the open findings and every scan, newest first", () => {
    const record = siteRecord(r.db, r.siteId)!;
    expect(record.score.score).toBe(siteOverview(r.db, r.siteId).score.score);
    expect(record.engines).toEqual(engineFigures(r.db, r.siteId));
    expect(record.pages).toHaveLength(pageList(r.db, r.siteId).total);
    expect(record.findingsTotal).toBe(issueList(r.db, r.siteId, { state: "open", scored: "all" }).total);
    expect(record.scans.length).toBeGreaterThan(0);
    const ids = record.scans.map((s) => s.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(siteRecord(r.db, r.siteId + 999)).toBeNull();
  });
});

describe("spot checks", () => {
  it("answer 'did my fix work?' without touching the site's score, history or issues", async () => {
    const before = { score: siteScore(r.db, r.siteId), history: scoreHistory(r.db, r.siteId).length, scans: scanList(r.db, r.siteId).total, open: issueList(r.db, r.siteId).total };
    r.demo.fixed.add("/hours/ color-contrast");
    const asked = requestSpotCheck(r.db, { siteId: r.siteId, url: `${r.demo.origin}/hours/`, by: "ada@example.org" });
    expect(asked.state).toBe("queued");
    await r.worker().drain();
    const done = getSpotCheck(r.db, asked.id)!;
    expect(done.state).toBe("done");
    const result = done.result as SpotResult;
    expect(result.status).toBe("scanned");
    expect(result.against!.gone.filter((g) => g.scored).map((g) => g.check)).toEqual(["color-contrast"]);
    expect(result.against!.still.filter((g) => g.scored).map((g) => g.check)).toEqual(["link-name"]);
    expect(result.against!.added).toEqual([]);
    expect(result.comparison.length).toBeGreaterThan(0);
    // Nothing about the site moved: the contrast issue is still open until a scan says otherwise.
    expect({ score: siteScore(r.db, r.siteId), history: scoreHistory(r.db, r.siteId).length, scans: scanList(r.db, r.siteId).total, open: issueList(r.db, r.siteId).total }).toEqual(before);
    r.demo.fixed.delete("/hours/ color-contrast");
  }, 60_000);

  it("obey the site's robots.txt and scope, like a scan", async () => {
    const asked = requestSpotCheck(r.db, { siteId: r.siteId, url: `${r.demo.origin}/staff/`, by: "ada@example.org" });
    await r.worker().drain();
    expect(getSpotCheck(r.db, asked.id)).toMatchObject({ state: "failed", result: null });
    expect(getSpotCheck(r.db, asked.id)!.error).toMatch(/robots\.txt/);
    expect(r.demo.hits.get("/staff/")).toBeUndefined();
  }, 60_000);

  it("only look at the site's own pages, a few at a time", () => {
    expect(() => requestSpotCheck(r.db, { siteId: r.siteId, url: "https://example.org/", by: "ada@example.org" })).toThrow(/not part of this site/);
    expect(() => requestSpotCheck(r.db, { siteId: r.siteId, url: "http://169.254.169.254/latest/", by: "ada@example.org" })).toThrow(/not part of this site/);
    for (let i = 0; i < 3; i++) requestSpotCheck(r.db, { siteId: r.siteId, url: `${r.demo.origin}/about/`, by: "bo@example.org" });
    expect(() => requestSpotCheck(r.db, { siteId: r.siteId, url: `${r.demo.origin}/about/`, by: "bo@example.org" })).toThrow(/in progress/);
    r.db.prepare("delete from spot_checks where requested_by = 'bo@example.org'").run();
  });
});

describe("checking one page that belongs to no site", () => {
  const local = { privateHosts: true }; // the demo site is on this machine

  it("scans it with both engines, and writes nothing to any site", async () => {
    const rows = () => Object.fromEntries(["sites", "pages", "scans", "page_results", "issues", "occurrences", "review_items", "score_history", "scan_ledger", "scan_requests"].map((t) => [t, (r.db.prepare(`select count(*) as n from ${t}`).get() as { n: number }).n]));
    const before = rows();
    const asked = requestPageCheck(r.db, { url: `${r.demo.origin}/hours/`, by: "ada@example.org" }, local);
    expect(asked).toMatchObject({ siteId: null, state: "queued" });
    await r.worker().drain();
    const done = getSpotCheck(r.db, asked.id)!;
    expect(done.error).toBeNull();
    const result = done.result as SpotResult;
    expect(result.status).toBe("scanned");
    expect(result.score!.failed).toBeGreaterThan(0);
    expect(result.findings.filter((f) => f.outcome === "failed" && f.scored).map((f) => f.check)).toContain("color-contrast");
    // The page is on a site's record too. Whoever asks may not be allowed to see that site.
    expect(result.against).toBeNull();
    expect(rows()).toEqual(before);
  }, 60_000);

  it("obeys that server's robots.txt", async () => {
    const hits = r.demo.hits.get("/staff/");
    const asked = requestPageCheck(r.db, { url: `${r.demo.origin}/staff/`, by: "ada@example.org" }, local);
    await r.worker().drain();
    expect(getSpotCheck(r.db, asked.id)).toMatchObject({ state: "failed", result: null });
    expect(getSpotCheck(r.db, asked.id)!.error).toMatch(/robots\.txt/);
    expect(r.demo.hits.get("/staff/")).toBe(hits);
  }, 60_000);

  it("takes public web addresses only, before the scanner is ever asked", () => {
    const ask = (url: string) => () => requestPageCheck(r.db, { url, by: "eve@example.org" });
    for (const url of ["", "not an address", "/etc/passwd", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "ftp://example.org/"]) expect(ask(url), url).toThrow(/web address/);
    for (const url of ["http://127.0.0.1/", "http://localhost/", "http://localhost./", "http://a.localhost/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5/", "http://192.168.1.1/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fd00::1]/", "http://web/", "http://egress-proxy/", "http://db.internal/", "http://printer.local/"]) expect(ask(url), url).toThrow(/public/);
    for (const url of ["http://example.org:22/", "https://example.org:5150/"]) expect(ask(url), url).toThrow(/port/);
    expect(ask("https://ada:secret@example.org/")).toThrow(/password/);
    expect(ask(`https://example.org/${"a".repeat(5000)}`)).toThrow();
    expect(r.db.prepare("select count(*) as n from spot_checks where requested_by = 'eve@example.org'").get()).toEqual({ n: 0 });
  });

  it("is limited for each person: a few at a time, and so many an hour", () => {
    const ask = (n: number) => requestPageCheck(r.db, { url: `https://example.org/${n}`, by: "bo@example.org" });
    for (let i = 0; i < SPOT_CHECKS_AT_ONCE; i++) ask(i);
    expect(() => ask(9)).toThrow(/in progress/);
    const finish = () => r.db.prepare("update spot_checks set state = 'done' where requested_by = 'bo@example.org'").run();
    finish();
    for (let i = SPOT_CHECKS_AT_ONCE; i < PAGE_CHECKS_PER_HOUR; i++) {
      ask(i);
      finish();
    }
    expect(() => ask(1000)).toThrow(/hour/);
    expect(requestPageCheck(r.db, { url: "https://example.org/", by: "cy@example.org" }).state).toBe("queued");
    r.db.prepare("update spot_checks set created_at = '2020-01-01T00:00:00.000Z' where requested_by = 'bo@example.org'").run();
    expect(ask(1001).state).toBe("queued");
    expect(recentPageChecks(r.db, "cy@example.org").map((c) => c.url)).toEqual(["https://example.org/"]);
    expect(recentSpotChecks(r.db, r.siteId).filter((c) => c.siteId === null)).toEqual([]);
    r.db.prepare("delete from spot_checks where requested_by in ('bo@example.org', 'cy@example.org')").run();
  });
});

describe("adding, changing and deleting sites", () => {
  it("adds a site from a name and an address, and refuses a bad or repeated one", () => {
    const site = createSite(r.db, { name: "  Parks  ", baseUrl: "https://parks.example.gov/visit/index.html?x=1#top" });
    expect(site).toMatchObject({ name: "Parks", base_url: "https://parks.example.gov/visit/" });
    expect(() => createSite(r.db, { name: "Parks again", baseUrl: "https://parks.example.gov/visit/" })).toThrow(/already a site/);
    // A folder typed without its slash is still the folder, not the site above it.
    const folder = createSite(r.db, { name: "Pools", baseUrl: "https://parks.example.gov/pools" });
    expect(folder.base_url).toBe("https://parks.example.gov/pools/");
    r.db.prepare("delete from sites where id = ?").run(folder.id);
    expect(() => createSite(r.db, { name: "", baseUrl: "https://x.example/" })).toThrow(/needs a name/);
    expect(() => createSite(r.db, { name: "X", baseUrl: "ftp://x.example/" })).toThrow(/https/);
    expect(() => createSite(r.db, { name: "X", baseUrl: "https://user:pw@x.example/" })).toThrow(/user name or password/);
    expect(() => createSite(r.db, { name: "X", baseUrl: "not a url" })).toThrow(/not a URL/);

    const { changed } = updateSite(r.db, site.id, { name: "City Parks", pageCap: 200, exclude: ["/visit/archive/*"], staleDays: 14, schedules: { full: { every: "week", weekday: 0, hour: 2 } }, robotsOverride: { reason: "our own site" } });
    expect(changed.sort()).toEqual(["name", "page_cap", "robots_override", "robots_reason", "schedules", "scope", "stale_days"]);
    expect(() => updateSite(r.db, site.id, { pageCap: 0 })).toThrow(/page cap/);
    expect(() => updateSite(r.db, site.id, { robotsOverride: { reason: " " } })).toThrow(/reason/);
    expect(() => updateSite(r.db, site.id, { sitemapUrls: ["javascript:alert(1)"] })).toThrow(/sitemap/);

    expect(deleteSite(r.db, site.id)).toEqual({ name: "City Parks", purged: true });
    expect(r.db.prepare("select 1 from sites where id = ?").get(site.id)).toBeUndefined();
  });

  it("deletes a site with everything it has, and its queued scans", () => {
    requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
    const result = deleteSite(r.db, r.siteId);
    expect(result.purged).toBe(true);
    for (const table of ["sites", "scans", "pages", "issues", "occurrences", "page_results", "score_history", "scan_requests", "frontier", "review_items"]) {
      expect((r.db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n, table).toBe(0);
    }
    expect(siteSummaries(r.db, null)).toEqual([]);
    expect(() => requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" })).toThrow(/no such site/);
  });
});
