import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GENESIS, LEDGER_YEARS, auth, deleteSite, entryHash, issueList, ledgerCsvRow, ledgerEntries, ledgerHead, ledgerHeadFor, markIssue, pageList, pruneLedger, purgeDeletedSites, requestScan, siteScore, verifyLedger, LEDGER_HEADER } from "@a11yblick/db";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// The scan ledger (design §9.1): what every scan found on every page, written
// once, each entry carrying the hash of the one before it.

let r: Rig;
beforeAll(async () => {
  r = await rig();
  requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
  await r.worker().drain();
}, 120_000);
afterAll(() => r.close());

describe("the scan ledger", () => {
  it("has one entry for every page the scan read, and one for the scan, with the score it settled", () => {
    const pages = ledgerEntries(r.db, { kind: "page", limit: 5000 });
    expect(pages.total).toBe(pageList(r.db, r.siteId).total);
    const scans = ledgerEntries(r.db, { kind: "scan" });
    expect(scans.total).toBe(1);
    const scan = JSON.parse(scans.rows[0]!.entry) as { state: string; pagesRead: number; score: { score: number; passed: number; failed: number }; site: { address: string } };
    const score = siteScore(r.db, r.siteId);
    expect(scan.state).toBe("completed");
    expect(scan).toMatchObject({ pagesTried: pages.total, pagesRead: pageList(r.db, r.siteId, { status: "scanned" }).total });
    expect(scan.score).toMatchObject({ score: score.score, passed: score.passed, failed: score.failed });
    // The page entries add up to the score, as the score itself does.
    const sum = pages.rows.map((row) => JSON.parse(row.entry) as { result: { passed: number; failed: number } | null }).reduce((n, e) => ({ passed: n.passed + (e.result?.passed ?? 0), failed: n.failed + (e.result?.failed ?? 0) }), { passed: 0, failed: 0 });
    expect(sum).toEqual({ passed: score.passed, failed: score.failed });
  });

  it("says, for a page, what each criterion came to, what each engine said and which checks failed", () => {
    const row = ledgerEntries(r.db, { kind: "page", limit: 5000 }).rows.find((e) => (JSON.parse(e.entry) as { result: { failed: number } | null }).result?.failed);
    expect(row).toBeDefined();
    const entry = JSON.parse(row!.entry) as { url: string; status: string; versions: { alfa: string; axe: string }; result: { criteria: Record<string, string>; engines: Record<string, unknown[]>; failures: { check: string; criteria: string[]; foundBy: string[]; elements: number }[] } };
    expect(entry.status).toBe("scanned");
    expect(entry.versions.alfa).toBeTruthy();
    expect(entry.versions.axe).toBeTruthy();
    expect(Object.values(entry.result.criteria)).toContain("F");
    expect(Object.keys(entry.result.engines).length).toBeGreaterThan(0);
    expect(entry.result.failures.length).toBeGreaterThan(0);
    expect(entry.result.failures[0]!.elements).toBeGreaterThan(0);
    // No snippet of the page, and so no personal data, is in the ledger.
    expect(row!.entry).not.toMatch(/<[a-z]+[ >]/);
    expect(ledgerCsvRow(row!)).toHaveLength(LEDGER_HEADER.length);
  });

  it("is a chain: every entry follows from the one before, from the first", () => {
    const all = ledgerEntries(r.db, { limit: 5000 }).rows.reverse();
    expect(all[0]!.prevHash).toBe(GENESIS);
    for (let i = 0; i < all.length; i++) {
      expect(all[i]!.seq).toBe(i + 1);
      if (i) expect(all[i]!.prevHash).toBe(all[i - 1]!.hash);
      expect(entryHash(all[i]!)).toBe(all[i]!.hash);
    }
    const check = verifyLedger(r.db);
    expect(check).toMatchObject({ ok: true, entries: all.length, brokenAt: null });
    expect(check.head!.hash).toBe(ledgerHead(r.db)!.hash);
    // A report of one site refers to that site's newest entry, and a site with no entry has none.
    expect(ledgerHeadFor(r.db, r.siteId)).toEqual(ledgerEntries(r.db, { siteId: r.siteId, limit: 1 }).rows.map((e) => ({ seq: e.seq, hash: e.hash, at: e.at }))[0]);
    expect(ledgerHeadFor(r.db, r.siteId + 999)).toBeNull();
  });

  it("refuses, in the database itself, to change an entry or delete one before its time", () => {
    expect(() => r.db.prepare("update scan_ledger set entry = '{}' where seq = 1").run()).toThrow(/append-only/);
    expect(() => r.db.prepare("delete from scan_ledger where seq = 1").run()).toThrow(/is kept/);
    expect(pruneLedger(r.db)).toBe(0);
    expect(LEDGER_YEARS).toBeGreaterThanOrEqual(7);
  });

  it("records a score moved by a person's decision, as that", () => {
    const issue = issueList(r.db, r.siteId, { state: "open", scored: "yes" }).rows[0]!;
    markIssue(r.db, issue.id, "false-positive", "The element is decorative and hidden from assistive technology.", "reviewer@example.org");
    const review = ledgerEntries(r.db, { kind: "review" });
    expect(review.total).toBe(1);
    expect((JSON.parse(review.rows[0]!.entry) as { score: { falsePositives: number } }).score.falsePositives).toBeGreaterThan(0);
    expect(verifyLedger(r.db).ok).toBe(true);
  });

  it("outlives the site it describes", () => {
    const before = ledgerEntries(r.db, { siteId: r.siteId }).total;
    deleteSite(r.db, r.siteId);
    purgeDeletedSites(r.db);
    expect(ledgerEntries(r.db, { siteId: r.siteId }).total).toBe(before);
    expect(verifyLedger(r.db).ok).toBe(true);
  });
});

describe("a ledger that has been tampered with", () => {
  // Someone with the database file can drop the triggers. The hashes are for them.
  const tamper = (sql: string) => {
    r.db.exec("drop trigger if exists scan_ledger_never_changes; drop trigger if exists scan_ledger_is_kept;");
    r.db.exec(sql);
  };

  it("shows where: a changed entry does not match its hash", () => {
    const accounts = auth.openAuthDb(":memory:");
    expect(auth.ledgerCheckpoint(accounts, ledgerHead(r.db))).toBe(true);
    expect(auth.ledgerCheckpoint(accounts, ledgerHead(r.db))).toBe(false);
    const good = verifyLedger(r.db, auth.ledgerCheckpoints(accounts));
    expect(good).toMatchObject({ ok: true, checkpoints: 1 });

    tamper(`update scan_ledger set entry = replace(entry, '"status":"scanned"', '"status":"blocked"') where seq = 3`);
    expect(verifyLedger(r.db)).toMatchObject({ ok: false, brokenAt: { seq: 3, why: "its content does not match its hash" } });

    // Rewriting every hash from there on makes the chain hold again, and the checkpoint catches it.
    const rehash = (from: number) => {
      let prev = from === 1 ? GENESIS : (r.db.prepare("select hash from scan_ledger where seq = ?").get(from - 1) as { hash: string }).hash;
      for (const e of r.db.prepare("select seq, at, kind, site_id as siteId, scan_id as scanId, url, entry from scan_ledger where seq >= ? order by seq").all(from) as { seq: number; at: string; kind: string; siteId: number; scanId: number | null; url: string | null; entry: string }[]) {
        const hash = entryHash({ ...e, prevHash: prev });
        r.db.prepare("update scan_ledger set prev_hash = ?, hash = ? where seq = ?").run(prev, hash, e.seq);
        prev = hash;
      }
    };
    rehash(3);
    expect(verifyLedger(r.db).ok).toBe(true);
    expect(verifyLedger(r.db, auth.ledgerCheckpoints(accounts))).toMatchObject({ ok: false, checkpointMismatch: { why: "it is not the entry that was recorded when it was written" } });

    // Moving an entry to another page without touching its content shows too: the hash covers the whole row.
    tamper("update scan_ledger set url = 'https://elsewhere.example/' where seq = 4");
    expect(verifyLedger(r.db).brokenAt).toMatchObject({ seq: 4, why: "its content does not match its hash" });
    rehash(4);

    // Cutting off the beginning: nothing shows those entries were old enough to remove.
    const first = r.db.prepare("select seq, hash, at from scan_ledger where seq = 1").get() as { seq: number; hash: string; at: string };
    tamper("delete from scan_ledger where seq = 1");
    expect(verifyLedger(r.db)).toMatchObject({ ok: false, brokenAt: { seq: 2 } });
    // A checkpoint of the removed entry, read while it is young, does not excuse it...
    expect(verifyLedger(r.db, [first]).ok).toBe(false);
    // ...and read once it is older than the retention period, it does: that is what pruning leaves.
    const later = new Date(new Date(first.at).getTime() + (LEDGER_YEARS + 1) * 366 * 86_400_000);
    expect(verifyLedger(r.db, [first], later)).toMatchObject({ ok: true, brokenAt: null });

    // Removing an entry from the middle, or from the end.
    const head = ledgerHead(r.db)!;
    tamper(`delete from scan_ledger where seq = ${head.seq}`);
    // (The head was noted recently by the trusted side's clock, so its entry may not be missing.)
    expect(verifyLedger(r.db, [first, { ...head, at: later.toISOString() }], later)).toMatchObject({ ok: false, checkpointMismatch: { seq: head.seq } });
    tamper("delete from scan_ledger where seq = 5");
    expect(verifyLedger(r.db, [first], later).brokenAt).toMatchObject({ seq: 6 });
  });
});
