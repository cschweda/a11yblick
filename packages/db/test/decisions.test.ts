import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { finishScan, issueList, ledgerCsvRow, ledgerEntries, markIssue, onProof, openDb, publicSummary, reviewList, scoreHistory, setVerdict, startScan, storePage, upsertSite } from "../src/index.ts";

// The sixth audit: what a person with an editor's account could do to a site's
// history and to the ledger, and what is asked about a page on Proof.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "3" } as never;
const URL_ = "https://one.test/";
const finding = (outcome: "failed" | "needsReview") => ({ check: "image-alt", criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint: outcome, nodePath: "/img[1]", snippet: "<img>", outcome, label: outcome === "failed" ? "axe-only" : "needs-review" });

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: URL_ }).id;
  const scan = (outcome: "failed" | "needsReview") => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const failed = outcome === "failed" ? 1 : 0;
    storePage(db, site, id, { url: URL_, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [finding(outcome)], score: { criteria: [{ criterion: "1.1.1", outcome: failed ? "failed" : "passed" }, { criterion: "1.4.3", outcome: "passed" }], passed: 2 - failed, failed, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, id, "completed");
  };
  const shown = () => publicSummary(db, { enabled: true, owner: "", contactName: "", contactEmail: "", siteIds: [site] } as never).sites[0]!;
  return { db, site, scan, shown };
}

describe("decisions and the record of a site", () => {
  it("however many there are, the scans stay in the public history", () => {
    const { db, site, scan, shown } = rig();
    scan("needsReview");
    const item = reviewList(db, site).rows[0]!.id;
    for (let i = 0; i < 210; i++) setVerdict(db, item, i % 2 ? "unreviewed" : "pass", "ed@example.org");
    expect(shown().trend).toHaveLength(1);
    expect(scoreHistory(db, site).filter((p) => p.cause === "scan")).toHaveLength(1);
  });

  it("the first score is the first there ever was, not the oldest of the newest two hundred", () => {
    const { db, site, scan, shown } = rig();
    scan("failed");
    const add = db.prepare("insert into score_history (site_id, at, score, cause, passed, failed, needs_review, pages_excluded, false_positives, pages_included, provisional, pages_not_read) values (?, ?, ?, 'scan', 1, 1, 0, 0, 0, 1, 0, 0)");
    for (let i = 0; i < 250; i++) add.run(site, new Date(Date.UTC(2027, 0, 1 + i)).toISOString(), 60 + (i % 30));
    const { first, trend } = shown();
    expect(first!.score).toBe(50);
    expect(trend[0]!.score).toBe(50);
    expect(trend.length).toBeLessThanOrEqual(200);
  });

  it("the same decision made again writes nothing more to the ledger", () => {
    const { db, site, scan } = rig();
    scan("failed");
    const issue = issueList(db, site).rows[0]!.id;
    for (let i = 0; i < 5; i++) markIssue(db, issue, "false-positive", "The picture is decoration.", "ed@example.org");
    expect(ledgerEntries(db, { siteId: site }).rows.filter((e) => e.kind === "review")).toHaveLength(1);
    markIssue(db, issue, "open", "", "ed@example.org");
    expect(ledgerEntries(db, { siteId: site }).rows.filter((e) => e.kind === "review")).toHaveLength(2);
  });

  it("a verdict's entry in the ledger names nobody: who gave it is in the audit log", () => {
    const { db, site, scan } = rig();
    scan("needsReview");
    setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ed@example.org");
    const entry = ledgerEntries(db, { siteId: site }).rows.find((e) => e.kind === "review")!;
    expect(entry.entry).not.toContain("ed@example.org");
  });

  it("an entry that cannot be read is shown as that, and does not stop the download", () => {
    for (const entry of ["not json", "[]", "null", '{"result":{}}', '{"result":{"failures":{}}}', '{"result":{"failures":[{"check":"a"}]}}', '{"site":"x"}', '{"score":[]}']) {
    const row = { seq: 1, at: "2027-01-01T00:00:00.000Z", kind: "page", siteId: 1, scanId: 1, url: URL_, entry, hash: "h", prevHash: "p" };
    expect(ledgerCsvRow(row as never)).toContain("unreadable entry");
    }
  });

  it("whether a page is on Proof is answered from that page alone", () => {
    const { db, site, scan } = rig();
    expect(onProof(db, site, URL_)).toBeNull();
    scan("failed");
    expect(onProof(db, site, URL_)).toEqual(expect.any(Number));
    expect(onProof(db, site, "https://one.test/other")).toBeNull();
    db.prepare("update page_attempts set status = 'gone'").run();
    expect(onProof(db, site, URL_)).toBeNull();
  });
});
