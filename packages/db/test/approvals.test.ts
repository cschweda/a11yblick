import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { approval, approvals, crossGroups, exportApprovals, finishScan, markIssue, openDb, passCross, passSymbols, reviewList, setVerdict, siteScore, startScan, storePage, upsertSite, withdrawCross } from "../src/index.ts";

// What people passed, act by act, and one pass for a group the third engine asks about (design §5.14, §10.8).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const LABEL = "ibm-aria_article_label_unique";
const card = (n: number, cls = "info-card") => `<article class="${cls}"><a href="/news/${n}">Story ${n}</a></article>`;
interface Item { at: string; html: string; check?: string; label?: string }

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (items: Item[], url = "https://one.test/", state: "completed" | "cancelled" = "completed") => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const asked = items.map((i) => ({ check: i.check ?? LABEL, title: "Each article must have a unique label", outcome: "needsReview", fingerprint: `fp-${i.at}`, nodePath: i.at, snippet: i.html, label: i.label ?? "ibm-only", criteria: ["2.4.1"], scored: true, kind: null, rules: [], foundBy: [], message: "Not unique" }));
    storePage(db, site, id, {
      url, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "2.4.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 },
      findings: asked.filter((f) => f.label !== "ibm-only"),
      crossCheck: { version: "4", answers: [], criteria: {}, failures: 0, unplaced: 0, alone: asked.filter((f) => f.label === "ibm-only") },
    } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, id, state);
  };
  const verdicts = () => Object.fromEntries(reviewList(db, site, { verdict: "all" }).rows.map((r) => [r.nodePath, r.verdict]));
  return { db, site, scan, verdicts };
}
const li = (n: number) => `/ul[1]/li[${n}]/article[1]`;

describe("one pass for a group only the third engine asks about", () => {
  it("covers those built the same way, says who and how, and can be taken back", () => {
    const { db, site, scan, verdicts } = rig();
    scan([{ at: li(1), html: card(1) }, { at: li(2), html: card(2) }, { at: li(3), html: card(3, "other") }, { at: "/main[1]/article[1]", html: card(4) }]);
    const { groups, total, passed } = crossGroups(db, site);
    expect({ total, passed }).toEqual({ total: 1, passed: { elements: 0, items: 0 } }); // one of a kind is judged in the list
    expect(groups[0]).toMatchObject({ check: LABEL, elements: 2, items: 2, pages: 1, html: card(1) });
    expect(reviewList(db, site, { alike: groups[0]!.key }).rows.map((r) => r.nodePath)).toEqual([li(1), li(2)]);
    expect(passCross(db, site, "ada@example.org", groups[0]!.key, groups[0]!.shown)).toBe(2);
    expect(verdicts()).toEqual({ [li(1)]: "pass", [li(2)]: "pass", [li(3)]: "unreviewed", "/main[1]/article[1]": "unreviewed" });
    expect(reviewList(db, site, { verdict: "pass" }).rows[0]).toMatchObject({ reviewer: "ada@example.org", basis: "cross" });
    expect(crossGroups(db, site)).toMatchObject({ total: 0, passed: { items: 2 } });
    expect(withdrawCross(db, site)).toBe(2);
    expect(Object.values(verdicts())).toEqual(Array(4).fill("unreviewed"));
  });
  it("is refused when the group is not what the person was shown", () => {
    const { db, site, scan } = rig();
    const two = [{ at: li(1), html: card(1) }, { at: li(2), html: card(2) }];
    scan(two);
    const { key, shown } = crossGroups(db, site).groups[0]!;
    scan([...two, { at: li(3), html: card(3) }]);
    expect(() => passCross(db, site, "ada@example.org", key, shown)).toThrow(/changed/);
    expect(() => passCross(db, site, "ada@example.org", "0123456789abcdef")).toThrow(/changed/);
  });
  it("is offered only for questions the way an element is built answers, and never for what an engine called a failure", () => {
    const { db, site, scan } = rig();
    scan([1, 2].flatMap((n) => [{ at: `/a[${n}]`, html: card(n), check: "ibm-text_contrast_sufficient" }, { at: `/b[${n}]`, html: card(n), check: "ibm-aria_region_label_unique" }, { at: `/c[${n}]`, html: card(n), label: "low-trust-review" }]));
    expect(crossGroups(db, site)).toMatchObject({ total: 0, groups: [] });
  });
  it("settles the check, holds while the element is built as it was, and is asked again when it is not", () => {
    const { db, site, scan, verdicts } = rig();
    scan([{ at: li(1), html: card(1) }, { at: li(2), html: card(2) }]);
    expect(siteScore(db, site).score).not.toBe(100);
    passCross(db, site, "ada@example.org", crossGroups(db, site).groups[0]!.key);
    expect(siteScore(db, site)).toMatchObject({ score: 100, waiting: 0 });
    scan([{ at: li(1), html: card(9) }, { at: li(2), html: card(2, "changed") }], undefined, "cancelled");
    expect(verdicts()).toEqual({ [li(1)]: "pass", [li(2)]: "pass" });
    scan([{ at: li(1), html: card(9) }, { at: li(2), html: card(2, "changed") }]);
    expect(verdicts()).toEqual({ [li(1)]: "pass", [li(2)]: "unreviewed" });
  });
});

describe("the record of manual approvals", () => {
  it("is empty when nobody approved anything", () => {
    const { db, site } = rig();
    expect(approvals(db, site)).toMatchObject({ total: 0, rows: [], people: [], ended: [], endedTotal: 0 });
  });
  it("has one row for one act, whatever it covers, the newest first", () => {
    const { db, site, scan } = rig();
    const back = (n: number) => `<a href="#r${n}" aria-label="Back to reference ${n}">↩</a>`;
    scan([{ at: li(1), html: card(1) }, { at: li(2), html: card(2) }, { at: "/x[1]", html: card(3) }, { at: "/a[1]", html: back(1), check: "label-in-name", label: "needs-review" }, { at: "/a[2]", html: back(2), check: "label-in-name", label: "needs-review" }, { at: "/r[1]", html: card(5), check: "focus-visible", label: "low-trust-review" }]);
    const idOf = (at: string) => reviewList(db, site, { verdict: "all" }).rows.find((r) => r.nodePath === at)!.id;
    passCross(db, site, "ada@example.org", crossGroups(db, site).groups[0]!.key);
    passSymbols(db, site, "ada@example.org");
    setVerdict(db, idOf("/r[1]"), "pass", "bo@example.org", "It shows a ring");
    setVerdict(db, idOf("/x[1]"), "fail", "bo@example.org");
    // Each act at a time of its own.
    const time = db.prepare("update review_items set reviewed_at = ? where check_id = ? and verdict = 'pass'");
    time.run("2026-12-27T10:00:00.000Z", LABEL);
    time.run("2026-12-27T11:00:00.000Z", "label-in-name");
    time.run("2026-12-27T12:00:00.000Z", "focus-visible");
    const list = approvals(db, site);
    expect(list.people).toEqual(["ada@example.org", "bo@example.org"]);
    expect(list.total).toBe(3); // a verdict that something is a failure is no approval
    expect(list.items).toBe(5);
    expect(list.rows).toMatchObject([
      { kind: "pass", by: "bo@example.org", at: "2026-12-27T12:00:00.000Z", check: "focus-visible", reason: "It shows a ring", basis: null, elements: 1, pages: 1 },
      { by: "ada@example.org", check: "label-in-name", basis: "symbol", elements: 2, items: 2 },
      { by: "ada@example.org", check: LABEL, basis: "cross", elements: 2, reason: null, criteria: ["2.4.1"] },
    ]);
    expect(approvals(db, site, { by: "bo@example.org" })).toMatchObject({ total: 1, people: ["ada@example.org", "bo@example.org"] });
    expect(approvals(db, site, { limit: 1, offset: 1 }).rows).toMatchObject([{ check: "label-in-name" }]);
    const one = approval(db, site, list.rows[2]!.key)!;
    expect(one).toMatchObject({ act: { check: LABEL, items: 2 }, total: 2 });
    expect(one.places.map((p) => [p.url, p.nodePath, p.snippet, p.present])).toEqual([["https://one.test/", li(1), card(1), true], ["https://one.test/", li(2), card(2), true]]);
    expect(approval(db, site, "p999999")).toBeNull();
    expect(approval(db, site, "nonsense")).toBeNull();
    expect(approval(db, site + 1, list.rows[2]!.key)).toBeNull();
    const file = [...exportApprovals(db, site).lines].join("");
    expect(file.match(/ada@example\.org/g)).toHaveLength(4);
    expect(file).toContain("It shows a ring");
  });
  it("keeps what has left the page, and says so", () => {
    const { db, site, scan } = rig();
    scan([{ at: li(1), html: card(1) }, { at: li(2), html: card(2) }]);
    passCross(db, site, "ada@example.org", crossGroups(db, site).groups[0]!.key);
    scan([{ at: li(1), html: card(1) }]);
    const [row] = approvals(db, site).rows;
    expect(row).toMatchObject({ items: 2, gone: 1 });
    expect(approval(db, site, row!.key)!.places.map((p) => p.present)).toEqual([true, false]);
  });
  it("names an approval that a scan ended, with who had given it", () => {
    const { db, site, scan } = rig();
    scan([{ at: li(1), html: card(1) }, { at: li(2), html: card(2) }]);
    passCross(db, site, "ada@example.org", crossGroups(db, site).groups[0]!.key);
    scan([{ at: li(1), html: card(1) }, { at: li(2), html: card(2, "changed") }]);
    expect(approvals(db, site)).toMatchObject({ total: 1, endedTotal: 1, ended: [{ by: "ada@example.org", check: LABEL, items: 1, on: expect.any(String), scan: expect.any(Number) }] });
  });
  it("has a false positive with its reason, and not one that was taken back", () => {
    const { db, site, scan } = rig();
    scan([{ at: "/i[1]", html: "<img>" }]);
    const last = (db.prepare("select max(id) as id from scans").get() as { id: number }).id;
    db.prepare("insert into issues (site_id, fingerprint, check_id, criteria, scored, state, first_seen_scan, last_seen_scan) values (?, 'f', 'image-alt', '[\"1.1.1\"]', 1, 'open', ?, ?)").run(site, last, last);
    const issue = (db.prepare("select id from issues").get() as { id: number }).id;
    const page = (db.prepare("select id from pages").get() as { id: number }).id;
    db.prepare("insert into occurrences (issue_id, page_id, node_path, snippet, found_by, agreement, criteria, state, first_seen_scan, last_seen_scan) values (?, ?, '/i[1]', '<img>', '[\"axe\"]', 'both-failed', '[\"1.1.1\"]', 'open', ?, ?)").run(issue, page, last, last);
    markIssue(db, issue, "false-positive", "It is described beside it", "bo@example.org");
    const list = approvals(db, site);
    expect(list.rows).toMatchObject([{ kind: "false-positive", issueId: issue, by: "bo@example.org", reason: "It is described beside it", elements: 1, pages: 1, gone: 0 }]);
    expect(approval(db, site, list.rows[0]!.key)!.places).toMatchObject([{ nodePath: "/i[1]", present: true }]);
    markIssue(db, issue, "open", "");
    expect(approvals(db, site).total).toBe(0);
  });
});
