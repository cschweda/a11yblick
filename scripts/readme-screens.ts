// The pictures in the README and on a11yblick.com (.github/assets/screens/):
// the built app and site, with the demo site scanned under three invented
// names. No real site is in them, but for overview-real.png on a11yblick.com:
// that one is the overview of audit.icjia.app, made by hand from a copy of
// the live database on December 27, 2026, by the owner's decision.
//
//   pnpm --filter @a11yblick/web build && node apps/site/src/build.ts
//   node scripts/readme-screens.ts
//
// Run it when the screens change, look at every picture, and commit them.
// Everything runs on this machine, in a folder that is removed at the end.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { auth, dueFiles, issueGroups, keepFileFacts, keepGrade, markIssue, openDb, pageList, recordElsewhere, recordFiles, requestScan, updateSite, upsertSite, verifyElsewhere } from "@a11yblick/db";
import { planted, startDemoSite } from "../apps/demo-site/src/site.ts";
import { Worker } from "../apps/worker/src/index.ts";
import { shotRoot } from "../packages/db/src/index.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const OUT = process.env.SHOT_OUT ?? join(root, ".github/assets/screens");
mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(join(root, "packages/scan-core/package.json"))("playwright") as typeof import("playwright");

const dir = mkdtempSync(join(tmpdir(), "a11yblick-screens-"));
const dbPath = join(dir, "a11yblick.db");
const db = openDb(dbPath);
const accounts = auth.openAuthDb(join(dir, "accounts.db"));
const closing: (() => unknown)[] = [];
try {
  const password = "orchard kettle violin 41 meadow";
  const admin = await auth.createUser(accounts, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password });
  // With two-step sign-in on, as a superadmin's should be: no reminder of it stands on the screens.
  auth.confirmTwoStep(accounts, admin.id, auth.codeAt(auth.beginTwoStep(accounts, admin.id).secret, new Date()));
  const reader = await auth.createUser(accounts, { email: "ira@example.org", name: "Ira Vale", role: "viewer", password });
  accounts.prepare("update users set title = ? where id = ?").run("Chief Information Officer", reader.id);
  auth.confirmTwoStep(accounts, reader.id, auth.codeAt(auth.beginTwoStep(accounts, reader.id).secret, new Date()));
  const faults = planted().map((p) => (p.check === "link-name" ? "link-name" : `${p.page} ${p.check}`));
  const every = [...new Set(faults)];
  const own = every.filter((fault) => fault !== "link-name"); // one page's; the other is in every footer
  // How far each site has come by its last scan: what was mended before the second and the third.
  const plans = [
    { name: "Harbor County Library", mend: [own.slice(0, 1), own.slice(1, 2)] },
    { name: "Harbor County Parks", mend: [every.slice(0, -3), every.slice(-3, -1)] },
    { name: "Harbor County Transit", mend: [["link-name"], []] },
  ];
  const sites: { id: number; fixed: Set<string> }[] = [];
  for (const plan of plans) {
    const demo = await startDemoSite({ fixed: new Set<string>() });
    closing.push(() => demo.close());
    // Three links deep reaches every page, and keeps the endless calendar short.
    const site = upsertSite(db, { name: plan.name, baseUrl: `${demo.origin}/`, depthCap: 3 });
    // The demo's calendar goes on for ever: it is left out, as an admin would.
    updateSite(db, site.id, { exclude: ["/events/calendar*"], schedules: { full: { every: "week", weekday: 0, hour: 2 }, incremental: { every: "day", hour: 3 } } });
    sites.push({ id: site.id, fixed: demo.fixed });
  }
  const worker = new Worker({ db, browser: { sandbox: false }, concurrency: 3, net: { allowPrivateHosts: true }, log: () => {}, shots: shotRoot(dbPath) });
  closing.push(() => worker.stop());
  for (let round = 0; round < 3; round++) {
    sites.forEach((site, i) => {
      if (round) for (const fault of plans[i]!.mend[round - 1]!) site.fixed.add(fault);
      requestScan(db, site.id, { type: "full", trigger: "user", by: admin.email });
    });
    await worker.drain();
  }
  const first = sites[0]!.id;
  // A decision of a person, so that Manual approvals has something to show.
  const decided = sites[1]!.id;
  const doubted = issueGroups(db, decided, { state: "open" }).groups.flatMap((g) => g.issues)[0]!;
  markIssue(db, doubted.id, "false-positive", "Checked on the page with NVDA: the picture carries no information.", admin.email);
  auth.setPublicSettings(accounts, { enabled: true, owner: "Harbor County", siteIds: sites.map((s) => s.id) });

  // Files the pages link to, with what their server and a File Auditor would say. All of it is invented.
  auth.setOwnFileServers(accounts, ["files.harbor.example.org"]);
  const papers: [name: string, size: number, date: string, score: number | null, on: number[]][] = [
    ["library-card-application.pdf", 412_000, "2026-11-30", 41, [0, 1, 2]], ["annual-report-2026.pdf", 3_871_000, "2026-12-04", 58, [0]], ["summer-reading-schedule.docx", 88_000, "2026-05-18", 67, [3]],
    ["meeting-room-policy.pdf", 236_000, "2026-09-02", 74, [1, 4]], ["budget-2027.xlsx", 154_000, "2026-10-21", 83, [2]], ["board-minutes-november.pdf", 198_000, "2026-11-19", 92, [2, 5]],
    ["volunteer-handbook.docx", 640_000, "2026-03-11", 96, [4]], ["new-branch-plans.pptx", 7_420_000, "2026-08-27", 38, [5]], ["borrowing-rules.pdf", 121_000, "2025-01-15", null, [3]], ["State-library-grants-2027.pdf", 2_140_000, "2026-07-14", 52, [1]],
  ];
  const paper = (name: string) => `https://${name.startsWith("State-") ? "budget.example.gov/documents" : "files.harbor.example.org/uploads"}/${name}`;
  pageList(db, first).rows.toSorted((a, b) => a.id - b.id).forEach((p, i) => recordFiles(db, first, p.id, papers.filter(([, , , , on]) => on.includes(i)).map(([name]) => paper(name))));
  for (const file of dueFiles(db, 100)) {
    const [, size, date, score] = papers.find(([name]) => paper(name) === file.url) ?? [file.url, 52_000, "2026-06-09", 88]; // or one the demo site links to itself
    const facts = { size, modifiedAt: `${date}T15:00:00.000Z` };
    keepFileFacts(db, file.id, score === null ? { answer: "missing", httpStatus: 404, size: null, modifiedAt: null, problem: null } : { answer: "file", httpStatus: 200, ...facts, problem: null });
    if (score !== null) keepGrade(db, { id: file.id, url: file.url, ...facts }, { is: "graded", score, grade: score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F", reportUrl: `https://documents.example.org/report/${file.id}`, expiresAt: "2027-12-01T00:00:00.000Z" });
  }

  // Third-party content the pages lead to. All of it is invented, and noted as looked at already, so that the scanner opens none of it.
  const things: [url: string, title: string, on: number[]][] = [
    ["https://storymaps.arcgis.com/stories/00000000000000000000000000000001", "A century of the county library", [0, 3]],
    ["https://www.youtube.com/watch?v=HarborDemo1", "How to renew a library card", [1]],
    ["https://public.tableau.com/views/HarborCountyVisits/Dashboard1", "Library visits by branch", [2]],
  ];
  pageList(db, first).rows.toSorted((a, b) => a.id - b.id).forEach((p, i) => recordElsewhere(db, first, p.id, things.filter(([, , on]) => on.includes(i)).map(([url]) => url)));
  for (const [url, title] of things) db.prepare("update elsewhere set asked_at = ?, title = ? where site_id = ? and url = ?").run(new Date().toISOString(), title, first, url);
  const video = db.prepare("select id from elsewhere where site_id = ? and url like 'https://www.youtube.com/%'").get(first) as { id: number };
  verifyElsewhere(db, first, video.id, "The library's media unit wrote on December 18: the video has captions that a person corrected.", admin.email);

  // The app, as it is served. Its email is written to a file in the same folder and is never sent.
  const web = join(root, "apps/web");
  const probe = createServer().listen(0, "localhost");
  await new Promise((r) => probe.once("listening", r));
  const port = (probe.address() as AddressInfo).port;
  await new Promise((r) => probe.close(r));
  const origin = `http://localhost:${port}`;
  const server = spawn(process.execPath, ["--import", new URL("../corpus/lib/mail-kept.mjs", import.meta.url).href, join(web, ".output/server/index.mjs")], {
    cwd: web,
    env: { PATH: process.env.PATH, A11YBLICK_INSECURE_COOKIE: "1", A11YBLICK_APP_DIR: web, A11YBLICK_DB: dbPath, A11YBLICK_ACCOUNTS_DB: join(dir, "accounts.db"), A11YBLICK_BACKUPS: join(dir, "backups"), NITRO_HOST: "localhost", NITRO_PORT: String(port), A11YBLICK_URL: origin, A11YBLICK_HELP_NAME: "Harbor County Service Desk", A11YBLICK_FILE_AUDIT_URL: "https://documents.example.org", A11YBLICK_RESEND_KEY: "not-a-key", A11YBLICK_MAIL_FROM: "a11yblick <noreply@example.org>", TEST_MAIL: join(dir, "mail") },
    stdio: "ignore",
  });
  closing.push(() => server.kill());
  void worker.run(); // so that the Status page finds the scanner at work

  // a11yblick.com, from its built folder.
  const dist = join(root, "apps/site/dist");
  const TYPES: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
  const landing = createServer((req, res) => {
    let file = join(dist, normalize(decodeURIComponent(new URL(req.url!, "http://x").pathname)));
    try {
      if (statSync(file).isDirectory()) file = join(file, "index.html");
      res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
      res.end(readFileSync(file));
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0, "localhost");
  await new Promise((r) => landing.once("listening", r));
  closing.push(() => landing.close());
  const siteOrigin = `http://localhost:${(landing.address() as AddressInfo).port}`;

  for (let i = 0; i < 100; i++) {
    const answer = await fetch(`${origin}/health`).then((r) => r.json() as Promise<{ status?: string }>, () => null);
    if (answer?.status === "ok") break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const browser = await chromium.launch();
  closing.push(() => browser.close());
  const open = async (token?: string) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "dark", timezoneId: "America/Chicago", reducedMotion: "reduce" });
    if (token) await context.addCookies([{ name: "a11yblick_session", value: token, url: origin }]);
    return context.newPage();
  };
  const signedIn = await open(auth.createSession(accounts, admin.id).token);
  const visitor = await open();
  const shoot = async (page: typeof visitor, name: string, address: string, before?: () => Promise<void>) => {
    const answer = await page.goto(address, { waitUntil: "networkidle" });
    if (!answer?.ok()) throw new Error(`${name}: ${answer?.status()} at ${address}`);
    await before?.();
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    console.log(name);
  };
  const s = `${origin}/sites/${first}`;
  const issue = issueGroups(db, first, { state: "open" }).groups.flatMap((g) => g.issues)[0]!;
  const page = pageList(db, first).rows.toSorted((a, b) => b.failedCriteria - a.failedCriteria)[0]!;
  await shoot(signedIn, "sites", `${origin}/`);
  await shoot(signedIn, "overview", s);
  await shoot(signedIn, "issues", `${s}/issues`, () => signedIn.getByText("issues match").evaluate((e) => e.scrollIntoView()));
  await shoot(signedIn, "issue", `${origin}/issues/${issue.id}`);
  await shoot(signedIn, "page", `${origin}/pages/${page.id}`);
  await shoot(signedIn, "approvals", `${origin}/sites/${decided}/approvals`);
  for (const name of ["criteria", "engines", "record", "report"]) await shoot(signedIn, name, `${s}/${name}`);
  await shoot(signedIn, "files", `${s}/files`, () => signedIn.getByText("PowerPoint", { exact: true }).first().evaluate((e) => e.closest("dl")!.previousElementSibling!.scrollIntoView()));
  await shoot(signedIn, "review", `${s}/review`, () => signedIn.locator(".filters").first().evaluate((e) => e.scrollIntoView()));
  await shoot(signedIn, "status", `${origin}/status`);
  await shoot(signedIn, "people", `${origin}/admin`);
  await shoot(signedIn, "security", `${origin}/security`);
  await shoot(signedIn, "trust", `${origin}/trust`);
  await shoot(await open(auth.createSession(accounts, reader.id).token), "locked", `${s}/settings`);
  await shoot(signedIn, "others", `${s}/others`);
  const newcomer = await auth.createUser(accounts, { email: "noor@example.org", name: "Noor Hale", role: "viewer", password });
  await shoot(await open(auth.createSession(accounts, newcomer.id).token), "connect", `${origin}/account`);
  await shoot(visitor, "verification", `${origin}/verification`);
  await shoot(visitor, "login", `${origin}/login`);
  await shoot(visitor, "summary", `${origin}/summary`);
  const ownPage = await visitor.locator('a[href^="/summary/"]').first().getAttribute("href");
  await shoot(visitor, "site-page", `${origin}${ownPage}`);
  // The public site asks an installation for its state and totals: this one, never the real one.
  await visitor.route((url) => url.pathname.startsWith("/api/public/") && url.origin !== origin, async (route) => {
    const answer = await fetch(`${origin}${new URL(route.request().url()).pathname}`);
    await route.fulfill({ status: answer.status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: await answer.text() });
  });
  await shoot(visitor, "landing", `${siteOrigin}/`);
  await shoot(visitor, "samples", `${siteOrigin}/samples/`);
} finally {
  for (const close of closing.reverse()) await Promise.resolve(close()).catch(() => {});
  accounts.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
