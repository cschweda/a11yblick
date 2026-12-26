import { describe, expect, it } from "vitest";
import { GENESIS, LEDGER_HEADER, entryHash, exportLedger, ledgerEntries, openDb, pruneLedger } from "../src/index.ts";
import type { Db, LedgerFilter } from "../src/index.ts";

// The ledger's download: one row for each entry the filter takes, newest
// first, read in parts of 1,000 while the scanner goes on writing.

const minute = 60_000;
const start = Date.parse("2026-01-01T00:00:00.000Z");
const at = (seq: number) => new Date(start + seq * minute).toISOString();
const address = (seq: number) => `https://s${seq % 3}.example.org/p${seq % 7}`;

function write(db: Db, seq: number, when = at(seq)): void {
  const prev = (db.prepare("select hash from scan_ledger order by seq desc limit 1").get() as { hash: string } | undefined)?.hash ?? GENESIS;
  const kind = seq % 500 === 0 ? "review" : seq % 100 === 0 ? "scan" : "page";
  const e = { prevHash: prev, seq, at: when, kind, siteId: seq % 3, scanId: kind === "review" ? null : Math.ceil(seq / 100), url: kind === "page" ? address(seq) : null, entry: seq % 911 === 0 ? "not JSON" : JSON.stringify({ site: { name: '=a "site", quoted', address: "https://example.org/" }, status: "scanned", result: { passed: seq, failed: 0, needsReview: 0, failures: [] } }) };
  db.prepare("insert into scan_ledger (seq, at, kind, site_id, scan_id, url, entry, prev_hash, hash) values (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(e.seq, e.at, e.kind, e.siteId, e.scanId, e.url, e.entry, e.prevHash, entryHash(e));
}

function ledger(entries: number, when: (seq: number) => string = at): Db {
  const db = openDb(":memory:");
  db.exec("begin");
  for (let seq = 1; seq <= entries; seq++) write(db, seq, when(seq));
  db.exec("commit");
  return db;
}

/** The entry numbers of a download, in its order. `during` runs once the first part has begun to be sent. */
function sent(db: Db, filter: LedgerFilter = {}, during?: () => void): number[] {
  const out: number[] = [];
  for (const line of exportLedger(db, filter).lines) {
    if (line.startsWith("\uFEFF")) continue;
    out.push(Number(line.slice(0, line.indexOf(","))));
    if (out.length === 500) during?.();
  }
  return out;
}

const down = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe("the ledger's download", () => {
  it("holds, for every filter, exactly the entries the ledger screen lists, in the same order", () => {
    const db = ledger(3500);
    const filters: LedgerFilter[] = [{}, { siteId: 1 }, { siteId: 99 }, { scanId: 7 }, { kind: "page" }, { kind: "review" }, { url: address(4) }, { from: "2026-01-02" }, { to: "2026-01-02" }, { from: "2026-01-02", to: "2026-01-02" }, { siteId: 1, kind: "page", from: "2026-01-01", to: "2026-01-02" }, { siteId: 1, scanId: 7, url: address(604) }];
    for (const filter of filters) {
      const listed: number[] = [];
      for (let offset = 0; offset < 3500; offset += 100) listed.push(...ledgerEntries(db, { ...filter, limit: 100, offset }).rows.map((r) => r.seq));
      expect(listed).toHaveLength(ledgerEntries(db, filter).total);
      expect(sent(db, filter), JSON.stringify(filter)).toEqual(listed);
    }
  });

  it("ends where the ledger does, whether or not its last part is full", () => {
    for (const n of [0, 1, 999, 1000, 1001, 2000]) expect(sent(ledger(n)), String(n)).toEqual(n ? down(n, 1) : []);
    expect([...exportLedger(ledger(0), {}).lines]).toEqual([`\uFEFF${LEDGER_HEADER.join(",")}\r\n`]);
  });

  it("repeats no entry when others are written while it is sent", () => {
    const db = ledger(2500);
    // The new ones are newer than where the download began: they are for the next one.
    expect(
      sent(db, {}, () => {
        for (let seq = 2501; seq <= 2530; seq++) write(db, seq);
      }),
    ).toEqual(down(2500, 1));
    expect(sent(db)).toEqual(down(2530, 1));
  });

  it("leaves out only what retention removed while it was sent", () => {
    // Entries 1 to 300 are past their time; so are 2301 to 2400, written while the server's clock was wrong.
    const old = (seq: number) => (seq <= 300 || (seq > 2300 && seq <= 2400) ? `2001-01-01T00:00:00.${String(seq % 1000).padStart(3, "0")}Z` : at(seq));
    const db = ledger(2500, old);
    // The part that was read before the removal is sent whole.
    expect(sent(db, {}, () => expect(pruneLedger(db, new Date("2026-06-01"))).toBe(400))).toEqual(down(2500, 301));
    expect(sent(db)).toEqual([...down(2500, 2401), ...down(2300, 301)]);
  });

  it("reads each part once: it neither counts the ledger nor steps over the parts before", () => {
    const db = ledger(2500);
    const asked: string[] = [];
    const prepare = db.prepare.bind(db);
    db.prepare = ((sql: string) => (asked.push(sql), prepare(sql))) as Db["prepare"];
    expect(sent(db)).toHaveLength(2500);
    expect(asked).toHaveLength(3);
    for (const sql of asked) expect(sql).not.toMatch(/count\(|offset/);
  });
});
