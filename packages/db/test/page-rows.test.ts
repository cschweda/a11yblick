import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { cancelScan, finishScan, issueList, markIssue, openDb, pageDetail, pageList, reviewList, setVerdict, startScan, storePage, upsertSite } from "../src/index.ts";

// A page's row in the list of pages is of one moment: its last completed scan.
// While another scan reads the site, no figure in it may run ahead of the others.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const URL_ = "https://one.test/";
const broken = (fingerprint: string) => ({ check: "image-alt", criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint, nodePath: `/${fingerprint}[1]`, snippet: "<img>", outcome: "failed", label: "axe-only" });
const asked = (fingerprint: string) => ({ check: "image-of-text", criteria: ["1.4.5"], scored: true, kind: null, rules: [], foundBy: [], fingerprint, nodePath: `/${fingerprint}[1]`, snippet: "<img>", outcome: "needsReview", label: "own-review" });

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: URL_ }).id;
  const start = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
  const store = (scan: number, findings: { outcome: string }[], status = "scanned") => {
    const failed = findings.some((f) => f.outcome === "failed");
    const waits = findings.some((f) => f.outcome === "needsReview");
    const criteria = [{ criterion: "1.1.1", outcome: failed ? "failed" : "passed" }, { criterion: "1.4.5", outcome: waits ? "needsReview" : "passed", passed: 0 }, { criterion: "1.3.1", outcome: "passed" }];
    storePage(db, site, scan, { url: URL_, status, statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], imageText: { asked: [], unread: 0 }, findings, score: status === "scanned" ? { criteria, passed: 1, failed: failed ? 1 : 0, needsReview: waits ? 1 : 0, notApplicable: 0 } : null } as never, { map: loadRuleMap(), versionsChanged: false });
  };
  const scan = (findings: { outcome: string }[], status?: string) => {
    const id = start();
    store(id, findings, status);
    finishScan(db, id, "completed");
  };
  const row = (status?: string) => {
    const { failedCriteria, waitingCriteria, openIssues, needsReview, pageScore, lastScanned } = pageList(db, site, status ? { status } : {}).rows[0]!;
    return { failedCriteria, waitingCriteria, openIssues, needsReview, pageScore, lastScanned };
  };
  return { db, site, start, store, scan, row };
}

describe("a page's row in the list", () => {
  it("does not change while a scan reads the page again, and changes whole when it ends", () => {
    const { db, site, scan, start, store, row } = rig();
    scan([broken("a"), broken("b"), asked("c")]);
    const before = row();
    expect(before).toMatchObject({ failedCriteria: 1, waitingCriteria: 1, openIssues: 2, needsReview: 1 });
    const running = start();
    store(running, [broken("b"), broken("d"), broken("e"), asked("f"), asked("g")]);
    expect(row()).toEqual(before);
    expect(pageDetail(db, 1)!.row).toMatchObject({ openIssues: 2, needsReview: 1 });
    finishScan(db, running, "completed");
    expect(row()).toMatchObject({ failedCriteria: 1, openIssues: 3, needsReview: 2 });
    expect(pageList(db, site, { sort: "issues" }).rows[0]!.openIssues).toBe(3);
  });

  it("nor when everything found before is gone from the page, until the scan ends", () => {
    const { db, scan, start, store, row } = rig();
    scan([broken("a"), asked("c")]);
    const before = row();
    const running = start();
    store(running, []);
    expect(row()).toEqual(before);
    cancelScan(db, running);
    finishScan(db, running, "cancelled");
    expect(row()).toEqual(before);
    scan([]);
    expect(row()).toMatchObject({ failedCriteria: 0, waitingCriteria: 0, openIssues: 0, needsReview: 0, pageScore: 100 });
  });

  it("follows a person's decision at once: a verdict, a false positive, a problem taken on", () => {
    const { db, site, scan, row } = rig();
    scan([broken("a"), broken("b"), asked("c")]);
    setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ada@example.org");
    expect(row()).toMatchObject({ needsReview: 0, waitingCriteria: 0 });
    const [first, second] = issueList(db, site).rows;
    markIssue(db, first!.id, "false-positive", "Not so.", "ada@example.org");
    expect(row()).toMatchObject({ openIssues: 1, failedCriteria: 1 });
    markIssue(db, second!.id, "acknowledged", "Known.", "ada@example.org");
    expect(row()).toMatchObject({ openIssues: 0, failedCriteria: 1 });
  });

  it("counts nothing on a page that is gone", () => {
    const { scan, row } = rig();
    scan([broken("a"), asked("c")]);
    scan([], "gone");
    expect(row("gone")).toMatchObject({ openIssues: 0, needsReview: 0 });
  });
});

describe("an address that scans leave out", () => {
  it.each(["skipped", "gone", "not-html", "redirected-out"])("(%s) is counted and not listed, is found by its status, and shows no figures of an old scan", (status) => {
    const { db, site, start, store } = rig();
    const first = start();
    store(first, [broken("a")]);
    finishScan(db, first, "completed");
    expect(pageList(db, site)).toMatchObject({ total: 1, leftOut: 0 });
    const second = start();
    store(second, [], status);
    finishScan(db, second, "completed");
    expect(pageList(db, site)).toMatchObject({ total: 0, leftOut: 1, rows: [] });
    expect(pageList(db, site, { status: "left-out" }).total).toBe(1);
    expect(pageList(db, site, { status }).rows[0]).toMatchObject({ status, included: false, pageScore: null, failedCriteria: 0, waitingCriteria: 0, openIssues: 0, needsReview: 0 });
  });

  it("is not a page a scan failed to read: that one stays in the list", () => {
    const { db, site, scan } = rig();
    scan([broken("a")]);
    scan([], "failed");
    expect(pageList(db, site)).toMatchObject({ total: 1, leftOut: 0 });
    expect(pageList(db, site, { status: "left-out" }).total).toBe(0);
  });
});
