import config from "../../../a11yblick.config.ts";
import { deleteSite, openDb, requestScan, upsertSite } from "@a11yblick/db";
import { planted } from "@a11yblick/demo-site";

// Scan the demo site with the running worker and compare what it finds with
// what was planted (design §16, Phase 2; later the weekly sentinel, §15.2).
//
//   docker compose --profile demo exec worker node apps/worker/src/demo-check.ts
//
// It only asks for the scan and reads the result: the scanning is done by
// the worker service, through the egress proxy, exactly as for any site.
//
// When all is well the site is taken away again, so that it does not stand
// among the real ones; what the scan found stays in the ledger. When
// something is wrong it is left, to be looked at in the app.

const base = (process.env.DEMO_URL ?? `http://demo-site:${config.ports.demoSite.container}`).replace(/\/$/, "");
const db = openDb(process.env.A11YBLICK_DB ?? config.paths.container.db);
const NAME = "Demo: Harbor County Library";
const there = db.prepare("select name from sites where base_url = ?").get(`${base}/`) as { name: string } | undefined;
const site = upsertSite(db, { name: NAME, baseUrl: `${base}/`, depthCap: 3 });
const { request } = requestScan(db, site.id, { type: "full", trigger: "user", by: "demo-check" });
console.log(`Asked for a full scan of ${base}/ (request ${request.id}). Waiting for the worker…`);

const deadline = Date.now() + Number(process.env.DEMO_TIMEOUT_MS ?? 600_000);
let scan: { id: number; state: string; pages_done: number; pages_found: number; note: string | null; pause_reason: string | null } | undefined;
for (;;) {
  scan = db.prepare("select s.id, s.state, s.pages_done, s.pages_found, s.note, s.pause_reason from scans s where s.request_id = ?").get(request.id) as typeof scan;
  if (scan && ["completed", "failed", "cancelled", "paused"].includes(scan.state)) break;
  if (Date.now() > deadline) {
    console.error(`FAIL: no result in time. ${scan ? `Scan ${scan.id} is ${scan.state}, ${scan.pages_done} of ${scan.pages_found} pages.` : "The worker never started the scan: is it running?"}`);
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
const started = db.prepare("select started_at, finished_at from scans where id = ?").get(scan.id) as { started_at: string; finished_at: string | null };
const seconds = started.finished_at ? Math.round((new Date(started.finished_at).getTime() - new Date(started.started_at).getTime()) / 1000) : null;
console.log(`Scan ${scan.id}: ${scan.state}, ${scan.pages_done} of ${scan.pages_found} pages${seconds === null ? "" : ` in ${seconds} s`}.`);
for (const note of JSON.parse(scan.note ?? "[]") as string[]) console.log(`  note: ${note}`);
if (scan.state !== "completed") {
  console.error(`FAIL: the scan did not complete${scan.pause_reason ? `: ${scan.pause_reason}` : ""}.`);
  process.exit(1);
}

const rows = db
  .prepare("select p.url, i.check_id, count(*) as n from occurrences o join issues i on i.id = o.issue_id join pages p on p.id = o.page_id where i.site_id = ? and o.state = 'open' and i.scored = 1 group by p.url, i.check_id")
  .all(site.id) as { url: string; check_id: string; n: number }[];
const found = new Map(rows.map((r) => [`${new URL(r.url).pathname}${new URL(r.url).search} ${r.check_id}`, r.n]));
let missing = 0;
for (const p of planted()) {
  const key = `${p.page} ${p.check}`;
  const n = found.get(key) ?? 0;
  found.delete(key);
  if (n === p.count) console.log(`  found    ${key} ×${n}`);
  else {
    missing++;
    console.log(`  MISSING  ${key}: planted ${p.count}, found ${n} (${p.what})`);
  }
}
// The endless calendar's pages carry the footer's defect as well.
const extra = [...found].filter(([key]) => !(key.startsWith("/events/calendar/") && key.endsWith(" link-name")));
for (const [key, n] of extra) console.log(`  EXTRA    ${key} ×${n}: reported, and not planted`);
const total = planted().length;
if (missing || extra.length) {
  console.error(`FAIL: ${total - missing} of ${total} planted issues found, ${extra.length} not planted.`);
  process.exit(1);
}
console.log(`PASS: all ${total} planted issues found, nothing else reported.`);
// Only the check's own site: one that somebody added under another name is theirs.
if (!there || there.name === NAME) deleteSite(db, site.id);
