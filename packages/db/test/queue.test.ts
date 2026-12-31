import { describe, expect, it } from "vitest";
import { fork } from "node:child_process";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import config from "../../../a11yblick.config.ts";
import { activeScan, cancelRequest, cancelScan, enqueueDue, finishScan, markStalled, alerts, nextOccurrence, nextRequest, nextScheduled, openDb, queuedRequest, queuedRescan, activeRescan, frontierAdd, frontierClaim, frontierDone, storePage, requestScan, setSchedules, siteStatus, startScan, startNext, scansRunning, scansWaitingFor, waitingInOrder, holdSite, resumeScan, takeWorkerPlace, takeUpScans, restingScans, holdScan, endCancelled, upsertSite } from "../src/index.ts";
import type { Db } from "../src/index.ts";

const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;

function fresh(): { db: Db; site: number; other: number } {
  const db = openDb(":memory:");
  return { db, site: upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id, other: upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id };
}

/** What the worker does with the next request. */
const start = (db: Db, at?: Date): number | null => startNext(db, { versions: VERSIONS, ...(at ? { at } : {}) })?.scanId ?? null;

describe("queue rules (design §6.3)", () => {
  it("a requested scan starts when nothing is running", () => {
    const { db, site } = fresh();
    const asked = requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    expect(asked).toMatchObject({ merged: false, waitingFor: null });
    const scanId = start(db);
    expect(scanId).not.toBeNull();
    expect(activeScan(db, site)).toMatchObject({ id: scanId, state: "discovering" });
    expect(queuedRequest(db, site)).toBeNull();
  });

  it("a second full or incremental request waits; a rescan of pages runs beside the long scan", () => {
    const { db, site } = fresh();
    requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    const long = start(db)!;
    expect(requestScan(db, site, { type: "incremental", trigger: "schedule", by: "schedule" })).toMatchObject({ merged: false, waitingFor: long });
    expect(start(db)).toBeNull();
    // Not folded into what waits, and not kept waiting by what runs.
    const asked = requestScan(db, site, { type: "urls", urls: ["https://one.test/a"], trigger: "user", by: "ben" });
    expect(asked).toMatchObject({ merged: false, waitingFor: null });
    const rescan = start(db)!;
    expect(activeRescan(db, site)).toMatchObject({ id: rescan });
    expect(activeScan(db, site)).toMatchObject({ id: long });
    expect(siteStatus(db, site)).toMatchObject({ current: { scanId: long }, beside: { scanId: rescan, type: "urls" } });
    // One rescan at a time: the next list waits for it.
    expect(requestScan(db, site, { type: "urls", urls: ["https://one.test/b"], trigger: "user", by: "ben" })).toMatchObject({ waitingFor: rescan });
    expect(start(db)).toBeNull();
    finishScan(db, rescan, "completed");
    expect(start(db)).not.toBeNull();
    expect(queuedRequest(db, site)).toMatchObject({ type: "incremental" });
  });

  it("a full scan does not start while a rescan runs", () => {
    const { db, site } = fresh();
    requestScan(db, site, { type: "urls", urls: ["https://one.test/a"], trigger: "user", by: "ben" });
    const rescan = start(db)!;
    requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    expect(start(db)).toBeNull();
    finishScan(db, rescan, "completed");
    expect(start(db)).not.toBeNull();
  });

  it("requests of one kind merge into the one that waits; everyone who asked is kept", () => {
    const { db, site } = fresh();
    requestScan(db, site, { type: "urls", urls: ["https://one.test/a"], trigger: "user", by: "ben" });
    expect(requestScan(db, site, { type: "urls", urls: ["https://one.test/b", "https://one.test/a"], trigger: "user", by: "cy" }).merged).toBe(true);
    expect(JSON.parse(queuedRescan(db, site)!.urls)).toEqual(["https://one.test/a", "https://one.test/b"]);
    expect(JSON.parse(queuedRescan(db, site)!.requested_by)).toEqual(["ben", "cy"]);
    requestScan(db, site, { type: "incremental", trigger: "schedule", by: "schedule" });
    // a full scan absorbs an incremental one, and a narrower request does not narrow it again
    expect(requestScan(db, site, { type: "full", trigger: "user", by: "dee" }).request).toMatchObject({ type: "full", trigger: "user" });
    expect(requestScan(db, site, { type: "incremental", trigger: "user", by: "ana" }).request.type).toBe("full");
    expect(JSON.parse(queuedRequest(db, site)!.requested_by)).toEqual(["schedule", "dee", "ana"]);
    expect((db.prepare("select count(*) as n from scan_requests where site_id = ? and state = 'queued'").get(site) as { n: number }).n).toBe(2);
  });

  it("a waiting list of pages grows only so far; the first list is taken whatever its length", () => {
    const { db, site } = fresh();
    const some = (from: number, n: number) => Array.from({ length: n }, (_, i) => `https://one.test/p${from + i}`);
    const { pages, kilobytes } = config.crawl.rescanList;
    requestScan(db, site, { type: "urls", urls: some(0, pages - 10), trigger: "user", by: "ana" });
    requestScan(db, site, { type: "urls", urls: some(pages - 10, 10), trigger: "user", by: "ana" });
    expect(() => requestScan(db, site, { type: "urls", urls: some(pages, 1), trigger: "user", by: "ben" })).toThrow(/full scan/);
    // Pages already on it are no more pages.
    expect(requestScan(db, site, { type: "urls", urls: some(0, 5), trigger: "user", by: "ben" }).merged).toBe(true);
    expect((JSON.parse(queuedRescan(db, site)!.urls) as string[]).length).toBe(pages);
    cancelRequest(db, queuedRescan(db, site)!.id);
    expect(requestScan(db, site, { type: "urls", urls: some(0, pages + 5), trigger: "user", by: "ana" }).merged).toBe(false);
    cancelRequest(db, queuedRescan(db, site)!.id);
    const long = (n: number) => `https://one.test/${n}?${"x".repeat(kilobytes * 600)}`;
    requestScan(db, site, { type: "urls", urls: [long(1)], trigger: "user", by: "ana" });
    expect(() => requestScan(db, site, { type: "urls", urls: [long(2)], trigger: "user", by: "ana" })).toThrow(/full scan/);
  });

  it("no page is read by a scan after a later scan has read it", () => {
    const { db, site } = fresh();
    const [a, b, c] = ["https://one.test/a", "https://one.test/b", "https://one.test/c"];
    const begin = (type: "full" | "urls") => startScan(db, site, { type, trigger: "user", versions: VERSIONS, pagesFound: 0 });
    const read = (scanId: number, url: string) => {
      storePage(db, site, scanId, { url, status: "failed", statusReason: "t", httpStatus: null, timing: {}, network: {}, attempts: 1, findings: [] } as never, { map: { checks: {} } as never, versionsChanged: false });
      frontierDone(db, scanId, url);
    };
    const claim = (scanId: number) => {
      let held = false;
      const row = frontierClaim(db, scanId, () => (held = true));
      return row ? row.url : held ? "held" : null;
    };
    const long = begin("full");
    for (const url of [a, b, c]) frontierAdd(db, long, url, { source: "sitemap" });
    expect(claim(long)).toBe(a);
    const rescan = begin("urls");
    for (const url of [a, b]) frontierAdd(db, rescan, url, { source: "list" });
    // The long scan is on /a at this moment: the rescan takes /b first, then waits.
    expect(claim(rescan)).toBe(b);
    expect(claim(rescan)).toBe("held");
    // /b belongs to the rescan now: the long scan passes over it.
    read(long, a);
    expect(claim(long)).toBe(c);
    read(long, c);
    expect(claim(long)).toBe("held");
    expect(claim(rescan)).toBe(a);
    read(rescan, a);
    read(rescan, b);
    finishScan(db, rescan, "completed");
    expect(claim(long)).toBeNull();
    expect(db.prepare("select state, reason from frontier where scan_id = ? and url = ?").get(long, b)).toMatchObject({ state: "skipped", reason: `read by scan ${rescan} while this one ran` });
    // A rescan that was cancelled counts for nothing: the long scan reads the page itself.
    frontierAdd(db, long, "https://one.test/d", { source: "link", depth: 1 });
    const dropped = begin("urls");
    frontierAdd(db, dropped, "https://one.test/d", { source: "list" });
    expect(claim(long)).toBe("held");
    finishScan(db, dropped, "cancelled");
    expect(claim(long)).toBe("https://one.test/d");
  });

  it("the queued scan starts when the running one finishes", () => {
    const { db, site } = fresh();
    requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    const first = start(db)!;
    requestScan(db, site, { type: "incremental", trigger: "user", by: "ben" });
    expect(start(db)).toBeNull();
    finishScan(db, first, "completed");
    const second = start(db);
    expect(second).not.toBeNull();
    expect(db.prepare("select type, request_id from scans where id = ?").get(second!)).toMatchObject({ type: "incremental" });
  });

  it("a paused or stalled scan still holds its site", () => {
    const { db, site } = fresh();
    requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    const first = start(db)!;
    db.prepare("update scans set state = 'paused' where id = ?").run(first);
    requestScan(db, site, { type: "full", trigger: "user", by: "ben" });
    expect(start(db)).toBeNull();
    // cancelling the paused scan frees the site
    expect(cancelScan(db, first)).toBe(true);
    expect(db.prepare("select state from scans where id = ?").get(first)).toMatchObject({ state: "cancelled" });
    expect(start(db)).not.toBeNull();
  });

  it("a waiting request can be cancelled; a running scan is asked to stop", () => {
    const { db, site } = fresh();
    requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    const running = start(db)!;
    const waiting = requestScan(db, site, { type: "full", trigger: "user", by: "ben" }).request;
    expect(cancelRequest(db, waiting.id)).toBe(true);
    expect(cancelRequest(db, waiting.id)).toBe(false);
    expect(queuedRequest(db, site)).toBeNull();
    expect(cancelScan(db, running)).toBe(true);
    expect(db.prepare("select state, cancel_requested from scans where id = ?").get(running)).toMatchObject({ state: "discovering", cancel_requested: 1 });
    finishScan(db, running, "cancelled");
    expect(cancelScan(db, running)).toBe(false);
  });

  it("a person waiting comes before a schedule, and sites take turns", () => {
    const { db, site, other } = fresh();
    const third = upsertSite(db, { name: "Three", baseUrl: "https://three.test/" }).id;
    requestScan(db, site, { type: "full", trigger: "schedule", by: "schedule" });
    requestScan(db, other, { type: "full", trigger: "user", by: "ana" });
    expect(nextRequest(db)!.site_id).toBe(other);
    // Among equals, the site that has waited longest since a scan started goes first.
    const old = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0 });
    finishScan(db, old, "completed");
    requestScan(db, third, { type: "full", trigger: "schedule", by: "schedule" });
    cancelRequest(db, queuedRequest(db, other)!.id);
    expect(nextRequest(db)!.site_id).toBe(third); // never scanned, ahead of the site scanned a moment ago
    expect(nextRequest(db, [{ siteId: third, pages: false }])!.site_id).toBe(site);
  });
});

describe("two scans at once, and no more", () => {
  const many = (n: number, db: Db = openDb(":memory:")) => ({ db, sites: Array.from({ length: n }, (_, i) => upsertSite(db, { name: `S${i}`, baseUrl: `https://s${i}.test/` }).id) });
  const waiting = (db: Db) => (db.prepare("select count(*) as n from scan_requests where state = 'queued'").get() as { n: number }).n;
  const full = (db: Db, site: number, by = "ana") => requestScan(db, site, { type: "full", trigger: "user", by }).request;
  const pages = (db: Db, site: number) => requestScan(db, site, { type: "urls", urls: ["https://s.test/a"], trigger: "user", by: "ben" }).request;

  it("is the limit in the settings", () => expect(config.crawl.scansAtOnce).toBe(2));

  it("any number may wait; two run, whatever their kind, and nobody can ask for a higher limit", () => {
    const { db, sites } = many(30);
    sites.forEach((site, i) => void (full(db, site, `p${i}`), requestScan(db, site, { type: "urls", urls: ["https://s.test/a"], trigger: "user", by: `p${i}` })));
    expect(waiting(db)).toBe(60);
    const running = [start(db), start(db)];
    expect(running).not.toContain(null);
    expect(start(db)).toBeNull();
    expect(startNext(db, { versions: VERSIONS, most: 50 })).toBeNull();
    expect(scansRunning(db)).toBe(2);
    expect(waiting(db)).toBe(58);
    // One ends, one starts, until none waits: each request became exactly one scan.
    for (let id = running.shift(); id; id = running.shift()) {
      finishScan(db, id, "completed");
      const next = start(db);
      if (next) running.push(next);
      expect(scansRunning(db)).toBeLessThanOrEqual(2);
    }
    expect(waiting(db)).toBe(0);
    expect(db.prepare("select count(*) as n, count(distinct request_id) as d from scans").get()).toEqual({ n: 60, d: 60 });
  });

  it("one person may have only so many waiting; others, a schedule and joining what waits are never refused for it", () => {
    const most = config.crawl.waitingPerPerson;
    const { db, sites } = many(most + 3);
    for (const site of sites.slice(0, most)) full(db, site);
    expect(() => full(db, sites[most]!)).toThrow(/already have 10 scans waiting/);
    expect(scansWaitingFor(db, "ana")).toBe(most);
    expect(scansWaitingFor(db, "an")).toBe(0);
    expect(full(db, sites[0]!).merged).toBe(1);
    full(db, sites[most]!, "ben");
    expect(requestScan(db, sites[most]!, { type: "full", trigger: "user", by: "ana" }).merged).toBe(true);
    requestScan(db, sites[most + 1]!, { type: "full", trigger: "schedule", by: "schedule" });
    requestScan(db, sites[most + 2]!, { type: "full", trigger: "user", by: "ana", counted: true });
    expect(waiting(db)).toBe(most + 3);
  });

  it("a stalled scan keeps its place; a paused one gives it up, and waits for one when it is resumed", () => {
    const { db, sites } = many(4);
    for (const site of sites) full(db, site);
    const [a, b] = [start(db)!, start(db)!];
    db.prepare("update scans set state = 'stalled' where id = ?").run(a);
    expect(start(db)).toBeNull();
    db.prepare("update scans set state = 'paused' where id = ?").run(b);
    expect(start(db)).not.toBeNull();
    expect(resumeScan(db, b)).toBe(true);
    expect(db.prepare("select state from scans where id = ?").get(b)).toMatchObject({ state: "queued" });
    expect(scansRunning(db)).toBe(2);
    expect(start(db)).toBeNull();
    // One that waits for its place after a pause can be cancelled like one that is paused.
    expect(cancelScan(db, b)).toBe(true);
    expect(db.prepare("select state from scans where id = ?").get(b)).toMatchObject({ state: "cancelled" });
  });

  it("a crash between the scan and the mark on its request leaves neither", () => {
    const { db, sites } = many(1);
    full(db, sites[0]!);
    db.exec("create trigger crash before update of state on scan_requests begin select raise(abort, 'crash'); end");
    expect(() => start(db)).toThrow(/crash/);
    expect(db.prepare("select count(*) as n from scans").get()).toEqual({ n: 0 });
    expect(waiting(db)).toBe(1);
    db.exec("drop trigger crash");
    expect(start(db)).not.toBeNull();
    expect(start(db)).toBeNull();
  });

  it("who has waited long goes first, so nobody is kept waiting by others asking again and again", () => {
    const { db, sites } = many(3);
    const [old, busy, third] = sites as [number, number, number];
    requestScan(db, old, { type: "incremental", trigger: "schedule", by: "schedule" });
    const later = new Date(Date.now() + config.crawl.waitedLongHours * 3_600_000 + 60_000);
    pages(db, busy);
    full(db, third);
    expect(nextRequest(db)!.site_id).toBe(busy);
    db.prepare("update scan_requests set created_at = ? where site_id <> ?").run(later.toISOString(), old);
    expect(nextRequest(db, [], later)!.site_id).toBe(old);
    // Nor by rescans of its own site, one after another.
    pages(db, old);
    db.prepare("update scan_requests set created_at = ? where type = 'urls'").run(later.toISOString());
    const rescan = startScan(db, old, { type: "urls", trigger: "user", versions: VERSIONS, pagesFound: 0 });
    finishScan(db, rescan, "completed");
    expect(nextRequest(db, [{ siteId: old, pages: true }, { siteId: busy, pages: true }], later)).toMatchObject({ site_id: third });
    expect(nextRequest(db, [], later)).toMatchObject({ site_id: old, type: "incremental" });
  });

  it("says in which order those that wait will start, and that is the order they start in", () => {
    const { db, sites } = many(6);
    const [recent, never, paused, planned, listed, long] = sites as [number, number, number, number, number, number];
    const ran = startScan(db, recent, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0 });
    finishScan(db, ran, "completed");
    // Asked for in an order that is not the one they will run in.
    full(db, recent);
    requestScan(db, planned, { type: "incremental", trigger: "schedule", by: "schedule" });
    full(db, never);
    pages(db, listed);
    requestScan(db, long, { type: "incremental", trigger: "schedule", by: "schedule" });
    const later = new Date(Date.now() + config.crawl.waitedLongHours * 3_600_000 + 60_000);
    db.prepare("update scan_requests set created_at = ? where site_id <> ?").run(later.toISOString(), long);
    // One that was resumed goes on before anything new starts.
    const held = startScan(db, paused, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0 });
    db.prepare("update scans set state = 'queued' where id = ?").run(held);
    const told = waitingInOrder(db, later);
    expect(told.map((w) => w.siteId)).toEqual([paused, long, listed, never, recent, planned]);

    finishScan(db, held, "completed");
    const done: number[] = [];
    for (let next = startNext(db, { versions: VERSIONS, at: later }); next; next = startNext(db, { versions: VERSIONS, at: later })) {
      done.push(next.request.site_id);
      finishScan(db, next.scanId, "completed");
    }
    expect(done).toEqual(told.slice(1).map((w) => w.siteId));
    expect(waitingInOrder(db, later)).toEqual([]);
  });

  it("puts last what cannot start yet: its site is being scanned or rebuilt", () => {
    const { db, sites } = many(3);
    const [busy, held, free] = sites as [number, number, number];
    full(db, busy);
    expect(start(db)).not.toBeNull();
    full(db, busy);
    full(db, held);
    holdSite(db, held, new Date(Date.now() + 600_000));
    full(db, free);
    expect(waitingInOrder(db)[0]!.siteId).toBe(free);
    expect(waitingInOrder(db)).toHaveLength(3);
  });

  it("a scan that gave its place up goes on after those who waited then, and before those who came later", () => {
    const { db, sites } = many(3);
    const [gave, before, after] = sites as [number, number, number];
    const scan = startScan(db, gave, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0 });
    full(db, before);
    full(db, after);
    db.prepare("update scan_requests set created_at = '2026-12-29T10:00:00.000Z' where site_id = ?").run(before);
    db.prepare("update scan_requests set created_at = '2026-12-29T12:00:00.000Z' where site_id = ?").run(after);
    db.prepare("update scans set state = 'queued', waits_since = '2026-12-29T11:00:00.000Z' where id = ?").run(scan);
    expect(waitingInOrder(db, new Date("2026-12-29T12:01:00.000Z")).map((w) => w.siteId)).toEqual([before, gave, after]);
  });

  it("the queue is in the file: closed without warning and opened again, all of it is there", () => {
    const dir = mkdtempSync(join(tmpdir(), "a11yblick-queue-"));
    try {
      const path = join(dir, "q.db");
      const { db, sites } = many(12, openDb(path));
      sites.forEach((site, i) => full(db, site, `p${i}`));
      start(db);
      start(db);
      const again = openDb(path); // the first connection was never closed, as after a kill
      expect(waiting(again)).toBe(10);
      expect(start(again)).toBeNull();
      expect(scansRunning(again)).toBe(2);
      again.close();
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("one worker for one database: a second waits, and has the place when the first is killed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "a11yblick-place-"));
    try {
      const path = join(dir, "q.db");
      const first = fork(new URL("./hold-place.ts", import.meta.url), [path], { stdio: "ignore" });
      expect(await new Promise((resolve) => first.once("message", resolve))).toBe(true);
      expect(takeWorkerPlace(path)).toBeNull();
      const gone = new Promise((resolve) => first.once("exit", resolve));
      first.kill("SIGKILL");
      await gone;
      const leave = takeWorkerPlace(path);
      expect(leave).not.toBeNull();
      expect(takeWorkerPlace(path)).toBeNull();
      leave!.leave();
      const next = takeWorkerPlace(path);
      expect(next).not.toBeNull();
      next!.leave();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the scanner's lock", () => {
  it("is one whatever link the database is reached by; one that cannot be used is refused, and one that is taken away is noticed", () => {
    const dir = mkdtempSync(join(tmpdir(), "a11yblick-lock-"));
    try {
      const path = join(dir, "q.db");
      openDb(path).close();
      symlinkSync(path, join(dir, "link.db"));
      const place = takeWorkerPlace(path)!;
      expect(takeWorkerPlace(join(dir, "link.db"))).toBeNull();
      expect(place.held()).toBe(true);
      rmSync(`${path}.worker-lock`, { force: true });
      expect(place.held()).toBe(false);
      place.leave();
      writeFileSync(`${path}.worker-lock`, "x".repeat(5000));
      expect(() => takeWorkerPlace(path)).toThrow(/cannot be used/);
      rmSync(`${path}.worker-lock`);
      writeFileSync(`${path}.worker-lock`, "");
      chmodSync(`${path}.worker-lock`, 0o444);
      if (process.getuid?.() !== 0) expect(() => takeWorkerPlace(path)).toThrow(/cannot be used/);
      // Nothing is made or opened through a link, and a pipe keeps nobody waiting.
      rmSync(`${path}.worker-lock`, { force: true });
      symlinkSync(join(dir, "elsewhere"), `${path}.worker-lock`);
      expect(() => takeWorkerPlace(path)).toThrow(/cannot be used/);
      expect(existsSync(join(dir, "elsewhere"))).toBe(false);
      rmSync(`${path}.worker-lock`);
      execFileSync("mkfifo", [`${path}.worker-lock`]);
      expect(() => takeWorkerPlace(path)).toThrow(/cannot be used/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("scans that are left, and scans that do not end", () => {
  const set = (): { db: Db; ids: number[]; sites: number[] } => {
    const db = openDb(":memory:");
    const sites = Array.from({ length: 3 }, (_, i) => upsertSite(db, { name: `S${i}`, baseUrl: `https://s${i}.test/` }).id);
    const ids = sites.map((site, i) => {
      const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0, requestId: requestScan(db, site, { type: "full", trigger: "user", by: "ana" }).request.id });
      cancelRequest(db, queuedRequest(db, site)!.id);
      for (const page of ["a", "b"]) frontierAdd(db, id, `https://s${i}.test/${page}`, { source: "sitemap" });
      return id;
    });
    return { db, ids, sites };
  };
  const state = (db: Db, id: number) => (db.prepare("select state from scans where id = ?").get(id) as { state: string }).state;

  it("more than two left at work wait for a place each, and none holds a page", () => {
    const { db, ids } = set();
    for (const id of ids) frontierClaim(db, id);
    takeUpScans(db);
    expect(ids.map((id) => state(db, id))).toEqual(["queued", "queued", "queued"]);
    expect(db.prepare("select count(*) as n from frontier where state = 'claimed'").get()).toEqual({ n: 0 });
    expect(restingScans(db)).toHaveLength(3);
  });

  it("one that brings the scanner down each time is ended; one that gets on is not, however often the scanner stops", () => {
    const { db, ids } = set();
    const [bad, good] = ids as [number, number];
    const most = config.crawl.scanLostAtMost;
    for (let i = 1; i <= most; i++) {
      holdScan(db, bad, true);
      if (i % 2) holdScan(db, good, true);
      if (i % 2) frontierDone(db, good, i === 1 ? "https://s1.test/a" : "https://s1.test/b");
      db.prepare("update scans set state = 'scanning' where id in (?, ?) and state = 'queued'").run(bad, good);
      const ended = takeUpScans(db).filter((s) => s.ended);
      expect(ended.map((s) => s.id)).toEqual(i === most ? [bad] : []);
      if (i === 2) expect(restingScans(db).filter((s) => s.suspect).map((s) => s.id)).toEqual([bad]);
    }
    expect(state(db, bad)).toBe("failed");
    expect(alerts(db, { unseenOnly: true }).map((a) => a.kind)).toContain("scan-failed");
  });

  const crash = (db: Db, id: number): string | null => {
    holdScan(db, id, true);
    db.prepare("update scans set state = 'scanning' where id = ?").run(id);
    return takeUpScans(db).find((s) => s.id === id)?.ended ?? null;
  };

  it("a scan that was over when the scanner went down is beside another once, not for good", () => {
    const { db, ids } = set();
    holdScan(db, ids[1]!, true);
    db.prepare("update scans set state = 'completed' where id = ?").run(ids[1]!);
    for (let i = 0; i < 3; i++) {
      frontierAdd(db, ids[0]!, `https://s0.test/ok${i}`, { source: "sitemap" });
      frontierDone(db, ids[0]!, `https://s0.test/ok${i}`);
      crash(db, ids[0]!);
    }
    expect({ ...db.prepare("select crashes, beside from scans where id = ?").get(ids[0]!) }).toEqual({ crashes: 2, beside: 1 });
  });

  it("addresses it only lists, or gives up on, are no progress", () => {
    const { db, ids } = set();
    const [lists, gives] = ids as [number, number];
    for (let i = 1; i <= config.crawl.scanLostAtMost; i++) {
      frontierAdd(db, lists, `https://s0.test/new${i}`, { source: "sitemap", skip: "disallowed by robots.txt" });
      frontierAdd(db, gives, `https://s1.test/bad${i}`, { source: "sitemap" });
      db.prepare("update frontier set state = 'done', lost = ? where scan_id = ? and url = ?").run(config.crawl.lostAtMost, gives, `https://s1.test/bad${i}`);
      for (const id of [lists, gives]) expect(crash(db, id) !== null, `${id} after ${i}`).toBe(i === config.crawl.scanLostAtMost);
    }
  });

  it("a healthy scan beside one that crashes the scanner again and again is told apart, and is not ended for it", () => {
    const { db, ids } = set();
    const [bad, good] = ids as [number, number];
    const ended: number[] = [];
    const separate = config.crawl.scanLostBeside;
    // Both read a page before each crash, so neither can be told from the other by that.
    for (let i = 0; i < separate + config.crawl.scanLostInAll; i++) {
      const alone = i >= separate;
      if (alone) expect(restingScans(db).filter((s) => s.suspect).map((s) => s.id)).toEqual([bad, good]);
      for (const id of alone ? [bad] : [bad, good]) {
        frontierAdd(db, id, `https://x.test/${id}/${i}`, { source: "sitemap" });
        frontierDone(db, id, `https://x.test/${id}/${i}`);
        holdScan(db, id, true);
      }
      ended.push(...takeUpScans(db).flatMap((s) => (s.ended ? [s.id] : [])));
      db.prepare("update scans set state = 'scanning' where state = 'queued'").run();
    }
    expect(ended).toEqual([bad]);
  });

  it("one that gets on a little between crashes is ended as well, in the end", () => {
    const { db, ids } = set();
    let crashes = 0;
    for (let ended: string | null = null; !ended && crashes < 200; crashes++) {
      frontierAdd(db, ids[0]!, `https://s0.test/ok${crashes}`, { source: "sitemap" });
      frontierDone(db, ids[0]!, `https://s0.test/ok${crashes}`);
      ended = crash(db, ids[0]!);
    }
    expect(crashes).toBe(config.crawl.scanLostInAll);
  });

  it("stopping in good order is no crash", () => {
    const { db, ids } = set();
    for (let i = 0; i < 9; i++) {
      holdScan(db, ids[0]!, true);
      holdScan(db, ids[0]!, false);
      db.prepare("update scans set state = 'scanning' where id = ?").run(ids[0]!);
      expect(takeUpScans(db).filter((s) => s.ended)).toEqual([]);
    }
  });

  it("one that is cancelled ends without a place", () => {
    const { db, ids } = set();
    cancelScan(db, ids[2]!);
    expect(endCancelled(db, [ids[2]!])).toEqual([]);
    expect(endCancelled(db)).toEqual([ids[2]]);
    expect(state(db, ids[2]!)).toBe("cancelled");
  });
});

describe("schedules", () => {
  it("finds the next time a schedule falls", () => {
    const from = new Date(2026, 11, 16, 14, 30); // Wednesday
    expect(nextOccurrence({ every: "day", hour: 2 }, from)).toEqual(new Date(2026, 11, 17, 2, 0));
    expect(nextOccurrence({ every: "day", hour: 15 }, from)).toEqual(new Date(2026, 11, 16, 15, 0));
    expect(nextOccurrence({ every: "week", weekday: 0, hour: 2 }, from)).toEqual(new Date(2026, 11, 20, 2, 0));
    expect(nextOccurrence({ every: "week", weekday: 3, hour: 14 }, from)).toEqual(new Date(2026, 11, 23, 14, 0));
    expect(nextOccurrence({ every: "month", day: 1, hour: 3 }, from)).toEqual(new Date(2027, 0, 1, 3, 0));
  });

  it("a scheduled scan that comes due mid-scan queues, by the same rules, and only once", () => {
    const { db, site } = fresh();
    const now = new Date();
    // Three days on, whatever today is: the day before the weekly scan, the full one is next.
    setSchedules(db, site, { full: { every: "week", weekday: (now.getDay() + 3) % 7, hour: 2 }, incremental: { every: "day", hour: 2 } });
    expect(enqueueDue(db, now)).toEqual([]); // a new schedule does not fire for times already past
    expect(nextScheduled(db, site)!.type).toBe("incremental");

    requestScan(db, site, { type: "urls", urls: ["https://one.test/a"], trigger: "user", by: "ana" });
    const running = start(db)!;
    const tomorrow = new Date(now.getTime() + 25 * 3_600_000);
    expect(enqueueDue(db, tomorrow)).toEqual([{ siteId: site, type: "incremental" }]);
    expect(queuedRequest(db, site)).toMatchObject({ type: "incremental", trigger: "schedule" });
    expect(activeScan(db, site)!.id).toBe(running); // not parallel
    expect(enqueueDue(db, new Date(tomorrow.getTime() + 60_000))).toEqual([]); // not again a minute later

    // Eight days on, both are due: one request, and it is the full scan.
    const later = new Date(now.getTime() + 8 * 86_400_000);
    expect(enqueueDue(db, later).map((d) => d.type)).toEqual(["full", "incremental"]);
    expect(queuedRequest(db, site)).toMatchObject({ type: "full" });
    expect((db.prepare("select count(*) as n from scan_requests where state = 'queued'").get() as { n: number }).n).toBe(1);
    expect(new Date(nextScheduled(db, site)!.at).getTime()).toBeGreaterThan(later.getTime());
  });

  it("refuses a schedule that is not one", () => {
    const { db, site } = fresh();
    expect(() => setSchedules(db, site, { full: { every: "week", hour: 2 } as never })).toThrow(/not a schedule/);
    expect(() => setSchedules(db, site, { full: { every: "day", hour: 24 } })).toThrow(/not a schedule/);
  });
});

describe("site status (design §6.4)", () => {
  it("still names the last full scan when a scan of another kind has completed since", () => {
    const { db, site } = fresh();
    const run = (type: "full" | "incremental", pages: number, at: string) => {
      const id = startScan(db, site, { type, trigger: "schedule", versions: VERSIONS, pagesFound: pages });
      db.prepare("update scans set pages_done = ? where id = ?").run(pages, id);
      finishScan(db, id, "completed");
      db.prepare("update scans set finished_at = ? where id = ?").run(at, id);
      return id;
    };
    const full = run("full", 2528, "2026-12-29T09:49:38.000Z");
    expect(siteStatus(db, site)).toMatchObject({ lastScan: { scanId: full }, lastFull: null });
    const nightly = run("incremental", 117, "2026-12-29T11:39:00.000Z");
    expect(siteStatus(db, site)).toMatchObject({ lastScan: { scanId: nightly, type: "incremental" }, lastFull: { scanId: full, type: "full", pages: 2528 } });
  });

  it("says when robots.txt kept a scan from every page it found", () => {
    const { db, site } = fresh();
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0 });
    // Counted from the scan's own list of addresses when it ends.
    db.prepare("insert into frontier (scan_id, url, state, reason, depth, source) values (?, 'https://one.test/', 'skipped', 'disallowed by robots.txt', 0, 'base')").run(id);
    finishScan(db, id, "completed");
    expect(siteStatus(db, site)).toMatchObject({ lastScan: { scanId: id, pages: 0, robotsOut: 1 } });
  });

  it("says when the site was last scanned, when it is next, and how the scan in progress is going", () => {
    const { db, site } = fresh();
    expect(siteStatus(db, site)).toMatchObject({ lastScan: null, nextScheduled: null, current: null, queued: null });
    setSchedules(db, site, { full: { every: "week", weekday: 0, hour: 2 } });

    const first = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 100 });
    const began = new Date(Date.now() - 2 * 3_600_000);
    db.prepare("update scans set started_at = ?, scanning_started_at = ?, pages_done = 100, status_counts = ? where id = ?").run(began.toISOString(), began.toISOString(), JSON.stringify({ scanned: 99, "not-html": 1 }), first);
    finishScan(db, first, "completed");

    requestScan(db, site, { type: "full", trigger: "user", by: "ana" });
    const scanId = start(db)!;
    requestScan(db, site, { type: "incremental", trigger: "user", by: "ben" });
    let status = siteStatus(db, site);
    expect(status.lastScan).toMatchObject({ scanId: first, type: "full", pages: 100, byStatus: { scanned: 99, "not-html": 1 } });
    expect(status.nextScheduled!.type).toBe("full");
    expect(status.current).toMatchObject({ scanId, state: "discovering", secondsLeft: null });
    expect(status.queued).toMatchObject({ type: "incremental", requestedBy: ["ben"] });

    // Scanning, too early for a rate of its own: the last full scan's rate (50 an hour).
    const now = new Date();
    db.prepare("update scans set state = 'scanning', pages_found = 200, pages_done = 1, scanning_started_at = ? where id = ?").run(now.toISOString(), scanId);
    status = siteStatus(db, site, now);
    expect(status.current).toMatchObject({ pagesPerHour: 50, rateFrom: "last-full-scan" });
    expect(status.current!.secondsLeft).toBe(Math.round((199 / 50) * 3600));

    // Half an hour in, 50 pages done: 100 an hour, 150 left, an hour and a half to go.
    db.prepare("update scans set pages_done = 50, scanning_started_at = ?, status_counts = ? where id = ?").run(new Date(now.getTime() - 1_800_000).toISOString(), JSON.stringify({ scanned: 48, failed: 2 }), scanId);
    status = siteStatus(db, site, now);
    expect(status.current).toMatchObject({ pagesPerHour: 100, rateFrom: "this-scan", secondsLeft: 5400, byStatus: { scanned: 48, failed: 2 } });
    expect(status.current!.estimatedFinish).toBe(new Date(now.getTime() + 5_400_000).toISOString());
  });

  it("a scan with no finished page for 15 minutes becomes stalled, once, and admins are told", () => {
    const { db, site } = fresh();
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 10 });
    expect(markStalled(db, 15, new Date(Date.now() + 14 * 60_000))).toEqual([]);
    expect(markStalled(db, 15, new Date(Date.now() + 16 * 60_000))).toEqual([scanId]);
    expect(markStalled(db, 15, new Date(Date.now() + 17 * 60_000))).toEqual([]);
    expect(siteStatus(db, site).current).toMatchObject({ state: "stalled", secondsLeft: null });
    expect(alerts(db, { unseenOnly: true })).toMatchObject([{ kind: "stalled", scan_id: scanId }]);
  });
});
