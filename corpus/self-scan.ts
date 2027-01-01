// The self-scan gate (design §15.2): a11yblick's own screens, in both
// themes, tested by its own two engines. Zero automated WCAG 2.1 A/AA
// failures, or the gate fails.
//
// It builds the web app, fills a database from a real scan of the demo
// site, starts the built server on this machine, signs in as an admin and
// scans every kind of screen.
//
//   node corpus/self-scan.ts            build, then scan
//   node corpus/self-scan.ts --no-build use the build that is there
//   ... --theme dark                    one theme only: run dark and light side by side while working;
//                                       each has its own server and database. The gate runs both.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { auth, claimElsewhere, createSite, elsewhereList, verifyElsewhere, keepElsewhere, recordElsewhere, fileList, keepFileFacts, keepGrade, keepReading, recordFiles, markIssue, parseReading, requestScan, getSpotCheck, requestPageCheck, requestSpotCheck, shotRoot, startScan, updateSite, noteSubject, siteNames } from "@a11yblick/db";
import { scanPage } from "@a11yblick/scan-core";
import { rig } from "../apps/worker/test/helpers.ts";
import { RESULTS_DIR } from "./lib/out.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const web = join(root, "apps/web");

export interface SelfScanReport {
  screens: number;
  scans: number;
  failures: { theme: string; path: string; status: string; criterion: string; check: string; nodePath: string | null }[];
  needsReview: number;
  /** what a person still has to look at, by check */
  review: Record<string, number>;
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

if (!process.argv.includes("--no-build")) {
  const built = spawnSync("pnpm", ["--filter", "@a11yblick/web", "build"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
  if (built.status !== 0) throw new Error("the web app did not build");
}

// Real data: a completed scan of the demo site, one decision, one uncertain item, one spot check.
const r = await rig();
requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "self-scan" });
const worker = r.worker({ shots: shotRoot(r.dbPath) });
await worker.drain();
const accounts = auth.openAuthDb(join(r.dir, "accounts.db"));
const admin = await auth.createUser(accounts, { email: "self-scan@example.org", name: "Self Scan", role: "superadmin", password: randomBytes(18).toString("base64url") });
auth.invite(accounts, { email: "invited@example.org", role: "viewer", siteIds: [r.siteId], createdBy: admin.id });
const issue = r.db.prepare("select id from issues where site_id = ? and scored = 1 order by id limit 1").get(r.siteId) as { id: number };
const other = r.db.prepare("select id from issues where site_id = ? and scored = 1 order by id desc limit 1").get(r.siteId) as { id: number };
markIssue(r.db, other.id, "acknowledged", "Known, and waiting for the next release of the template.", admin.email);
const page = r.db.prepare("select id, url from pages where site_id = ? order by id limit 1").get(r.siteId) as { id: number; url: string };
const scan = r.db.prepare("select id from scans where site_id = ? order by id desc limit 1").get(r.siteId) as { id: number };
requestSpotCheck(r.db, { siteId: r.siteId, url: page.url, by: admin.email });
// And a page checked as one that belongs to no site, whose result has a screen of its own.
// What a screen reader said on it, as a Voicecap report gives it.
const reading = parseReading({ schemaVersion: 1, kind: "voicecap-report", siteAddress: page.url, screenReader: "NVDA", generated: { at: "2026-11-11" }, pages: [{ path: new URL(page.url).pathname, status: "transcribed", captured: { read: 36, headings: 4, tab: 29 }, firstLines: ["same page, link, Skip to navigation"], flags: [], transcriptsFrom: { run: "2026-11-04_0654" } }] });
keepReading(r.db, reading!, { url: "https://voicecap.example.org/report.html", shared: "one" });
const single = requestPageCheck(r.db, { url: page.url, by: admin.email }, { privateHosts: true });
// One at a time: the worker takes one such check each time round.
for (let i = 0; i < 5 && getSpotCheck(r.db, single.id)!.state !== "done"; i++) await worker.drain();
if (getSpotCheck(r.db, single.id)!.state !== "done") throw new Error("the page check did not finish");
const fresh = createSite(r.db, { name: "A site just added", baseUrl: "https://new.example.org/" });
// Two scans and a rebuild under way and one of each waiting, for the bar at the top of the Sites screen.
const versions = JSON.parse((r.db.prepare("select versions from scans where id = ?").get(scan.id) as { versions: string }).versions) as Parameters<typeof startScan>[2]["versions"];
const [library, parks, records] = ["Harbor County Library", "Harbor County Parks and Recreation", "Harbor County Records"].map((name, i) => createSite(r.db, { name, baseUrl: `https://busy-${i}.example.org/` }).id) as [number, number, number];
const underWay = startScan(r.db, library, { type: "full", trigger: "user", versions, pagesFound: 304 });
r.db.prepare("update scans set pages_done = 129 where id = ?").run(underWay);
startScan(r.db, library, { type: "urls", trigger: "user", versions, pagesFound: 0, state: "discovering", urls: ["https://busy-0.example.org/a"] });
requestScan(r.db, fresh.id, { type: "full", trigger: "user", by: admin.email });
const now = new Date().toISOString();
for (const [site, state] of [[parks, "building"], [records, "waiting"]] as const) {
  auth.setRebuildHook(accounts, site, { hook: "https://api.netlify.com/build_hooks/0123456789abcdef01234567", project: "00000000-1111-4222-8333-444444444444" });
  auth.keepRebuild(accounts, site, { state, by: admin.email, byName: "Self Scan", byRole: "superadmin", askedAt: now, ...(state === "building" ? { startedAt: now, posted: true } : {}), scan: "full", seen: state === "building", endedAt: null, why: null, site: null });
}
updateSite(r.db, r.siteId, { tags: ["website", "program"] });
updateSite(r.db, library, { tags: ["web-app"] });
// The public summary is off until an admin turns it on; here it is on, so that it is scanned too.
auth.setPublicSettings(accounts, { enabled: true, owner: "Harbor County", contactName: "Self Scan", contactEmail: "self-scan@example.org", siteIds: [r.siteId], proofPages: [{ siteId: r.siteId, url: page.url }] });
// An image full of text, as a scan stores one, so that its screens have something to show.
r.db
  .prepare(`insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, image_text, first_seen_scan, last_seen_scan) values (?, 'self-scan-flyer', ?, 'image-of-text', '/html[1]/body[1]/img[1]', '<img src="flyer.png" alt="Flyer">', 'own-review', '["1.1.1"]', '{"words":40,"missing":30,"pdf":true}', ?, ?)`)
  .run(r.siteId, page.id, scan.id, scan.id);
// And an element too wide for a narrow window.
r.db
  .prepare(`insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, evidence, too_wide, first_seen_scan, last_seen_scan) values (?, 'self-scan-wide', ?, 'too-wide', '/html[1]/body[1]/table[1]', '<table>', 'own-review', '["1.4.10"]', 'scroll', '{"right":622,"cut":false}', ?, ?)`)
  .run(r.siteId, page.id, scan.id, scan.id);
// Files the page links to: one there, one gone, one not asked about yet, one on another organization's server.
auth.setOwnFileServers(accounts, ["files.example.org"]);
// A webhook that starts nothing. The badge beside the button is read through lib/no-netlify.mjs, which says that a build is running.
auth.setRebuildHook(accounts, r.siteId, { hook: "https://api.netlify.com/build_hooks/0123456789abcdef01234567", project: "00000000-1111-4222-8333-444444444444" });
auth.keepRebuild(accounts, r.siteId, { state: "failed", by: admin.email, byName: "Self Scan", byRole: "superadmin", askedAt: "2026-12-28T18:00:00Z", seen: true, endedAt: "2026-12-28T18:04:00Z", why: "The build failed on Netlify.", site: "unchanged" });
recordFiles(r.db, r.siteId, page.id, ["https://files.example.org/uploads/annual-report-with-a-very-long-name-that-must-wrap_3033aa649b.pdf", "https://files.example.org/uploads/form.docx", "https://files.example.org/uploads/budget.xlsx", "https://files.example.org/uploads/closed.pdf", "https://budget.example.gov/documents/zz-state-budget-book.pdf", ...Array.from({ length: 12 }, (_, i) => `https://files.example.org/uploads/minutes-${i + 1}.pdf`)], ["https://files.example.org/uploads/closed.pdf"]);
const files = fileList(r.db, r.siteId, { sort: "name" }).rows;
// Content on other services, one shown that fails, one only linked and one passed by hand (design §10.9).
recordElsewhere(r.db, r.siteId, page.id, ["https://www.youtube.com/watch?v=abcdefghijk", "https://vimeo.com/123456"], [], ["https://storymaps.arcgis.com/stories/8607e513363e49f5b02a6e7d8a82432a"]);
const story = claimElsewhere(r.db)!;
const failed = (check: string, criterion: string) => ({ check, criteria: [criterion], scored: true, outcome: "failed", rules: [{ engine: "axe", ruleId: check, outcome: "failed", message: "Fix the name of this element" }] });
keepElsewhere(r.db, story, { page: { status: "scanned", statusReason: null, title: "Our grants, on a map", findings: [failed("button-name", "4.1.2"), failed("aria-required-attr", "4.1.2"), { check: "color-contrast", criteria: ["1.4.3"], scored: true, outcome: "needsReview", rules: [] }] } as never });
keepElsewhere(r.db, claimElsewhere(r.db)!, { error: "robots.txt does not allow it" });
verifyElsewhere(r.db, r.siteId, elsewhereList(r.db, r.siteId).find((c) => c.url.includes("youtube"))!.id, "Its author wrote: I checked the captions, go ahead.", "ada@example.org");
keepFileFacts(r.db, files[0]!.id, { answer: "file", httpStatus: 200, size: 1_331_893, modifiedAt: "2026-11-14T21:15:51.000Z", problem: null });
keepFileFacts(r.db, files[2]!.id, { answer: "missing", httpStatus: 404, size: null, modifiedAt: null, problem: null });
keepGrade(r.db, files.find((f) => f.name.startsWith("annual"))!, { is: "graded", grade: "F", score: 49, reportUrl: "https://files.example.org/report/ab12", expiresAt: "2030-01-01T00:00:00.000Z" });
// And a measured contrast with its place in the page's picture, which can be enlarged.
r.db
  .prepare(`insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, measured, measured_meets, place, first_seen_scan, last_seen_scan) values (?, 'self-scan-contrast', ?, 'color-contrast', '/html[1]/body[1]/p[1]', '<p>Text</p>', 'needs-review', '["1.4.3"]', ?, 1, '{"x":40,"y":60,"w":300,"h":40}', ?, ?)`)
  .run(r.siteId, page.id, JSON.stringify({ text: "#ffffff", background: "#562dde", ratio: 7.43, required: 4.5, large: false, meets: true, uniform: true, pixels: 5120, suggestion: null }), scan.id, scan.id);
// Another company's content that fails on a page, and a link to each report.
const framed = r.db.prepare("select o.id, o.page_id from occurrences o join issues i on i.id = o.issue_id where o.state = 'open' and i.scored = 1 and o.page_id = ? limit 1").get(page.id) as { id: number };
r.db.prepare("insert into engine_notes (body) values (?)").run(JSON.stringify([{ engine: "axe", rule: "label", outcome: "failed", message: "Form element has no label", frame: "www.youtube.com" }]));
r.db.prepare("update occurrences set node_path = null, snippet = null, note_id = (select max(id) from engine_notes) where id = ?").run(framed.id);
const sharedLinks = (["images", "others"] as const).map((report) => `/shared/${auth.shareReport(accounts, { siteId: r.siteId, report, by: admin.email }).token}`);
// Notes on the site, a page and an issue: an answer pasted in, as long lines and all.
const noted = { id: r.siteId, name: "Demo", address: "https://demo.example/", createdAt: "2020-01-01T00:00:00.000Z" };
for (const about of [["site", ""], ["page", String(page.id)], ["issue", String(issue.id)], ["supplier", "www.youtube.com"]] as const)
  for (const outcome of ["told", "cannot-fix"] as const) auth.addNote(accounts, { site: noted, by: admin, about: noteSubject(r.db, r.siteId, about[0], about[1], shotRoot(r.dbPath))!, outcome, person: "Dana, Example Charts", body: outcome === "told" ? "I wrote to them about it." : "From: dana@example.org\nDate: January 5\n\nWe looked at this and can't change it.\nhttps://example.org/a-very-long-address/that-does-not-break/anywhere/at-all/in-this-line" });
// Everyone must have a second step. Somebody who has just been let in has only their own page, to set it up.
auth.confirmTwoStep(accounts, admin.id, auth.codeAt(auth.beginTwoStep(accounts, admin.id).secret, new Date()));
const session = auth.createSession(accounts, admin.id);
const newcomer = auth.createSession(accounts, (await auth.createUser(accounts, { email: "newcomer@example.org", name: "Newcomer", role: "editor", password: randomBytes(18).toString("base64url"), siteIds: [r.siteId] })).id);

const port = await freePort();
const origin = `http://localhost:${port}`;
const server = spawn(process.execPath, ["--import", new URL("./lib/no-netlify.mjs", import.meta.url).href, join(web, ".output/server/index.mjs")], {
  cwd: web,
  env: { PATH: process.env.PATH ?? "", A11YBLICK_INSECURE_COOKIE: "1", A11YBLICK_APP_DIR: web, A11YBLICK_DB: r.dbPath, A11YBLICK_ACCOUNTS_DB: join(r.dir, "accounts.db"), A11YBLICK_BACKUPS: join(r.dir, "backups"), NITRO_HOST: "localhost", NITRO_PORT: String(port), TZ: "America/Chicago", A11YBLICK_FILE_AUDIT_URL: "https://files.example.org" },
  stdio: ["ignore", "ignore", "inherit"],
});
const asked = process.argv.indexOf("--theme");
const only = asked === -1 ? null : process.argv[asked + 1];
if (only !== null && only !== "dark" && only !== "light") throw new Error("--theme takes dark or light");
const THEMES: ("dark" | "light")[] = only ? [only] : ["dark", "light"];
const report: SelfScanReport = { screens: 0, scans: 0, failures: [], needsReview: 0, review: {} };
let browser;
try {
  for (let i = 0; ; i++) {
    const up = await fetch(`${origin}/health`).then((res) => res.ok, () => false);
    if (up) break;
    if (i > 100) throw new Error("the web app did not start");
    await new Promise((done) => setTimeout(done, 100));
  }
  // Under its short name, as every link in the app leads there: an address with a number only leads on to it.
  const s = `/sites/${siteNames(r.db, null)[r.siteId]}`;
  const signedIn = ["/", "/?tag=website", "/files", s, `${s}/criteria`, `${s}/issues`, `${s}/issues?state=all&scored=all`, `${s}/pages`, `${s}/scans`, `${s}/review`, `${s}/review?verdict=all`, `${s}/approvals`, `${s}/images`, `${s}/others`, `${s}/files`, `${s}/files?show=hidden`, `${s}/files/${files[0]!.id}`, `${s}/notes`, `${s}/settings`, `/sites/${fresh.id}/settings?new=1`, `${s}/check`, `${s}/issues/${issue.id}`, `${s}/issues/${other.id}`, `${s}/pages/${page.id}`, `${s}/scans/${scan.id}`, "/admin", "/admin/audit", "/admin/system", "/technical", "/security", "/status", "/admin/evidence", `/admin/evidence?site=${r.siteId}`, `/admin/evidence?site=${r.siteId}&ask=criteria`, `/admin/evidence?site=${r.siteId}&ask=open`, "/trust", "/verification", `${s}/issues?group=none`, `${s}/record`, `${s}/evidence`, "/admin/public", "/account", "/third-party", "/check", `/check?id=${single.id}`];
  const signedOut = ["/login", "/invite/not-a-real-invitation", "/summary", "/summary?tag=website", `/summary/${siteNames(r.db, null)[r.siteId]}`, "/trust", "/proof", "/verification", "/technical", "/built", "/status", ...sharedLinks];
  // The screens that change when a site is set to show what is outside WCAG 2.1 A and AA (design §7.7).
  const beyond = r.db.prepare("select id from issues where scored = 0 order by id limit 1").get() as { id: number } | undefined;
  const alsoShown = [`${s}/issues?state=all&scored=all`, `${s}/review`, `${s}/settings`, ...(beyond ? [`${s}/issues/${beyond.id}`] : [])];
  report.screens = signedIn.length + 1 + signedOut.length + alsoShown.length;
  browser = await chromium.launch();
  const cookies = [{ name: "a11yblick_session", value: session.token, url: origin }];
  const newcomers = [{ name: "a11yblick_session", value: newcomer.token, url: origin }];
  for (const theme of THEMES) {
    // The theme is the user's own setting, and the signed-out screens follow the system's.
    auth.updateUser(accounts, admin.id, { theme });
    // A page in both lists (the public ones) is scanned once signed in and once as a visitor.
    for (const [path, visitor, all, own = cookies] of [...signedIn.map((p) => [p, false, false] as const), ["/account", false, false, newcomers] as const, ...signedOut.map((p) => [p, true, false] as const), ...alsoShown.map((p) => [p, false, true] as const)]) {
      updateSite(r.db, r.siteId, { alsoShow: all ? ["aaa", "other"] : [] });
      const result = await scanPage(browser, `${origin}${path}`, visitor ? (theme === "light" ? { cookies: [{ name: "a11yblick-theme", value: "light", url: origin }] } : {}) : { cookies: own });
      report.scans++;
      if (result.status !== "scanned") report.failures.push({ theme, path, status: result.status, criterion: "", check: `not scanned: ${result.statusReason ?? ""}`, nodePath: null });
      for (const f of result.findings) {
        if (f.outcome === "failed" && f.scored) report.failures.push({ theme, path, status: result.status, criterion: f.criteria.join(" "), check: f.check, nodePath: f.nodePath });
        else if (f.outcome !== "passed" && f.scored) {
          report.needsReview++;
          report.review[f.check] = (report.review[f.check] ?? 0) + 1;
        }
      }
    }
  }
} finally {
  await browser?.close();
  server.kill();
  accounts.close();
  await r.close();
}

mkdirSync(RESULTS_DIR, { recursive: true });
writeFileSync(`${RESULTS_DIR}self-scan${only ? `-${only}` : ""}.json`, JSON.stringify(report, null, 2));
for (const f of report.failures) console.log(`  ${f.theme} ${f.path}: ${f.check} ${f.criterion} ${f.nodePath ?? ""}`);
console.log(`  to review by hand: ${Object.entries(report.review).map(([check, n]) => `${check} ${n}`).join(", ") || "nothing"}`);
console.log(`self-scan: ${report.screens} screens in ${only ? `the ${only} theme` : "2 themes"}, ${report.failures.length} A/AA failures, ${report.needsReview} results to review`);
process.exit(report.failures.length === 0 ? 0 : 1);
