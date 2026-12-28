import config from "../../../a11yblick.config.ts";
import { dueFiles, enqueueDue, keepFileFacts, heartbeat, markStalled, nextRequest, pruneInstance, pruneLedger, purgeDeletedSites, tidyShots, startRequest, startScan, workerStarted } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import type { Module } from "@a11yblick/module-api";
import { askFile, ProxyAway, loadRuleMap, loadTrust, scanVersions } from "@a11yblick/scan-core";
import type { RuleMap, ScanOptions, TrustTable } from "@a11yblick/scan-core";
import { Browsers } from "./browsers.ts";
import type { BrowserSettings } from "./browsers.ts";
import type { DiscoverOptions } from "./crawl.ts";
import { Slots, runScan } from "./run-scan.ts";
import { runSpotCheck } from "./spot-check.ts";
import type { ScanEnd, SitePace } from "./run-scan.ts";

// The worker's loop (design §6): keep the heartbeat, put due schedules in
// the queue, notice stalled scans, pick up scans a previous worker left
// unfinished, and start waiting requests when there is room. It holds no
// secrets; all it has is the database and a way out through the proxy.

export interface WorkerOptions {
  db: Db;
  browser: BrowserSettings;
  /** pages scanned at once, across all sites */
  concurrency?: number;
  /** full and incremental scans in progress at once, and as many rescans beside them; default: 2, or the concurrency if that is higher */
  maxScans?: number;
  recycleEvery?: number;
  modules?: Module[];
  net?: DiscoverOptions;
  scan?: Pick<ScanOptions, "limits" | "markers">;
  blockedAfter?: number;
  stallMinutes?: number;
  /** tries, and the wait between them, when the egress proxy itself is unreachable */
  proxyRetries?: number;
  proxyRetryWaitMs?: number;
  /** folder for page pictures; none are taken without it */
  shots?: string;
  /** page-by-page detail is kept for this many of a site's most recent scans */
  keepScans?: number;
  /** ask the servers of the files pages link to for their dates and sizes (design §17.2) */
  askFiles?: boolean;
  ruleMap?: RuleMap;
  trust?: TrustTable;
  log?: (event: Record<string, unknown>) => void;
  /** for tests */
  browsers?: Browsers;
}

export class Worker {
  readonly browsers: Browsers;
  private readonly slots: Slots;
  private tidiedAt = 0;
  private readonly map: RuleMap;
  private readonly trust: TrustTable;
  private readonly running = new Map<number, Promise<ScanEnd>>();
  private readonly sites = new Map<number, { siteId: number; pages: boolean }>();
  private readonly pace = new Map<number, SitePace>();
  private stopping = false;
  private first = true;
  private spot: Promise<unknown> | null = null;
  private files: Promise<unknown> | null = null;
  /** the database's own mark of what others have written to it, when it was last looked at */
  private seen: number | null = null;
  /** a check of one page has ended, and another may be waiting for its place */
  private again = false;
  readonly ended: { scanId: number; end: ScanEnd }[] = [];

  private readonly options: WorkerOptions;

  constructor(options: WorkerOptions) {
    this.options = options;
    const concurrency = Math.max(1, options.concurrency ?? 1);
    this.slots = new Slots(concurrency);
    this.browsers = options.browsers ?? new Browsers(options.browser, options.recycleEvery ?? config.scanning.recycleBrowserEvery);
    this.map = options.ruleMap ?? loadRuleMap();
    this.trust = options.trust ?? loadTrust();
  }

  private get maxScans(): number {
    return this.options.maxScans ?? Math.max(2, this.slots.size);
  }

  private log(event: Record<string, unknown>): void {
    (this.options.log ?? ((e) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...e }) + "\n")))(event);
  }

  /** The sites with a scan of this kind in progress: rescans of a few pages have places of their own, so they never wait for a long scan (design §6.3). */
  private busy(kind: "site" | "pages"): number[] {
    return [...this.sites.values()].filter((s) => s.pages === (kind === "pages")).map((s) => s.siteId);
  }

  private begin(scanId: number, siteId: number, type: string): void {
    this.sites.set(scanId, { siteId, pages: type === "urls" });
    const run = runScan(
      {
        db: this.options.db,
        browsers: this.browsers,
        slots: this.slots,
        pace: this.pace,
        map: this.map,
        trust: this.trust,
        stopping: () => this.stopping,
        log: (event) => this.log(event),
        ...(this.options.modules ? { modules: this.options.modules } : {}),
        ...(this.options.net ? { net: this.options.net } : {}),
        scan: { ...this.options.scan, ...(this.options.browser.proxy ? { proxy: this.options.browser.proxy } : {}) },
        ...(this.options.keepScans ? { keepScans: this.options.keepScans } : {}),
        ...(this.options.proxyRetries !== undefined ? { proxyRetries: this.options.proxyRetries } : {}),
        ...(this.options.proxyRetryWaitMs !== undefined ? { proxyRetryWaitMs: this.options.proxyRetryWaitMs } : {}),
        ...(this.options.shots ? { shots: this.options.shots } : {}),
        ...(this.options.blockedAfter !== undefined ? { blockedAfter: this.options.blockedAfter } : {}),
      },
      scanId,
    ).then(
      (end) => {
        this.ended.push({ scanId, end });
        this.log({ event: "scan-ended", scanId, end });
        return end;
      },
      (error: unknown) => {
        this.log({ event: "scan-crashed", scanId, reason: error instanceof Error ? error.message : String(error) });
        return "failed" as const;
      },
    );
    this.running.set(scanId, run);
    void run.finally(() => {
      this.running.delete(scanId);
      this.sites.delete(scanId);
      if (![...this.sites.values()].some((s) => s.siteId === siteId)) this.pace.delete(siteId);
    });
  }

  /** A check of one page, if one is waiting. It does not wait for the queue or for a page slot: someone is waiting to see it. One at a time. */
  private startSpot(): void {
    if (this.spot) return;
    const { db } = this.options;
    this.spot = runSpotCheck({ db, browsers: this.browsers, map: this.map, trust: this.trust, log: (event) => this.log(event), scan: { ...this.options.scan, ...(this.options.browser.proxy ? { proxy: this.options.browser.proxy } : {}) }, ...(this.options.net ? { net: this.options.net } : {}) })
      .then((check) => void (this.again ||= check !== null))
      .catch((error: unknown) => void this.log({ event: "spot-check-failed", reason: error instanceof Error ? error.message : String(error) }))
      .finally(() => (this.spot = null));
  }

  /** Ask about the files that are due, a few at a time, one after another. */
  private startFiles(at: Date): void {
    if (this.files || !this.options.askFiles) return;
    const { db, net } = this.options;
    const due = dueFiles(db, config.files.askAtOnce, at);
    if (due.length === 0) return;
    this.files = (async () => {
      for (const file of due) {
        if (this.stopping) return;
        // Nothing was learned about the file when it is the scanner's own proxy
        // that is away or full. Its 502 is about the file's server, and is noted:
        // a file that stayed first in line would hold up all the others.
        const facts = await askFile(file.url, net ?? {}).catch((error: unknown) => {
          if (error instanceof ProxyAway) return null;
          throw error;
        });
        if (!facts) return;
        keepFileFacts(db, file.id, facts);
        await new Promise((resolve) => setTimeout(resolve, config.files.askEveryMs));
      }
    })()
      .catch((error: unknown) => void this.log({ event: "files-not-asked", reason: error instanceof Error ? error.message : String(error) }))
      .finally(() => (this.files = null));
  }

  /** Waiting requests of one kind, in order of priority and fairness (§6.3), while there is room. */
  private async startWaiting(kind: "pages" | "site"): Promise<void> {
    const { db } = this.options;
    while (this.busy(kind).length < this.maxScans) {
      const request = nextRequest(db, kind === "pages" ? this.busy("pages") : [...this.busy("site"), ...this.busy("pages")], kind);
      if (!request) break;
      const versions = await this.browsers.use(async (browser) => scanVersions(browser, this.map, this.trust));
      const urls = JSON.parse(request.urls) as string[];
      const scanId = startScan(db, request.site_id, { type: request.type, trigger: request.trigger, versions, pagesFound: 0, state: "discovering", requestId: request.id, requestedBy: JSON.parse(request.requested_by) as string[], ...(request.type === "urls" ? { urls } : {}) });
      startRequest(db, request.id, scanId);
      this.log({ event: "scan-started", scanId, siteId: request.site_id, type: request.type, trigger: request.trigger });
      this.begin(scanId, request.site_id, request.type);
    }
  }

  /**
   * Has anyone else written to the database since the last look? SQLite
   * answers that by itself, without reading a table: `data_version` moves
   * when another connection commits, and not for what this worker writes.
   */
  private written(): boolean {
    const { data_version: now } = this.options.db.prepare("pragma data_version").get() as { data_version: number };
    const news = now !== this.seen || this.again;
    this.seen = now;
    this.again = false;
    return news;
  }

  /** One pass of the loop. Returns how many scans are in progress. */
  async tick(at: Date = new Date()): Promise<number> {
    const { db } = this.options;
    if (this.first) {
      this.first = false;
      workerStarted(db, { concurrency: this.slots.size, maxScans: this.maxScans, proxy: Boolean(this.options.browser.proxy), sandbox: this.options.browser.sandbox, node: process.version });
    } else heartbeat(db);
    if (this.stopping) return this.running.size;

    // Sites deleted in the app go once no scan of them is running.
    for (const siteId of purgeDeletedSites(db, at)) this.log({ event: "site-deleted", siteId });
    // Once an hour: finished spot checks and alerts that were seen long ago.
    if (at.getTime() - this.tidiedAt > 3_600_000) {
      this.tidiedAt = at.getTime();
      pruneInstance(db, at);
      pruneLedger(db, at);
      if (this.options.shots) tidyShots(db, this.options.shots);
    }
    this.startSpot();
    this.startFiles(at);

    for (const due of enqueueDue(db, at)) this.log({ event: "schedule-due", ...due });
    for (const scanId of markStalled(db, this.options.stallMinutes ?? config.crawl.stallMinutes, at)) this.log({ event: "stalled", scanId });

    // Scans nobody is running: left by a worker that stopped or was killed,
    // or resumed by an admin after a pause. A stalled scan this worker does
    // not hold is one of these too.
    const adrift = db.prepare("select id, site_id, type from scans where state in ('discovering', 'scanning', 'finalizing', 'stalled') order by id").all() as { id: number; site_id: number; type: string }[];
    for (const scan of adrift) {
      if (this.running.has(scan.id) || this.busy(scan.type === "urls" ? "pages" : "site").length >= this.maxScans) continue;
      this.log({ event: "scan-picked-up", scanId: scan.id });
      this.begin(scan.id, scan.site_id, scan.type);
    }

    for (const kind of ["pages", "site"] as const) await this.startWaiting(kind);
    return this.running.size;
  }

  /** Run until there is nothing in progress and nothing waiting that can start. For tests and one-off runs. */
  async drain(): Promise<void> {
    for (;;) {
      const busy = await this.tick();
      if (this.spot) await this.spot;
      if (busy === 0) return;
      await Promise.race([...this.running.values()]);
    }
  }

  /**
   * Between two passes: start a check of one page soon after it is asked for,
   * as someone is sitting in front of the screen for it. The rest keeps the
   * rhythm of the passes, a rescan too: pages asked for one after another
   * become one scan and one entry in the ledger, and starting the first
   * sooner would make more of both.
   */
  private async betweenPasses(until: number, lookMs: number): Promise<void> {
    let looking = true;
    for (let left = until - performance.now(); left > 0 && !this.stopping; left = until - performance.now()) {
      await new Promise((resolve) => setTimeout(resolve, looking ? Math.min(lookMs, left) : left));
      if (!looking || this.stopping) continue;
      try {
        if (this.written()) this.startSpot();
      } catch (error) {
        // Not tried again before the next pass, which would find it anyway.
        looking = false;
        this.log({ event: "look-failed", reason: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  /** Run until stopped. */
  async run(intervalMs = 2000, lookMs: number = config.crawl.lookMs): Promise<void> {
    while (!this.stopping) {
      try {
        await this.tick();
      } catch (error) {
        this.log({ event: "tick-failed", reason: error instanceof Error ? error.message : String(error) });
      }
      await this.betweenPasses(performance.now() + intervalMs, lookMs);
    }
    await Promise.all([...this.running.values()]);
  }

  /** Finish the pages in progress and stop. Scans stay as they are, to be picked up again. */
  async stop(): Promise<void> {
    this.stopping = true;
    await Promise.all([...this.running.values(), this.spot, this.files]);
    await this.browsers.close();
  }
}
