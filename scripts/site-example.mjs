// The example on the front page of a11yblick.com (apps/site/src/example.json):
// the first score of a real site, as its database has it. Read only. Run it
// where the database is, with the site's address:
//
//   docker compose … exec -T -e EXAMPLE_SITE=https://icjia.illinois.gov/ web \
//     node --input-type=module - < scripts/site-example.mjs > apps/site/src/example.json
//
// The engines' own figures are counted from the same scan, page by page. If
// the combined figures counted the same way are not those the score was
// settled with, it stops: then the figures are not of one moment.
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(process.env.A11YBLICK_DB, { readOnly: true });
const site = db.prepare("select id, name, base_url from sites where base_url = ?").get(process.env.EXAMPLE_SITE);
const first = db.prepare("select * from score_history where site_id = ? and cause = 'scan' and score is not null order by id limit 1").get(site.id);
const rows = db
  .prepare(
    `select (select r.pairs from page_results r where r.page_id = p.id and r.scan_id <= $scan order by r.scan_id desc limit 1) as pairs,
       (select r.comparison from page_results r where r.page_id = p.id and r.scan_id <= $scan order by r.scan_id desc limit 1) as comparison,
       (select a.status from page_attempts a where a.page_id = p.id and a.scan_id <= $scan order by a.scan_id desc limit 1) as status
     from pages p where p.site_id = $site`,
  )
  .all({ $scan: first.scan_id, $site: site.id })
  .filter((r) => r.pairs && r.comparison && !["gone", "redirected-out", "skipped", "not-html"].includes(r.status));
const combined = { passed: 0, failed: 0 };
const scored = new Set();
for (const r of rows)
  for (const [criterion, pair] of Object.entries(JSON.parse(r.pairs))) {
    scored.add(criterion);
    if (pair.outcome in combined) combined[pair.outcome]++;
  }
const engines = { alfa: { passed: 0, failed: 0 }, axe: { passed: 0, failed: 0 } };
for (const r of rows) for (const c of JSON.parse(r.comparison)) if (scored.has(c.criterion)) for (const e of ["alfa", "axe"]) if (c[e]?.outcome in engines[e]) engines[e][c[e].outcome]++;
const counted = { pages: rows.length, ...combined };
const settled = { pages: first.pages_included, passed: first.passed, failed: first.failed };
if (JSON.stringify(counted) !== JSON.stringify(settled)) {
  console.error("The figures do not agree.", { counted, settled, engines, statuses: rows.reduce((n, r) => ({ ...n, [r.status]: (n[r.status] ?? 0) + 1 }), {}) });
  process.exit(1);
}
const share = ({ passed, failed }) => { const s = Math.round((passed / (passed + failed)) * 1000) / 10; return failed && s === 100 ? 99.9 : s; };
console.log(JSON.stringify({ at: first.at, versions: first.engine_versions, score: { score: first.score, ...settled }, engines: { alfa: { score: share(engines.alfa), ...engines.alfa }, axe: { score: share(engines.axe), ...engines.axe } } }, null, 2));
