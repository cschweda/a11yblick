import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { auth, checkRecord, compareWithLedger, finishScan, openDb, passCounts, publicSummary, siteSummaries, startScan, storePage, upsertSite, verifyLedger } from "../src/index.ts";

// Somebody with the server's own access changes a stored result (design
// §9.1). The ledger refuses to be changed, but holds only if what the screens
// show is compared with it: found by the score verification of December 29, 2026.
const V = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const f = (outcome: string, check: string, criterion: string) => ({ check, criteria: [criterion], scored: true, kind: null, foundBy: ["axe"], fingerprint: check, nodePath: `/${check}[1]`, snippet: null, outcome, label: outcome === "failed" ? "axe-only" : "needs-review", rules: [{ engine: "axe", ruleId: check, outcome, message: "x" }] });
  const scan = startScan(db, site, { type: "full", trigger: "user", versions: V, pagesFound: 2, state: "scanning" });
  for (const path of ["", "b"])
    storePage(db, site, scan, { url: `https://one.test/${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "T", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [f("failed", "form-label", "4.1.2"), f("needsReview", "color-contrast", "1.4.3")], score: { criteria: [{ criterion: "4.1.2", outcome: "failed" }, { criterion: "1.4.3", outcome: "needsReview" }, { criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 1, needsReview: 1, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
  finishScan(db, scan, "completed");
  return { db, scan };
}

describe("what the screens show, compared with the ledger", () => {
  it("agrees after a scan, questions for a person among it", async () => {
    expect(await compareWithLedger(rig().db)).toMatchObject({ ok: true, pages: 2, same: 2, before: 0, differ: [], differing: 0 });
  });

  it("finds a failure that was turned into a pass in the database, although the ledger itself is whole", async () => {
    const { db } = rig();
    db.exec("update page_results set failed = 0, passed = 2, pairs = replace(pairs, '\"failed\"', '\"passed\"'); update occurrences set state = 'fixed'; update issues set state = 'fixed'");
    expect(siteSummaries(db, null)[0]!.score).toBeGreaterThan(50);
    expect(verifyLedger(db).ok).toBe(true);
    const check = await compareWithLedger(db);
    expect(check).toMatchObject({ ok: false, differing: 2 });
    expect(check.differ[0]).toMatchObject({ url: "https://one.test/", criteria: ["4.1.2"] });
  });

  it("finds a changed count, a question made a pass, and a result no scan wrote", async () => {
    for (const change of ["update page_results set failed = 0 where id = 1", "update page_results set pairs = json_set(pairs, '$.\"1.4.3\".outcome', 'passed', '$.\"1.4.3\".asks', json('[]')) where id = 1", "update pages set url = 'https://one.test/made-up' where id = 1", "update page_results set pairs = '{}' where id = 1"]) {
      const { db } = rig();
      db.exec(change);
      expect(await compareWithLedger(db), change).toMatchObject({ ok: false, differing: 1 });
    }
  });

  it("keeps what the daily check found where the worker cannot reach, and says it on the public summary in counts", async () => {
    const { db } = rig();
    const accounts = auth.openAuthDb(":memory:");
    const summary = () => publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [1] }, undefined, { record: auth.recordCheck(accounts) }).record;
    expect(summary()).toBeNull();
    await checkRecord(db, accounts);
    expect(summary()).toMatchObject({ ok: true, pages: 2, same: 2, differing: 0 });
    expect(auth.ledgerCheckpoints(accounts)).toHaveLength(1);
    db.exec("update page_results set failed = 0 where id = 1");
    await checkRecord(db, accounts);
    expect(summary()).toMatchObject({ ok: false, differing: 1 });
    expect(JSON.stringify(summary())).not.toContain("one.test");
  });

  it("counts what the passes people gave rest on", () => {
    const { db } = rig();
    expect(passCounts(db, [1])).toEqual({ total: 0, people: 0, measured: 0, measuredBelow: 0, focusClear: 0, focusFaint: 0, judged: 0 });
    db.exec("update review_items set verdict = 'pass', reviewer = 'ada@example.org', measured_meets = case page_id when 1 then 1 else 0 end");
    expect(passCounts(db, [1])).toMatchObject({ total: 2, people: 1, measured: 1, measuredBelow: 1, judged: 0 });
    expect(passCounts(db, [])).toMatchObject({ total: 0 });
  });
});
