import config from "../../../a11yblick.config.ts";
import { alert, finishScan, passNeeded, elsewhereChanged, recordFiles, transaction, pruneSite, hasProofPicture, homePictureAt, isHome, saveFocus, saveUnread, saveHomePicture, saveProofPicture, saveShot, frontierClaim, frontierDone, frontierRelease, frontierReleaseAll, frontierSkip, notePage, setScanState, storeModuleRun, storePage, syncChecks, syncPagesFound, versionsChanged } from "@a11yblick/db";
import type { Db, FrontierRow, SiteRow } from "@a11yblick/db";
import { runModules } from "@a11yblick/module-api";
import type { Module } from "@a11yblick/module-api";
import { LIMITS, SCANNER_CONNECTION, failedResult, labelSet, probePage, scanPage } from "@a11yblick/scan-core";
import type { PageResult, RuleMap, ScanOptions, SitePass, TrustTable } from "@a11yblick/scan-core";
import type { Browsers } from "./browsers.ts";
import { PassRefused, PassStopped } from "./passes.ts";
import { SAME_PAGE, SAME_PAGE_HTTP, discover, offerLinks, outOfScope, refusal, rulesFor } from "./crawl.ts";
import type { CrawlRules, DiscoverOptions, Scope } from "./crawl.ts";

// One scan, from discovery to its end (design §6). Everything it knows is in
// the database: a worker that is killed picks the scan up again and loses
// only the pages it was on.

export type ScanEnd = "completed" | "paused" | "cancelled" | "failed" | "interrupted";

/** Page slots shared by every scan the worker runs: the instance's concurrency. */
export class Slots {
  private free: number;
  private readonly waiting: (() => void)[] = [];
  readonly size: number;
  constructor(size: number) {
    this.size = size;
    this.free = size;
  }
  /** `first`: ahead of those already waiting, for a page someone is waiting to see. */
  async take(first = false): Promise<void> {
    if (this.free > 0) {
      this.free--;
      return;
    }
    // First come, first served: scans take turns, page by page.
    await new Promise<void>((resolve) => (first ? this.waiting.unshift(resolve) : this.waiting.push(resolve)));
  }
  give(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.free++;
  }
}

/** What the scans of one site share, when a rescan runs beside another: its pages at once, and its delay between page starts. */
export interface SitePace {
  slots: Slots;
  /** whose turn it is to start a page, when the site asks for a delay: one waits it out, the rest stand in line */
  turn: Slots;
  nextStart: number;
}

export interface RunOptions {
  db: Db;
  browsers: Browsers;
  slots: Slots;
  /** by site; shared by every scan the worker runs */
  pace?: Map<number, SitePace>;
  map: RuleMap;
  trust: TrustTable;
  modules?: Module[];
  /** how the worker's own requests are made (the egress proxy) */
  net?: DiscoverOptions;
  /** passed to every page scan */
  scan?: Pick<ScanOptions, "limits" | "markers" | "proxy">;
  /** pages finished before the share of blocked pages is judged (§5.2) */
  blockedAfter?: number;
  /** share of blocked pages above which the scan pauses */
  blockedShare?: number;
  /** tries, and the wait between them, when the egress proxy itself is unreachable */
  proxyRetries?: number;
  proxyRetryWaitMs?: number;
  /** folder for page pictures (design §5.6); none are taken without it */
  shots?: string;
  /** page-by-page detail is kept for this many of a site's most recent scans (design §9) */
  keepScans?: number;
  /** what opens a site that stands behind one password (design §17.4); null for any other */
  pass?: (site: { id: number; base_url: string }, stop: () => boolean) => Promise<SitePass | null>;
  /** set when the worker is shutting down: stop taking pages */
  stopping?: () => boolean;
  log?: (event: Record<string, unknown>) => void;
}

interface ScanRecord {
  id: number;
  site_id: number;
  type: "full" | "incremental" | "urls";
  state: string;
  urls: string | null;
  cancel_requested: number;
  status_counts: string;
  pages_done: number;
}

/** The cookies of a pass, as the browser takes them: for the site's own address, and out of the reach of the page's scripts. */
export const cookiesOf = (pass: SitePass) => pass.cookies.map((c) => ({ ...c, url: `${pass.origin}/`, httpOnly: true, secure: pass.origin.startsWith("https:") }));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const hostsOf = (baseUrl: string) => {
  const host = new URL(baseUrl).hostname;
  const bare = host.replace(/^www\./, "");
  return [...new Set([host, bare, `www.${bare}`])];
};

export async function runScan(options: RunOptions, scanId: number): Promise<ScanEnd> {
  const { db } = options;
  const log = options.log ?? (() => {});
  const read = () => db.prepare("select id, site_id, type, state, urls, cancel_requested, status_counts, pages_done from scans where id = ?").get(scanId) as unknown as ScanRecord;
  let scan = read();
  const site = db.prepare("select * from sites where id = ?").get(scan.site_id) as unknown as SiteRow;

  try {
    // Discovery. Done again after an interruption: it only adds.
    syncChecks(db, options.map);
    if (scan.state !== "discovering") setScanState(db, scanId, "discovering");
    const released = frontierReleaseAll(db, scanId, true);
    if (released) log({ event: "resumed", scanId, pagesRetried: released });
    // A site behind one password is opened first, robots.txt and all. One that cannot be is not scanned: its password page is no page of the site.
    const over = () => Boolean(options.stopping?.()) || read().cancel_requested === 1;
    const shut = (why: string): ScanEnd => {
      const said = `The site could not be opened with its password, so the scan is paused. ${why}`;
      setScanState(db, scanId, "paused", { pauseReason: said });
      alert(db, { siteId: site.id, scanId, kind: "paused-password", message: said });
      return "paused";
    };
    let pass: SitePass | null = null;
    try {
      pass = (await options.pass?.(site, over)) ?? null;
    } catch (error) {
      if (error instanceof PassRefused) return shut(error.message);
      if (!(error instanceof PassStopped)) throw error;
      if (options.stopping?.()) return "interrupted";
      finishScan(db, scanId, "cancelled");
      return "cancelled";
    }
    // Read from behind a password, at any time in this scan: once that password is removed, no picture is kept of it.
    let inside = pass !== null;
    const leftBehind = () => inside && !passNeeded(db, site.id);
    const { robots, notes } = await discover(db, scan, site, { ...options.net, ...(pass ? { pass } : {}), stop: () => Boolean(options.stopping?.()) || read().cancel_requested === 1 });
    const rules = rulesFor(site, robots);
    for (const note of notes) log({ event: "discovery", scanId, note });
    setScanState(db, scanId, "scanning");

    const changed = versionsChanged(db, scanId);
    const contentSelector = site.content_selector ?? undefined;
    const delayMs = Math.min(Math.max(site.crawl_delay_ms, robots.crawlDelayMs ?? 0), 30_000);
    const staleBefore = new Date(Date.now() - site.stale_days * 86_400_000).toISOString();
    const pageOptions: ScanOptions = { ...options.scan, ruleMap: options.map, trust: options.trust, scopeHosts: hostsOf(site.base_url), ...(contentSelector ? { contentSelector } : {}), ...(site.press_first ? { pressFirst: site.press_first } : {}), ...(options.shots ? { screenshot: true } : {}), ...(pass ? { cookies: cookiesOf(pass) } : {}) };

    let end: ScanEnd | null = null;
    const lanes = Math.max(1, Math.min(site.concurrency ?? options.slots.size, options.slots.size));
    const pace: SitePace = options.pace?.get(site.id) ?? { slots: new Slots(lanes), turn: new Slots(1), nextStart: 0 };
    options.pace?.set(site.id, pace);
    // A few pages someone has just changed go ahead of a long scan's; a long list takes turns with it.
    const first = scan.type === "urls" && (JSON.parse(scan.urls ?? "[]") as string[]).length <= config.crawl.rescanFirstPages;
    // While pages are left to another scan of the site, this one is waiting, not stalled.
    let toldAt = Date.now();
    const waitForOther = () => {
      if (Date.now() - toldAt < 60_000) return;
      toldAt = Date.now();
      db.prepare("update scans set last_progress_at = ? where id = ?").run(new Date().toISOString(), scanId);
    };
    // Pages in a row that used up all the time a page has.
    let slow = 0;
    const failures = new Map<string, number>();
    const proxyFailures = new Map<string, number>();
    // Rules an engine reported that the map has no entry for: shown to an admin, never scored (design §5.5).
    const unmapped = new Set<string>();

    // A picture that cannot be kept (a full disk) is no reason to lose anything else.
    const keepHome = (jpeg: Buffer | undefined) => {
      if (!options.shots || !jpeg || leftBehind()) return;
      try {
        saveHomePicture(options.shots, site.id, jpeg);
      } catch (error) {
        log({ event: "screenshot-not-kept", scanId, url: site.base_url, error: error instanceof Error ? error.message : String(error) });
      }
    };

    // Whether this scan has opened the home page, as a page or for its picture: it is not opened a second time.
    let looked = false;

    const visit = async (row: FrontierRow): Promise<void> => {
      // Incremental (§6.2): a page is scanned when it is new, its sitemap
      // date changed, its last result is stale, its last attempt failed, or
      // its content changed.
      // Otherwise it is left alone, and so are its occurrences.
      let links: string[] | null = null;
      const home = Boolean(options.shots) && isHome(row.url, site.base_url);
      // A page chosen for the public Proof page: a clean picture of it is wanted too.
      const chosen = options.shots ? (db.prepare("select id from pages where site_id = ? and url = ? and proof_picture = 1").get(site.id, row.url) as { id: number } | undefined) : undefined;
      const noPicture = chosen !== undefined && !hasProofPicture(options.shots!, site.id, chosen.id);
      if (home) looked = true;
      const givenUp = row.lost >= config.crawl.lostAtMost;
      if (scan.type === "incremental" && !givenUp) {
        const known = db
          .prepare(
            "select p.id, p.lastmod, p.content_hash, p.latest_status, (select coalesce(r.frames_unread, 0) from page_results r where r.id = p.latest_scanned_result_id) as frames_unread, (select r.created_at from page_results r join scans s on s.id = r.scan_id where r.id = p.latest_scanned_result_id and s.state = 'completed') as scanned_at from pages p where p.site_id = ? and p.url = ?",
          )
          .get(site.id, row.url) as { id: number; lastmod: string | null; content_hash: string | null; latest_status: string | null; frames_unread: number | null; scanned_at: string | null } | undefined;
        // A page the last attempt could not read is always tried in full: skipped as
        // "unchanged", it would go on being shown as not read when it can be.
        // So is one whose newest result is from a scan that was cancelled or failed: that result does not count.
        // So is a page chosen for Proof that has no picture yet.
        // And one with a frame that gave no content: what is in it may be back.
        const mustScan = noPicture || (known?.frames_unread ?? 0) > 0 || !known?.scanned_at || known.latest_status !== "scanned" || !known.content_hash || known.scanned_at < staleBefore || (row.lastmod !== null && row.lastmod !== known.lastmod);
        if (!mustScan) {
          const probe = await options.browsers.use((browser) => probePage(browser, row.url, { ...pageOptions, homePicture: home }));
          keepHome(probe.homePicture);
          // The page may be the same and what it leads to another: a menu around the content is not compared, and links are.
          if (probe.status === "scanned" && probe.contentHash === known.content_hash && !elsewhereChanged(db, site.id, known.id, probe.links, probe.hiddenLinks, probe.embeds)) {
            frontierSkip(db, scanId, row.url, "unchanged since its last scan");
            offerLinks(db, scanId, probe.links, rules, (row.depth ?? 0) + 1);
            transaction(db, () => recordFiles(db, site.id, known.id, probe.links, probe.hiddenLinks));
            syncPagesFound(db, scanId);
            db.prepare("update scans set last_progress_at = ? where id = ?").run(new Date().toISOString(), scanId);
            return;
          }
          // Changed, or no longer a page that scans: find out properly.
        }
      }

      let page: PageResult;
      try {
        // The count is kept in the database: the scanner that would have remembered is the one that went down.
        if (givenUp) page = await options.browsers.use(async (browser) => failedResult(browser, row.url, `the scanner stopped ${row.lost} times while it was on this page`, options.map, options.trust));
        else page = await options.browsers.use((browser) => scanPage(browser, row.url, { ...pageOptions, homePicture: home, cleanPicture: chosen !== undefined }));
      } catch (error) {
        // The scanner's own failure (a browser that died), not the page's.
        const tries = (failures.get(row.url) ?? 0) + 1;
        failures.set(row.url, tries);
        const reason = error instanceof Error ? error.message.split("\n")[0]! : String(error);
        log({ event: "page-error", scanId, url: row.url, tries, reason });
        if (tries < 2) {
          frontierRelease(db, scanId, row.url);
          return;
        }
        page = await options.browsers.use(async (browser) => failedResult(browser, row.url, `scan error: ${reason}`, options.map, options.trust));
      }
      // The scanner's own proxy did not answer (an update is restarting it):
      // nothing was learned about the page, so it is not recorded as failed.
      if (page.status === "failed" && (page.statusReason?.startsWith(SCANNER_CONNECTION) || /ERR_PROXY_CONNECTION_FAILED/.test(page.statusReason ?? ""))) {
        const tries = (proxyFailures.get(row.url) ?? 0) + 1;
        proxyFailures.set(row.url, tries);
        if (tries <= (options.proxyRetries ?? config.crawl.proxyRetries)) {
          log({ event: "proxy-unreachable", scanId, url: row.url, tries });
          frontierRelease(db, scanId, row.url);
          await sleep(options.proxyRetryWaitMs ?? config.crawl.proxyRetryWaitMs);
          return;
        }
      }
      labelSet([page], options.map);
      links = page.links ?? [];
      for (const rule of page.unmappedRules ?? []) unmapped.add(rule);

      // The page's result, its lifecycle changes and the scan's progress: one transaction.
      const stored = storePage(db, site.id, scanId, page, { map: options.map, versionsChanged: changed });
      keepHome(page.homePicture);
      if (options.shots && page.screenshot) {
        // A picture that cannot be kept (a full disk) is no reason to lose the page's result.
        try {
          saveShot(db, options.shots, site.id, stored.pageId, scanId, page.screenshot);
          saveFocus(options.shots, site.id, stored.pageId, page.focus ?? []);
          saveUnread(options.shots, site.id, stored.pageId, [...(page.imageText?.pictures ?? []), ...(page.tooWide?.pictures ?? [])]);
          if (page.cleanPicture && !leftBehind()) saveProofPicture(options.shots, site.id, stored.pageId, page.cleanPicture);
        } catch (error) {
          options.log?.({ event: "screenshot-not-kept", scanId, url: row.url, error: error instanceof Error ? error.message : String(error) });
        }
      }
      slow = page.status === "failed" && page.statusReason?.startsWith("timed out: the page was still not tested") ? slow + 1 : 0;
      notePage(db, site.id, row.url, { lastmod: row.lastmod, depth: row.depth });
      frontierDone(db, scanId, row.url);
      db.prepare("update scans set state = 'scanning' where id = ? and state = 'stalled'").run(scanId);

      if (scan.type !== "urls" && page.status === "scanned") {
        offerLinks(db, scanId, links, rules, (row.depth ?? 0) + 1);
        syncPagesFound(db, scanId);
      }
      // A full or incremental scan running beside this one leaves the page to
      // it (frontierClaim), so the links on it are handed over.
      if (scan.type === "urls" && page.status === "scanned") {
        const beside = db.prepare("select f.scan_id, f.depth from frontier f join scans s on s.id = f.scan_id where f.url = ? and s.site_id = ? and s.id < ? and s.type <> 'urls' and s.state in ('discovering', 'scanning', 'stalled', 'paused', 'queued')").all(row.url, site.id, scanId) as { scan_id: number; depth: number | null }[];
        for (const other of beside) {
          offerLinks(db, other.scan_id, links, rules, (other.depth ?? 0) + 1);
          syncPagesFound(db, other.scan_id);
        }
      }

      if (options.modules?.length && page.status === "scanned") {
        const enabled = new Set(JSON.parse(site.enabled_modules || "[]") as string[]);
        const modules = options.modules.filter((m) => enabled.has(m.id));
        // Modules run after the result is stored; nothing they do can change it (§5.9).
        for (const run of modules.length ? await runModules(modules, { site: { id: site.id, name: site.name, baseUrl: site.base_url }, page }) : []) {
          try {
            storeModuleRun(db, scanId, stored.pageId, run);
          } catch (error) {
            log({ event: "module-not-stored", scanId, module: run.moduleId, reason: error instanceof Error ? error.message : String(error) });
          }
        }
      }
      log({ event: "page", scanId, url: row.url, status: page.status, ms: page.timing.totalMs });
    };

    const slowNow = (): string | null =>
      slow >= config.crawl.slowPagesToPause ? `${slow} pages in a row were still not tested when their time ran out (${Math.round((pageOptions.limits?.pageMs ?? LIMITS.pageMs ?? 0) / 1000)} seconds each). The scan is paused so that others can go on; find out why the site is so slow, then resume or cancel it.` : null;
    const blockedNow = (): string | null => {
      const fresh = read();
      const counts = JSON.parse(fresh.status_counts) as Record<string, number>;
      const blocked = counts.blocked ?? 0;
      const after = options.blockedAfter ?? 10;
      if (fresh.pages_done >= after && blocked / fresh.pages_done > (options.blockedShare ?? config.crawl.blockedShareToPause)) {
        return `${blocked} of the first ${fresh.pages_done} pages were blocked (a firewall or challenge page). The scan is paused so the site is not hammered; arrange for the scanner to be allowed, then resume.`;
      }
      return null;
    };

    /** One page opened, when its turn comes: the site's delay between page starts (its own setting or robots.txt), then a place. */
    const inTurn = async (open: () => Promise<void>): Promise<void> => {
      if (delayMs > 0) {
        await pace.turn.take(first);
        const wait = pace.nextStart - Date.now();
        if (wait > 0) await sleep(wait);
        pace.nextStart = Date.now() + delayMs;
        pace.turn.give();
      }
      await pace.slots.take(first);
      await options.slots.take(first);
      try {
        await open();
      } finally {
        options.slots.give();
        pace.slots.give();
      }
    };

    const lane = async (): Promise<void> => {
      for (;;) {
        if (end) return;
        scan = read();
        if (scan.cancel_requested) {
          end = "cancelled";
          return;
        }
        if (options.stopping?.()) {
          end = "interrupted";
          return;
        }
        // The cookie is renewed as it ages; without one, the pages left would be read as the password page.
        if (options.pass) {
          try {
            const now = await options.pass(site, () => over() || end !== null);
            if (now) {
              inside = true;
              pageOptions.cookies = cookiesOf(now);
            } else delete pageOptions.cookies;
          } catch (error) {
            if (end || error instanceof PassStopped) continue;
            if (!(error instanceof PassRefused)) throw error;
            end = shut(error.message);
            return;
          }
          if (end) return;
        }
        const blocked = blockedNow();
        const why = blocked ?? slowNow();
        if (why) {
          end = "paused";
          setScanState(db, scanId, "paused", { pauseReason: why });
          alert(db, { siteId: site.id, scanId, kind: blocked ? "paused-blocked" : "paused-slow", message: why });
          return;
        }
        let held = false;
        const row = frontierClaim(db, scanId, () => (held = true));
        if (!row) {
          if (held) {
            waitForOther();
            await sleep(250);
            continue;
          }
          // Nothing waiting. Another lane may still add links; done when no
          // page is in progress either.
          const busy = (db.prepare("select count(*) as n from frontier where scan_id = ? and state = 'claimed'").get(scanId) as { n: number }).n;
          if (busy === 0) return;
          await sleep(50);
          continue;
        }
        try {
          await inTurn(async () => {
            // It can have waited minutes for its turn: a scan that is over by now opens no further page.
            if (end || read().cancel_requested || options.stopping?.()) return frontierRelease(db, scanId, row.url);
            db.prepare("update scans set current_url = ? where id = ?").run(row.url, scanId);
            await visit(row);
          });
        } catch (error) {
          // Anything unforeseen: the page goes back, the scan fails below.
          frontierRelease(db, scanId, row.url);
          throw error;
        }
      }
    };

    // Every scan, full or partial, takes a new picture of the home page (design §10.5; the owner's
    // decision of December 27, 2026). One that reads the home page takes it then; any other opens
    // the page for the picture alone, and nothing about the page's result or the score is touched.
    const since = Date.parse((db.prepare("select started_at from scans where id = ?").get(scanId) as { started_at: string }).started_at);
    const homeTaken = async (): Promise<void> => {
      if (looked || !options.shots || options.stopping?.() || (homePictureAt(options.shots, site.id) ?? 0) >= since || refusal(site.base_url, rules)) return;
      // A page an admin set aside is not opened, whatever for (§7.3).
      const aside = db.prepare("select url from pages where site_id = ? and set_aside_at is not null").all(site.id) as { url: string }[];
      if (aside.some((page) => isHome(page.url, site.base_url))) return;
      looked = true;
      const usual = options.scan?.limits ?? LIMITS;
      const limits = { ...usual, loadMs: Math.min(usual.loadMs, config.scanning.picture.homeLookMs), pageMs: Math.min(usual.pageMs ?? Infinity, config.scanning.picture.homeLookMs) };
      try {
        await inTurn(async () => {
          const probe = await options.browsers.use((browser) => probePage(browser, site.base_url, { ...pageOptions, limits, homePicture: true }));
          keepHome(probe.homePicture);
          if (!probe.homePicture) log({ event: "home-picture-not-taken", scanId, status: probe.status, reason: probe.statusReason });
        });
      } catch (error) {
        log({ event: "home-picture-not-taken", scanId, reason: error instanceof Error ? error.message.split("\n")[0] : String(error) });
      }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
    // Asked for while the last page was read: a cancelled scan never moves the score (§6.3).
    if ((end as ScanEnd | null) === null && read().cancel_requested) end = "cancelled" as ScanEnd;

    if (end === "paused") return "paused";
    if (end === "interrupted") {
      // Left as it is, in `scanning`: the next worker carries on.
      frontierReleaseAll(db, scanId);
      return "interrupted";
    }
    if (end === "cancelled") {
      finishScan(db, scanId, "cancelled");
      pruneSite(db, site.id, options.keepScans);
      return "cancelled";
    }
    setScanState(db, scanId, "finalizing");
    syncPagesFound(db, scanId);
    // A page on record under the spelling this scan set aside (design §6.1)
    // is retired: it is the same page as the one just scanned, and left in
    // place it would be counted twice. Its occurrences are neither open nor
    // fixed; the kept page carries them now.
    if (scan.type !== "urls") {
      const twins = db
        .prepare("select f.url, f.reason from frontier f join pages p on p.site_id = ? and p.url = f.url where f.scan_id = ? and f.state = 'skipped' and (f.reason like ? or f.reason like ?) and (p.latest_status is null or p.latest_status not in ('gone', 'redirected-out', 'skipped', 'not-html')) and not exists (select 1 from page_attempts a where a.page_id = p.id and a.scan_id > f.scan_id)")
        .all(site.id, scanId, `${SAME_PAGE}%`, `${SAME_PAGE_HTTP}%`) as { url: string; reason: string }[];
      for (const twin of twins) {
        const kept = twin.reason.slice((twin.reason.startsWith(SAME_PAGE) ? SAME_PAGE : SAME_PAGE_HTTP).length + 1);
        // Only when the kept spelling was read: a page is never retired in favour of one that was not.
        const read = db.prepare("select 1 from page_attempts a join pages p on p.id = a.page_id where a.scan_id = ? and p.site_id = ? and p.url = ? and a.status = 'scanned'").get(scanId, site.id, kept) ?? db.prepare("select 1 from frontier where scan_id = ? and url = ? and reason = 'unchanged since its last scan'").get(scanId, kept);
        if (!read) continue;
        const gone = await options.browsers.use(async (browser) => ({ ...failedResult(browser, twin.url, twin.reason, options.map, options.trust), status: "skipped" as const }));
        storePage(db, site.id, scanId, gone, { map: options.map, versionsChanged: changed, uncounted: true });
      }
      if (twins.length) log({ event: "duplicates-retired", scanId, pages: twins.length });
      // So is a page the site's settings have left out since it was read
      // (design §7.3: the score is of the pages in scope). robots.txt does
      // not retire a page: one that cannot be read refuses everything.
      const scope = JSON.parse(site.scope || "{}") as Scope;
      const known = db
        .prepare("select url from pages p where site_id = ? and (latest_status is null or latest_status not in ('gone', 'redirected-out', 'skipped', 'not-html')) and not exists (select 1 from page_attempts a where a.page_id = p.id and a.scan_id > ?)")
        .all(site.id, scanId) as { url: string }[];
      const leftOut = known.flatMap(({ url }) => {
        const why = outOfScope(url, scope);
        return why ? [{ url, why }] : [];
      });
      if (leftOut.length) {
        await options.browsers.use(async (browser) => {
          for (const { url, why } of leftOut) {
            storePage(db, site.id, scanId, { ...failedResult(browser, url, why, options.map, options.trust), status: "skipped" as const }, { map: options.map, versionsChanged: changed, uncounted: true });
          }
        });
        log({ event: "out-of-scope-retired", scanId, pages: leftOut.length });
      }
    }
    if (unmapped.size) alert(db, { siteId: site.id, scanId, kind: "unmapped-rules", message: `Not in the rule map, so reported but not scored: ${[...unmapped].sort().join(", ").slice(0, 900)}` });
    finishScan(db, scanId, "completed");
    pruneSite(db, site.id, options.keepScans);
    // After the end: nobody waits for the picture to see the result, and nothing about it can change how the scan ended.
    await homeTaken();
    return "completed";
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    log({ event: "scan-failed", scanId, reason });
    alert(db, { siteId: site.id, scanId, kind: "scan-failed", message: reason.split("\n")[0]!.slice(0, 500) });
    finishScan(db, scanId, "failed");
    pruneSite(db, site.id, options.keepScans);
    return "failed";
  }
}

export type { CrawlRules };
