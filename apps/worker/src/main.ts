import config from "../../../a11yblick.config.ts";
import { totalmem } from "node:os";
import { openDb, shotRoot, takeWorkerPlace, workerStopped } from "@a11yblick/db";
import type { WorkerPlace } from "@a11yblick/db";
import { dummyModule } from "@a11yblick/module-api";
import { Browsers, sandboxReport } from "./browsers.ts";
import { proxyTransport } from "./proxy-transport.ts";
import { Worker } from "./worker.ts";

// The worker container's entry point. Settings come from the environment:
//
//   A11YBLICK_DB              the database file (default /data/a11yblick.db)
//   EGRESS_PROXY              the egress proxy, e.g. http://egress-proxy:3128.
//                             Required unless A11YBLICK_ALLOW_DIRECT=1.
//   WORKER_CONCURRENCY        pages at once (default: one per 1.5 GB of memory)
//   A11YBLICK_SCREENSHOTS     0: take no pictures of pages (default: one for each
//                             scanned page, beside the database)
//   A11YBLICK_KEEP_SCANS      page-by-page detail is kept for this many of a
//                             site's most recent scans (default 10)
//   A11YBLICK_ALLOW_NO_SANDBOX 1: run Chromium without its sandbox; for a
//                             developer's own machine only. Otherwise the
//                             sandbox is on and is proved on before any scan.
//   A11YBLICK_ALLOW_DIRECT    1: no proxy; for a developer's own machine only
//   A11YBLICK_ALLOW_PRIVATE   1: sites on private addresses may be scanned
//                             (the demo site in its compose profile)

const log = (event: Record<string, unknown>) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
const die = (message: string): never => {
  log({ event: "refusing-to-start", reason: message });
  process.exit(1);
};

// The worker runs other sites' JavaScript. It must hold nothing worth
// stealing (design §10.1): if a secret has been put in its environment, that
// is a deployment mistake, and it says so instead of running with it.
const SECRET = /(SECRET|PASSWORD|ENCRYPTION|PRIVATE_KEY|SESSION|TOKEN|API_KEY)/i;
const secrets = Object.keys(process.env).filter((name) => SECRET.test(name) && process.env[name]);
if (secrets.length) die(`the worker's environment holds what look like secrets (${secrets.join(", ")}); secrets belong to the web container only`);

const proxy = process.env.EGRESS_PROXY;
const direct = process.env.A11YBLICK_ALLOW_DIRECT === "1";
if (!proxy && !direct) die("EGRESS_PROXY is not set; the worker reaches the internet only through the egress proxy");
// Each safety is on unless it is switched off by its exact name and value:
// a typo or an empty variable leaves it on.
for (const name of ["A11YBLICK_ALLOW_NO_SANDBOX", "A11YBLICK_ALLOW_DIRECT", "A11YBLICK_ALLOW_PRIVATE"]) {
  const value = process.env[name];
  if (value !== undefined && value !== "" && value !== "0" && value !== "1") die(`${name} must be 1 or 0, not "${value}"`);
}
const sandbox = process.env.A11YBLICK_ALLOW_NO_SANDBOX !== "1";
const concurrency = Math.max(1, Number(process.env.WORKER_CONCURRENCY) || Math.floor(totalmem() / (config.containers.worker.memoryPerPageGb * 1024 ** 3)));

const settings = { sandbox, ...(proxy ? { proxy } : {}) };
if (sandbox) {
  // Asked of the kernel while a page is open. A Chromium that cannot start
  // its sandbox does not launch at all; one that launched without it is
  // caught here.
  const probe = new Browsers(settings);
  let report;
  try {
    report = await probe.use(async (browser) => {
      const page = await browser.newPage();
      await page.goto("about:blank");
      const seen = sandboxReport();
      await page.close();
      return seen;
    });
  } catch (error) {
    report = { active: false, detail: `Chromium did not start with its sandbox on: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}` };
  } finally {
    await probe.close();
  }
  log({ event: "sandbox", ...report });
  if (report.active !== true) die(`Chromium's sandbox is not active (${report.detail}). See docs: the worker needs the seccomp profile in deploy/docker/ and unprivileged user namespaces.`);
}

const dbPath = process.env.A11YBLICK_DB ?? config.paths.container.db;
// One worker for one database: two would run twice as many scans as are allowed.
let place: WorkerPlace | null = null;
try {
  place = takeWorkerPlace(dbPath);
  if (!place) log({ event: "another-worker", note: "another worker holds this database; this one waits until that one has ended, and scans nothing" });
  while (!place) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    place = takeWorkerPlace(dbPath);
  }
} catch (error) {
  log({ event: "refused", reason: error instanceof Error ? error.message : String(error) });
  process.exit(1);
}
const mine = place;
// If the lock was taken away from a worker that still runs, that one notices and ends within this time; nothing is begun before.
await new Promise((resolve) => setTimeout(resolve, 3000));
const db = openDb(dbPath);
const worker = new Worker({
  db,
  browser: settings,
  concurrency,
  modules: [dummyModule],
  ...(process.env.A11YBLICK_SCREENSHOTS === "0" ? {} : { shots: shotRoot(dbPath) }),
  ...(Number(process.env.A11YBLICK_KEEP_SCANS) >= 1 ? { keepScans: Math.floor(Number(process.env.A11YBLICK_KEEP_SCANS)) } : {}),
  net: { ...(proxy ? { transport: proxyTransport(proxy) } : {}), ...(process.env.A11YBLICK_ALLOW_PRIVATE === "1" ? { allowPrivateHosts: true } : {}) },
  askFiles: true,
  log,
});
log({ event: "worker-started", concurrency, proxy: proxy ?? null, sandbox });

// The lock deleted or replaced keeps nobody else out, so another worker may be at the same scans: this one ends at once.
setInterval(() => {
  if (mine.held()) return;
  log({ event: "lock-lost", reason: "the scanner's lock was removed or replaced while it ran" });
  process.exit(1);
}, 1000).unref();

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    log({ event: "stopping", signal });
    // Pages in progress finish; the scan stays in the database and the next
    // worker carries on with it.
    void worker.stop().then(() => {
      workerStopped(db);
      db.close();
      mine.leave();
      process.exit(0);
    });
  });
}
await worker.run();
