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
  const run = () => {
    const scan = startScan(db, site, { type: "full", trigger: "user", versions: V, pagesFound: 2, state: "scanning" });
  for (const path of ["", "b"])
    storePage(db, site, scan, { url: `https://one.test/${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "T", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [f("failed", "form-label", "4.1.2"), f("needsReview", "color-contrast", "1.4.3")], score: { criteria: [{ criterion: "4.1.2", outcome: "failed" }, { criterion: "1.4.3", outcome: "needsReview" }, { criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 1, needsReview: 1, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    return scan;
  };
  const scan = run();
  return { db, scan, again: run };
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

  it.each([
    ["a changed count", "update page_results set failed = 0 where id = 1"],
    ["a question made a pass", "update page_results set pairs = json_set(pairs, '$.\"1.4.3\".outcome', 'passed', '$.\"1.4.3\".asks', json('[]')) where id = 1"],
    ["a question answered by one of another page", "update page_results set pairs = json_set(pairs, '$.\"1.4.3\".outcome', 'passed', '$.\"1.4.3\".asks', json('[2]')) where id = 1"],
    ["no outcomes at all", "update page_results set pairs = '{}' where id = 1"],
    ["a result that is not JSON", "update page_results set pairs = 'x' where id = 1"],
    ["an outcome the score would drop, written as the ledger writes a failure", "update page_results set pairs = json_set(pairs, '$.\"4.1.2\".outcome', 'F') where id = 1"],
    ["a result that was deleted", "delete from page_results where id = 1"],
    ["a date from before the ledger", "update page_results set failed = 0, created_at = '2000-01-01T00:00:00Z' where id = 1"],
  ])("finds %s", async (_what, change) => {
    const { db } = rig();
    db.exec(change);
    expect(await compareWithLedger(db)).toMatchObject({ ok: false, differing: 1 });
  });

  it("finds a page under another address, and one that was removed", async () => {
    const { db } = rig();
    db.exec("update pages set url = 'https://one.test/made-up' where id = 1");
    expect((await compareWithLedger(db)).differ.map((d) => d.why)).toEqual(["no scan recorded this result", "a page that a scan recorded is no longer in the database"]);
  });

  it("finds that the newest scan was called off afterwards, so that an older result shows", async () => {
    const { db, again } = rig();
    const newest = again();
    expect(await compareWithLedger(db)).toMatchObject({ ok: true, same: 2 });
    db.prepare("update scans set state = 'cancelled' where id = ?").run(newest);
    expect(await compareWithLedger(db)).toMatchObject({ ok: false, differing: 2 });
  });

  it("tells the scans of two sites apart when the number of a deleted one is given again", async () => {
    const { db, scan } = rig();
    db.exec("delete from sites");
    const site = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
    expect(startScan(db, site, { type: "full", trigger: "user", versions: V, pagesFound: 1, state: "scanning" })).toBe(scan);
    expect(await compareWithLedger(db)).toMatchObject({ ok: true, differing: 0 });
  });

  it("does not let results move to a time before the ledger", async () => {
    const { db } = rig();
    const accounts = auth.openAuthDb(":memory:");
    await checkRecord(db, accounts);
    const held = (db.prepare("select name from pragma_table_info('pages') where name not in ('id', 'site_id', 'url')").all() as { name: string }[]).map((c) => c.name).join(", ");
    const columns = (db.prepare("select name from pragma_table_info('scans') where name <> 'id'").all() as { name: string }[]).map((c) => c.name).join(", ");
    db.exec(`insert into scans (id, ${columns}) select 0, ${columns} from scans where id = 1; insert into pages (site_id, url, ${held}) select site_id, 'https://one.test/moved', ${held} from pages where id = 1`);
    const kept = (db.prepare("select name from pragma_table_info('page_results') where name not in ('id', 'page_id', 'scan_id')").all() as { name: string }[]).map((c) => c.name).join(", ");
    db.exec(`insert into page_results (page_id, scan_id, ${kept}) select (select max(id) from pages), 0, ${kept} from page_results where id = 1`);
    expect((await checkRecord(db, accounts)).check).toMatchObject({ ok: false, before: 0, differing: 1 });
    expect((await checkRecord(db, accounts)).check.ok).toBe(false); // and not forgotten the next day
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
    expect(passCounts(db, [1])).toEqual({ total: 0, people: 0, measured: 0, measuredBelow: 0, measuredEarlier: 0, focusClear: 0, focusFaint: 0, judged: 0 });
    db.exec("update review_items set verdict = 'pass', reviewer = 'ada@example.org', measured_meets = case page_id when 1 then 1 else 0 end");
    expect(passCounts(db, [1])).toMatchObject({ total: 2, people: 1, measured: 1, measuredBelow: 1, judged: 0 });
    expect(passCounts(db, [])).toMatchObject({ total: 0 });
  });
});
