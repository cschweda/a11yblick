import config from "../../../a11yblick.config.ts";
import { SCANS_AT_ONCE, endCancelled, holdScan, isSuspect, nextRequest, restingScans, takeUpScans, yieldScan, dueFiles, enqueueDue, keepFileFacts, heartbeat, markStalled, pruneInstance, pruneLedger, purgeDeletedSites, tidyShots, startNext, workerStarted } from "@a11yblick/db";
import type { BusySite, Db, RestingScan } from "@a11yblick/db";
import type { Module } from "@a11yblick/module-api";
import { askFile, ProxyAway, loadRuleMap, loadTrust, scanVersions } from "@a11yblick/scan-core";
import type { RuleMap, ScanOptions, TrustTable } from "@a11yblick/scan-core";
import { Browsers } from "./browsers.ts";
import type { BrowserSettings } from "./browsers.ts";
import type { DiscoverOptions } from "./crawl.ts";
import { Passes, PassRefused, PassStopped } from "./passes.ts";
import { Slots, runScan } from "./run-scan.ts";
import { testElsewhere } from "./elsewhere.ts";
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
  /** minutes a scan keeps its place while others wait; default: `crawl.turnHours` */
  turnMinutes?: number;
  /** scans in progress at once, of every kind together: `crawl.scansAtOnce`, or fewer, never more */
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
  passTimes?: ConstructorParameters<typeof Passes>[1];
}

interface HeldScan extends BusySite {
  since: number;
  /** it has been told to give its place up */
  yields: boolean;
}

export class Worker {
  readonly browsers: Browsers;
  private readonly slots: Slots;
  private tidiedAt = 0;
  private readonly map: RuleMap;
  private readonly trust: TrustTable;
  private readonly running = new Map<number, Promise<ScanEnd>>();
  private readonly sites = new Map<number, HeldScan>();
  private readonly pace = new Map<number, SitePace>();
  private readonly passes: Passes;
  private stopping = false;
  private first = true;
  private spot: Promise<unknown> | null = null;
  private files: Promise<unknown> | null = null;
  private elsewhere: Promise<unknown> | null = null;
  /** the database's own mark of what others have written to it, when it was last looked at */
  private seen: number | null = null;
  /** a check of one page has ended, and another may be waiting for its place */
  private again = false;
  readonly ended: { scanId: number; end: ScanEnd }[] = [];

  private readonly options: WorkerOptions;

  constructor(options: WorkerOptions) {
    this.options = options;
    this.passes = new Passes(options.db, options.passTimes);
    const concurrency = Math.max(1, options.concurrency ?? 1);
    this.slots = new Slots(concurrency);
    this.browsers = options.browsers ?? new Browsers(options.browser, options.recycleEvery ?? config.scanning.recycleBrowserEvery);
    this.map = options.ruleMap ?? loadRuleMap();
    this.trust = options.trust ?? loadTrust();
  }

  private get maxScans(): number {
    return Math.min(this.options.maxScans ?? SCANS_AT_ONCE, SCANS_AT_ONCE);
  }

  private log(event: Record<string, unknown>): void {
    (this.options.log ?? ((e) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), ...e }) + "\n")))(event);
  }

  /** The scans that hold a place, one that is over but still takes its last picture among them. */
  private busy(): BusySite[] {
    return [...this.sites.values()];
  }

  private begin(scanId: number, siteId: number, type: string): void {
    const site: HeldScan = { siteId, pages: type === "urls", since: Date.now(), yields: false };
    this.sites.set(scanId, site);
    holdScan(this.options.db, scanId, true);
    const run = runScan(
      {
        db: this.options.db,
        browsers: this.browsers,
        slots: this.slots,
        pace: this.pace,
        map: this.map,
        trust: this.trust,
        stopping: () => this.stopping || site.yields,
        pass: (of, stop) => this.passes.get(of, stop),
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
        if (end === "interrupted" && site.yields && !this.stopping) yieldScan(this.options.db, scanId);
        holdScan(this.options.db, scanId, false);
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
      if (![...this.sites.values()].some((s) => s.siteId === siteId)) {
        this.pace.delete(siteId);
        this.passes.forget(siteId);
      }
    });
  }

  /** A check of one page, if one is waiting. It does not wait for the queue or for a page slot: someone is waiting to see it. One at a time. */
  private startSpot(): void {
    if (this.spot) return;
    const { db } = this.options;
    this.spot = runSpotCheck({ db, pass: (of) => this.passes.get(of, () => this.stopping), browsers: this.browsers, map: this.map, trust: this.trust, log: (event) => this.log(event), scan: { ...this.options.scan, ...(this.options.browser.proxy ? { proxy: this.options.browser.proxy } : {}) }, ...(this.options.net ? { net: this.options.net } : {}) })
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
        // On a site behind a password, its own files are asked about as a visitor inside would.
        let pass = null;
        if (new URL(file.url).origin === new URL(file.baseUrl).origin) {
          try {
            pass = await this.passes.get({ id: file.siteId, base_url: file.baseUrl }, () => this.stopping);
          } catch (error) {
            if (error instanceof PassStopped) return;
            if (!(error instanceof PassRefused)) throw error;
            keepFileFacts(db, file.id, { answer: "unknown", httpStatus: null, size: null, modifiedAt: null, problem: error.message });
            continue;
          }
        }
        const facts = await askFile(file.url, { ...net, ...(pass ? { pass } : {}) }).catch((error: unknown) => {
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

  /** Content on other services, one item at a time, and only while no scan has a place: it is nobody's to wait for. */
  private startElsewhere(): void {
    if (this.elsewhere || this.spot || this.sites.size > 0 || !this.options.askFiles) return;
    const { db } = this.options;
    this.elsewhere = testElsewhere({ db, ...(this.options.shots ? { shots: this.options.shots } : {}), browsers: this.browsers, map: this.map, trust: this.trust, log: (event) => this.log(event), scan: { ...this.options.scan, ...(this.options.browser.proxy ? { proxy: this.options.browser.proxy } : {}) }, ...(this.options.net ? { net: this.options.net } : {}) })
      .then((url) => (url ? new Promise<void>((resolve) => setTimeout(resolve, config.elsewhere.pauseMs).unref()) : undefined))
      .catch((error: unknown) => void this.log({ event: "elsewhere-failed", reason: error instanceof Error ? error.message : String(error) }))
      .finally(() => (this.elsewhere = null));
  }

  /** Take a scan that has no worker: left by one that stopped or was killed, resumed after a pause, or that gave its place to others. */
  private takeUp(scan: RestingScan): void {
    this.log({ event: "scan-picked-up", scanId: scan.id });
    this.begin(scan.id, scan.siteId, scan.type);
  }

  /**
   * Fill the places there are, in the order of §6.3: scans that were already
   * under way, then what waits. A scan that gave its place up goes on when
   * everybody who waited at that moment has had a turn.
   */
  private async fill(): Promise<void> {
    const { db } = this.options;
    let versions: Awaited<ReturnType<typeof scanVersions>> | null = null;
    while (this.sites.size < this.maxScans && !this.stopping) {
      // The scanner went down more than once with these at work. Each goes on alone, so that the one to blame is known by the next time.
      if ([...this.sites.keys()].some((id) => isSuspect(db, id))) return;
      const resting = restingScans(db, [...this.sites.keys()]);
      const fresh = resting.filter((s) => s.waitsSince === null);
      const first = fresh.filter((s) => s.suspect).sort((x, y) => x.lost - y.lost)[0] ?? fresh[0];
      if (first) {
        if (first.suspect && this.sites.size > 0) return;
        this.takeUp(first);
        continue;
      }
      const yielded = resting.sort((x, y) => x.waitsSince!.localeCompare(y.waitsSince!))[0];
      if (!nextRequest(db, this.busy(), new Date(), yielded?.waitsSince ?? undefined)) {
        if (!yielded || (yielded.suspect && this.sites.size > 0)) return;
        this.takeUp(yielded);
        continue;
      }
      if (!versions) {
        versions = await this.browsers.use(async (browser) => scanVersions(browser, this.map, this.trust));
        continue; // what waits is looked at again after that pause, and taken as it is now
      }
      const started = startNext(db, { versions, most: this.maxScans, busy: this.busy(), ...(yielded ? { before: yielded.waitsSince! } : {}) });
      if (!started) return;
      const { scanId, request } = started;
      this.log({ event: "scan-started", scanId, siteId: request.site_id, type: request.type, trigger: request.trigger });
      this.begin(scanId, request.site_id, request.type);
    }
  }

  /** Scans that have had their turn give their place up, if somebody waits for one. */
  private yieldTurns(at: Date): void {
    const { db } = this.options;
    // One that goes on alone keeps the other place from being used too, while it runs and while it waits.
    const held = [...this.sites.keys()];
    if (held.length < this.maxScans && !held.some((id) => isSuspect(db, id)) && !restingScans(db, held).some((s) => s.suspect)) return;
    const turn = (this.options.turnMinutes ?? config.crawl.turnHours * 60) * 60_000;
    for (const [scanId, site] of this.sites) {
      if (site.yields || at.getTime() - site.since < turn) continue;
      if (!nextRequest(db, this.busy()) && restingScans(db, [...this.sites.keys()]).length === 0) return;
      site.yields = true;
      this.log({ event: "scan-yields", scanId });
      return; // one at a time: one place is what somebody waits for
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
      for (const scan of takeUpScans(db)) {
        if (scan.pages) this.log({ event: "resumed", scanId: scan.id, pagesRetried: scan.pages });
        if (scan.ended) this.log({ event: "scan-given-up", scanId: scan.id, reason: scan.ended });
      }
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
    this.passes.tidy();
    this.startSpot();
    this.startFiles(at);

    for (const due of enqueueDue(db, at)) this.log({ event: "schedule-due", ...due });
    for (const scanId of markStalled(db, this.options.stallMinutes ?? config.crawl.stallMinutes, at)) this.log({ event: "stalled", scanId });

    for (const scanId of endCancelled(db, [...this.running.keys()])) this.log({ event: "scan-ended", scanId, end: "cancelled" });
    this.yieldTurns(at);
    await this.fill();
    // Whether a check of one page waits is known a moment after startSpot() asked: until then it looks as if one ran.
    if (this.spot) await Promise.race([this.spot, new Promise((resolve) => setImmediate(resolve))]);
    this.startElsewhere();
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
