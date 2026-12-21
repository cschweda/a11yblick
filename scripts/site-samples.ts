// The sample reports on a11yblick.com (apps/site, /samples/): a real scan of
// the demo site, an invented library site with faults planted in it, written
// to apps/site/src/samples.json and a sample CSV. Nothing in them is typed.
//
//   node scripts/site-samples.ts
//
// Run it when the reports change shape, and commit what it writes.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { auth, engineDetail, engineFigures, exportReport, issueDetail, issueGroups, pageDetail, ledgerEntries, ledgerHead, pageList, requestScan, siteScore, verifyLedger } from "@a11yblick/db";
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
  // What a row opens onto: an issue's explanation and every element it is on; a
  // page's criteria and findings; what each engine alone failed. The same views
  // the app's own screens read.
  const SHOWN_ELEMENTS = 25;
  const slugs = new Map<number, string>();
  groups.groups.flatMap((g) => g.issues).forEach((i) => slugs.has(i.id) || slugs.set(i.id, `issue-${slugs.size + 1}`));
  const pageSlug = new Map(pages.map((p, n) => [p.id, `page-${n + 1}`]));
  const issueOf = (id: number) => {
    const d = issueDetail(r.db, id, { limit: SHOWN_ELEMENTS })!;
    return {
      slug: slugs.get(id)!,
      title: d.title,
      foundBy: d.foundBy,
      owner: d.owner,
      pages: d.pages,
      elements: d.openOccurrences,
      scored: d.scored,
      wrong: d.help.wrong,
      fix: d.help.fix,
      helpUrl: d.help.url,
      criteria: d.criteriaInfo,
      rules: d.rules,
      act: d.act,
      occurrencesTotal: d.occurrencesTotal,
      occurrences: d.occurrenceRows.map((o) => ({ page: pageSlug.get(o.pageId) ?? null, url: shown(o.url), nodePath: o.nodePath, snippet: o.snippet === null ? null : shown(o.snippet), foundBy: o.foundBy, state: o.state })),
    };
  };
  const pageOf = (id: number) => {
    const d = pageDetail(r.db, id)!;
    return {
      slug: pageSlug.get(id)!,
      url: shown(d.url),
      status: d.row.status,
      failedCriteria: d.row.failedCriteria,
      openIssues: d.row.openIssues,
      needsReview: d.row.needsReview,
      criteria: d.criteria.map((c) => ({ id: c.id, title: c.title, level: c.level, outcome: c.outcome })),
      findings: d.findings.filter((f) => f.state === "open").map((f) => ({ issue: slugs.get(f.issueId) ?? null, title: f.title, nodePath: f.nodePath, snippet: f.snippet === null ? null : shown(f.snippet), foundBy: f.foundBy, scored: f.scored })),
    };
  };
  const failedBy = (engine: "alfa" | "axe") => {
    const d = engineDetail(r.db, r.siteId, { engine, outcome: "failed", limit: 500 });
    return { total: d.total, rows: d.rows.map((row) => ({ page: pageSlug.get(row.pageId) ?? null, url: shown(row.url), criterion: row.criterion, title: row.title, alfa: row.alfa.outcome, axe: row.axe.outcome, reconciled: row.reconciled })) };
  };
  const samples = {
    madeOn: new Date().toISOString().slice(0, 10),
    site: { name: "Harbor County Library", address: `${SHOWN}/` },
    score: { score: score.score, passed: score.passed, failed: score.failed, needsReview: score.needsReview, pages: score.pagesIncluded },
    engines: engineFigures(r.db, r.siteId),
    findings: {
      total: groups.total,
      groups: groups.groups.map((g) => ({ criterion: g.criterion, title: g.title, level: g.level, understanding: g.understanding, pages: g.pages, elements: g.elements, issues: g.issues.map((i) => issueOf(i.id)) })),
    },
    pages: pages.map((p) => pageOf(p.id)),
    engineDetail: { alfa: failedBy("alfa"), axe: failedBy("axe") },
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
