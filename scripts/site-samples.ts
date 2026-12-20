// The sample reports on a11yblick.com (apps/site, /samples/): a real scan of
// the demo site, an invented library site with faults planted in it, written
// to apps/site/src/samples.json and a sample CSV. Nothing in them is typed.
//
//   node scripts/site-samples.ts
//
// Run it when the reports change shape, and commit what it writes.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { auth, engineFigures, exportReport, issueGroups, ledgerEntries, ledgerHead, pageList, requestScan, siteScore, verifyLedger } from "@a11yblick/db";
import { rig } from "../apps/worker/test/helpers.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const SHOWN = "https://library.example.org";

const r = await rig();
try {
  requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "samples" });
  await r.worker().drain();
  const shown = (text: string) => text.split(r.demo.origin).join(SHOWN);
  const score = siteScore(r.db, r.siteId);
  const groups = issueGroups(r.db, r.siteId, { state: "open", scored: "all" });
  const pages = pageList(r.db, r.siteId, { limit: 500 }).all;
  let csv = "";
  for (const line of exportReport(r.db, r.siteId, { state: "open", scored: "all" }).lines) csv += line;
  csv = shown(csv);
  const failing = ledgerEntries(r.db, { kind: "page", limit: 500 }).rows.find((row) => (JSON.parse(row.entry) as { result: { failed: number } | null }).result?.failed);
  const ended = ledgerEntries(r.db, { kind: "scan" }).rows[0]!;
  const accounts = auth.openAuthDb(":memory:");
  auth.ledgerCheckpoint(accounts, ledgerHead(r.db));
  const check = verifyLedger(r.db, auth.ledgerCheckpoints(accounts));
  const entry = (row: typeof ended) => ({ seq: row.seq, at: row.at, kind: row.kind, hash: row.hash, prevHash: row.prevHash, entry: JSON.parse(shown(row.entry)) as unknown });
  const samples = {
    madeOn: new Date().toISOString().slice(0, 10),
    site: { name: "Harbor County Library", address: `${SHOWN}/` },
    score: { score: score.score, passed: score.passed, failed: score.failed, needsReview: score.needsReview, pages: score.pagesIncluded },
    engines: engineFigures(r.db, r.siteId),
    findings: {
      total: groups.total,
      groups: groups.groups.map((g) => ({ criterion: g.criterion, title: g.title, level: g.level, pages: g.pages, elements: g.elements, issues: g.issues.map((i) => ({ title: i.title, foundBy: i.foundBy, owner: i.owner, pages: i.pages, elements: i.openOccurrences })) })),
    },
    pages: pages.map((p) => ({ url: shown(p.url), status: p.status, failedCriteria: p.failedCriteria, openIssues: p.openIssues, needsReview: p.needsReview })),
    csv: { file: "harbor-county-library-report.csv", rows: csv.trim().split("\r\n").length - 1 },
    ledger: { entries: check.entries, ok: check.ok, page: failing ? entry(failing) : null, scan: entry(ended) },
  };
  writeFileSync(`${root}apps/site/src/samples.json`, JSON.stringify(samples, null, 2) + "\n");
  mkdirSync(`${root}apps/site/static/samples`, { recursive: true });
  writeFileSync(`${root}apps/site/static/samples/${samples.csv.file}`, csv);
  console.log(`samples: score ${score.score}, ${groups.total} open issues on ${pages.length} pages, ${samples.csv.rows} report rows, ledger ${check.entries} entries (${check.ok ? "verified" : "NOT verified"})`);
} finally {
  await r.close();
}
