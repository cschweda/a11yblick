import { expect, it } from "vitest";
import { createSite, ledgerTotals, openDb, presentTotals, recordFiles } from "../src/index.ts";
import type { Db } from "../src/index.ts";

const add = (db: Db, seq: number, kind: string, entry: unknown) =>
  db.prepare("insert into scan_ledger (seq, at, kind, site_id, scan_id, url, entry, prev_hash, hash) values (?, ?, ?, 1, 1, null, ?, ?, ?)").run(seq, `2026-12-20T00:00:0${seq}.000Z`, kind, JSON.stringify(entry), `h${seq - 1}`, `h${seq}`);

it("counts what the ledger holds, a part at a time, and afterwards only what is new", () => {
  const db = openDb(":memory:");
  expect(ledgerTotals(db, null)).toEqual({ totals: { seq: 0, since: null, pages: 0, checks: 0, scans: 0 }, done: true });
  add(db, 1, "page", { status: "scanned", result: { passed: 7, failed: 2, needsReview: 1, notApplicable: 9 } });
  add(db, 2, "page", { status: "failed", result: null });
  add(db, 3, "scan", { state: "completed", score: { passed: 7 } });
  add(db, 4, "scan", { state: "cancelled" });
  add(db, 5, "review", { status: "scanned" });
  const all = { seq: 5, since: "2026-12-20T00:00:01.000Z", pages: 1, checks: 10, scans: 1 };
  expect(ledgerTotals(db, null)).toEqual({ totals: all, done: true });
  let step = ledgerTotals(db, null, 2);
  expect(step.done).toBe(false);
  while (!step.done) step = ledgerTotals(db, step.totals, 2);
  expect(step.totals).toEqual(all);
  add(db, 6, "page", { status: "scanned", result: { passed: 1, failed: 0, needsReview: 0 } });
  expect(ledgerTotals(db, all).totals).toEqual({ ...all, seq: 6, pages: 2, checks: 11 });
  // A backup with fewer entries was restored.
  expect(ledgerTotals(db, { ...all, seq: 99 }).totals.pages).toBe(2);
});

it("counts the sites there are, and a file two of them link to once", () => {
  const db = openDb(":memory:");
  for (const name of ["one", "two"]) {
    const site = createSite(db, { name, baseUrl: `https://${name}.example.org/` }).id;
    const page = Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, ?, '2026-12-30', '2026-12-30')").run(site, `https://${name}.example.org/`).lastInsertRowid);
    recordFiles(db, site, page, ["https://files.example.org/a.pdf", `https://files.example.org/${name}.pdf`], ["https://files.example.org/hidden.pdf"]);
  }
  expect(presentTotals(db)).toEqual({ sites: 2, files: 3 });
});
