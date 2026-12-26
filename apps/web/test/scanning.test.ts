import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, shallowRef } from "vue";
import * as lib from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import type { Ref } from "vue";

// A screen open while a scan waits or runs asks only how the scan stands, and
// reads its own data again when one has ended.

interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
  rescan: { scanId: number | null; running: string[]; waiting: string[] } | null;
  lastEnded: number | null;
}
// Loaded by address: these two files are written for Nuxt, whose own names the type check of the tests does not know.
const load = async (path: string): Promise<unknown> => import(/* @vite-ignore */ new URL(path, import.meta.url).href);
const { scanEnded, useScanning } = (await load("../app/composables/scan.ts")) as {
  scanEnded: (before: Scanning | null, now: Scanning | null) => boolean;
  useScanning: <T>(data: Ref<T>, reread: () => Promise<boolean>, ended: () => void) => { scanning: Ref<Scanning | null>; asked: () => Promise<void> };
};
const { scanningOf } = (await load("../server/utils/scanning.ts")) as { scanningOf: (db: Db, from: typeof lib, siteId: number) => Scanning | null };

const PAGE = "https://a.example.org/one";
const VERSIONS = { scanCore: "1", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" };

describe("how a site's scan stands", () => {
  let db: Db;
  let site = 0;
  const now = () => scanningOf(db, lib, site);
  const start = (type: "full" | "urls") => lib.startScan(db, site, { type, trigger: "user", versions: VERSIONS, pagesFound: 1, ...(type === "urls" ? { urls: [PAGE] } : {}) });
  beforeEach(() => {
    db = lib.openDb(":memory:");
    site = lib.createSite(db, { name: "Site A", baseUrl: "https://a.example.org/" }).id;
  });
  afterEach(() => db.close());

  it("is nothing without a scan, and nothing again once the only one has ended", () => {
    expect(now()).toBeNull();
    const scan = start("full");
    expect(now()).toEqual({ state: "running", scanId: scan, rescan: null, lastEnded: null });
    lib.finishScan(db, scan);
    expect(now()).toBeNull();
  });

  it("says that a scan ended although the next one is already running, however it ended", () => {
    for (const how of ["completed", "failed", "cancelled"] as const) {
      const first = start("full");
      const before = now();
      lib.finishScan(db, first, how);
      const second = start("full");
      expect(now()).toMatchObject({ state: "running", scanId: second, lastEnded: first });
      expect(scanEnded(before, now()), how).toBe(true);
      lib.finishScan(db, second);
    }
  });

  it("says that a rescan came and went beside a long scan, and then that the long one ended", () => {
    const long = start("full");
    const before = now();
    const rescan = start("urls");
    expect(now()!.rescan).toEqual({ scanId: rescan, running: [PAGE], waiting: [] });
    expect(scanEnded(before, now())).toBe(false);
    lib.finishScan(db, rescan);
    const between = now();
    expect(between).toEqual({ ...before, lastEnded: rescan });
    expect(scanEnded(before, between)).toBe(true);
    // The long scan has the lower number, and still counts as the one that ended last.
    db.prepare("update scans set finished_at = '2000-01-01T00:00:00.000Z' where id = ?").run(rescan);
    lib.finishScan(db, long);
    lib.requestScan(db, site, { type: "full", trigger: "user", by: "a@example.org" });
    expect(now()).toMatchObject({ state: "waiting", scanId: null, lastEnded: long });
    expect(scanEnded(between, now())).toBe(true);
  });

  it("does not take a scan of another site, or a request withdrawn, for an end", () => {
    start("full");
    lib.requestScan(db, site, { type: "urls", urls: [PAGE], trigger: "user", by: "a@example.org" });
    const before = now();
    expect(before!.rescan).toEqual({ scanId: null, running: [], waiting: [PAGE] });
    const other = lib.createSite(db, { name: "Site B", baseUrl: "https://b.example.org/" }).id;
    lib.finishScan(db, lib.startScan(db, other, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1 }));
    lib.cancelRequest(db, lib.queuedRescan(db, site)!.id);
    expect(now()!.rescan).toBeNull();
    expect(scanEnded(before, now())).toBe(false);
  });
});

describe("a screen that shows it", () => {
  interface Data { site: { id: number }; scanning: Scanning | null; rows: string }
  const running = (over: Partial<Scanning> = {}): Scanning => ({ state: "running", scanId: 5, rescan: null, lastEnded: 4, ...over });
  let server: Data;
  let asks: string[];
  let reads: number;
  let ends: number;
  let refuse: boolean;
  let hidden: boolean;
  let leave: () => void;
  let answer: (() => Promise<unknown>) | null;

  const open = () => {
    const data = shallowRef<Data>({ ...server });
    const reread = async () => {
      reads++;
      if (refuse) throw new Error("no connection");
      const before = data.value;
      const now = { ...server };
      await Promise.resolve();
      if (data.value !== before) return false;
      data.value = now;
      return true;
    };
    return { data, ...useScanning(data, reread, () => ends++) };
  };
  const later = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    asks = [];
    reads = ends = 0;
    refuse = hidden = false;
    answer = null;
    server = { site: { id: 1 }, scanning: running(), rows: "old" };
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("shallowRef", shallowRef);
    vi.stubGlobal("onMounted", (run: () => void) => run());
    vi.stubGlobal("onBeforeUnmount", (run: () => void) => (leave = run));
    vi.stubGlobal("document", { get visibilityState() { return hidden ? "hidden" : "visible"; } });
    vi.stubGlobal("api", async (path: string) => {
      asks.push(path);
      if (refuse) throw new Error("no connection");
      return answer ? answer() : { scanning: server.scanning };
    });
  });
  afterEach(() => {
    leave();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks only how the scan stands until it ends, then reads its data once and is quiet", async () => {
    server.scanning = { ...running(), state: "waiting", scanId: null };
    const page = open();
    server.scanning = running();
    await later();
    expect(page.scanning.value?.state).toBe("running");
    await later(600_000);
    expect(new Set(asks)).toEqual(new Set(["/api/sites/1/scanning"]));
    expect([asks.length, reads, ends]).toEqual([121, 0, 0]);
    server = { ...server, scanning: null, rows: "new" };
    await later();
    expect([page.data.value.rows, page.scanning.value, reads, ends]).toEqual(["new", null, 1, 1]);
    await later(60_000);
    expect([asks.length, reads]).toEqual([122, 1]);
  });

  it("passes on a new state only, so that a long list is not drawn again at every look", async () => {
    const rescan = { scanId: 6, running: ["u"], waiting: [] };
    server.scanning = running({ rescan });
    const page = open();
    const shown = page.scanning.value;
    server.scanning = structuredClone(server.scanning);
    await later(20_000);
    expect(page.scanning.value).toBe(shown);
    server.scanning = running({ rescan: { ...rescan, waiting: ["v"] } });
    await later();
    expect(page.scanning.value?.rescan?.waiting).toEqual(["v"]);
  });

  it("asks nothing when no scan waits or runs", async () => {
    server.scanning = null;
    open();
    await later(60_000);
    expect(asks).toEqual([]);
  });

  it("reads again when a rescan beside a long scan ends, and goes on asking", async () => {
    const page = open();
    server.scanning = running({ rescan: { scanId: 6, running: ["u"], waiting: [] } });
    await later();
    expect(page.scanning.value?.rescan?.running).toEqual(["u"]);
    expect(reads).toBe(0);
    server = { ...server, scanning: running({ lastEnded: 6 }), rows: "new" };
    await later();
    expect([page.data.value.rows, reads, ends, page.scanning.value?.scanId]).toEqual(["new", 1, 1, 5]);
    await later();
    expect([asks.length, reads]).toEqual([3, 1]);
  });

  it("reads again when the next scan started before it looked", async () => {
    const page = open();
    server = { ...server, scanning: running({ scanId: 6, lastEnded: 5 }), rows: "new" };
    await later();
    expect([page.data.value.rows, page.scanning.value?.scanId, reads]).toEqual(["new", 6, 1]);
  });

  it("asks nothing while hidden, and finds out when it is seen again", async () => {
    const page = open();
    hidden = true;
    await later(60_000);
    server = { ...server, scanning: null, rows: "new" };
    await later(60_000);
    expect(asks).toEqual([]);
    hidden = false;
    await later();
    expect(page.data.value.rows).toBe("new");
  });

  it("keeps what is there while the server does not answer, also when the end is known and the data fails", async () => {
    const page = open();
    refuse = true;
    await later(20_000);
    expect([page.data.value.rows, page.scanning.value?.state]).toEqual(["old", "running"]);
    refuse = false;
    server = { ...server, scanning: null, rows: "new" };
    // The look is answered; the reading after it is not.
    answer = async () => ((refuse = true), { scanning: null });
    await later();
    expect([page.data.value.rows, page.scanning.value?.state, reads, ends]).toEqual(["old", "running", 1, 0]);
    refuse = false;
    answer = null;
    await later();
    expect([page.data.value.rows, page.scanning.value, ends]).toEqual(["new", null, 1]);
  });

  it("looks at once when a scan is asked for, without reading its data", async () => {
    server.scanning = null;
    const page = open();
    server.scanning = { state: "waiting", scanId: null, rescan: { scanId: null, running: [], waiting: ["u"] }, lastEnded: 4 };
    await page.asked();
    expect([page.scanning.value?.rescan?.waiting, reads]).toEqual([["u"], 0]);
    server = { ...server, scanning: null, rows: "new" };
    await later();
    expect([page.data.value.rows, ends]).toEqual(["new", 1]);
  });

  it("finds out about a scan asked for whose first look failed, even when it is over by then", async () => {
    server.scanning = null;
    const page = open();
    refuse = true;
    await page.asked();
    refuse = false;
    server = { ...server, rows: "new" };
    await later();
    expect([page.data.value.rows, reads, ends]).toEqual(["new", 1, 1]);
    await later(60_000);
    expect(reads).toBe(1);
  });

  it("drops an answer that comes after a newer one, or after newer data", async () => {
    const page = open();
    const held: ((value: unknown) => void)[] = [];
    answer = () => new Promise((resolve) => held.push(resolve));
    await later(10_000);
    const rescan = { scanId: 6, running: ["u"], waiting: [] };
    held[1]!({ scanning: running({ rescan }) });
    await later(0);
    held[0]!({ scanning: running() });
    await later(0);
    expect(page.scanning.value?.rescan).toEqual(rescan);
    await later();
    page.data.value = { ...server, scanning: running({ scanId: 7, lastEnded: 6 }), rows: "filtered" };
    held[2]!({ scanning: running() });
    await later(0);
    expect([page.data.value.rows, page.scanning.value?.scanId, reads]).toEqual(["filtered", 7, 0]);
  });
});
