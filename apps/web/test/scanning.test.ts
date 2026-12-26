import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import * as lib from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import type { Ref } from "vue";
import { openScreen } from "../../../a11yblick.config.ts";

// A screen open while a scan waits or runs asks only how the scan stands. It
// reads its own data again when one has ended, and now and then while pages
// are being stored.

interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
  rescan: { scanId: number | null; running: string[]; waiting: string[] } | null;
}
interface Progress { ended: number; completed: number; pagesRead?: number }
interface Standing { scanning: Scanning | null; progress: Progress }
// Loaded by address: these two files are written for Nuxt, whose own names the type check of the tests does not know.
const load = async (path: string): Promise<unknown> => import(/* @vite-ignore */ new URL(path, import.meta.url).href);
const { useAsked, useScanning } = (await load("../app/composables/scan.ts")) as {
  useAsked: (there: () => boolean, scans: () => number) => { state: Ref<string | null>; ask: () => void };
  useScanning: <T>(data: Ref<T>, reread: () => Promise<boolean>, done: () => void) => { scanning: Ref<Scanning | null>; scans: Ref<number>; asked: () => Promise<void> };
};
const { usePageData } = (await load("../app/composables/api.ts")) as { usePageData: <T>(url: string, query?: () => Record<string, unknown>) => Promise<{ data: Ref<T>; reread: () => Promise<boolean> }> };
const { standingOf } = (await load("../server/utils/scanning.ts")) as { standingOf: (db: Db, from: typeof lib, siteId: number) => Standing };

const PAGE = "https://a.example.org/one";
const VERSIONS = { scanCore: "1", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" };

describe("how a site's scan stands", () => {
  let db: Db;
  let site = 0;
  const now = () => standingOf(db, lib, site);
  const start = (type: "full" | "urls") => lib.startScan(db, site, { type, trigger: "user", versions: VERSIONS, pagesFound: 1, ...(type === "urls" ? { urls: [PAGE] } : {}) });
  beforeEach(() => {
    db = lib.openDb(":memory:");
    site = lib.createSite(db, { name: "Site A", baseUrl: "https://a.example.org/" }).id;
  });
  afterEach(() => {
    vi.useRealTimers();
    db.close();
  });

  it("is nothing without a scan, and nothing again once the only one has ended", () => {
    expect(now()).toEqual({ scanning: null, progress: { ended: 0, completed: 0, pagesRead: 0 } });
    const scan = start("full");
    expect(now()).toEqual({ scanning: { state: "running", scanId: scan, rescan: null }, progress: { ended: 0, completed: 0, pagesRead: 0 } });
    lib.finishScan(db, scan);
    expect(now()).toEqual({ scanning: null, progress: { ended: 1, completed: 1, pagesRead: 0 } });
  });

  it("counts a scan that ended although the next one is already running, however it ended", () => {
    const ends = [
      (id: number) => lib.finishScan(db, id),
      (id: number) => lib.finishScan(db, id, "failed"),
      (id: number) => lib.finishScan(db, id, "cancelled"),
      // One that no worker holds is closed where it is cancelled.
      (id: number) => (lib.setScanState(db, id, "paused"), lib.cancelScan(db, id)),
    ];
    for (const [i, end] of ends.entries()) {
      const first = start("full");
      expect(now().progress).toMatchObject({ ended: 2 * i });
      end(first);
      const second = start("full");
      expect(now()).toMatchObject({ scanning: { state: "running", scanId: second }, progress: { ended: 2 * i + 1 } });
      lib.finishScan(db, second);
    }
    // Only a completed one is a new result: the first, and the four that followed.
    expect(now().progress.completed).toBe(5);
  });

  it("counts each end when the clock is set back between them", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
    const long = start("full");
    const rescan = start("urls");
    lib.finishScan(db, rescan);
    expect(now().progress.ended).toBe(1);
    vi.setSystemTime(new Date("2026-12-26T09:00:00Z"));
    lib.finishScan(db, long);
    start("full");
    expect(now().progress.ended).toBe(2);
  });

  it("neither misses nor invents an end when old scans are pruned", () => {
    for (let i = 0; i < 4; i++) lib.finishScan(db, start("full"));
    const running = start("full");
    const before = now();
    expect(lib.pruneSite(db, site, 1).scans).toBe(3);
    expect(now()).toEqual(before);
    lib.finishScan(db, running);
    lib.pruneSite(db, site, 1);
    start("full");
    expect(now().progress.ended).toBe(before.progress.ended + 1);
  });

  it("counts a rescan that came and went beside a long scan, and then the long one", () => {
    const long = start("full");
    const rescan = start("urls");
    expect(now()).toMatchObject({ scanning: { scanId: long, rescan: { scanId: rescan, running: [PAGE], waiting: [] } }, progress: { ended: 0 } });
    lib.finishScan(db, rescan);
    expect(now()).toMatchObject({ scanning: { scanId: long, rescan: null }, progress: { ended: 1 } });
    lib.finishScan(db, long);
    lib.requestScan(db, site, { type: "full", trigger: "user", by: "a@example.org" });
    expect(now()).toMatchObject({ scanning: { state: "waiting", scanId: null }, progress: { ended: 2 } });
  });

  it("does not take a scan of another site, or a request withdrawn, for an end", () => {
    lib.requestScan(db, site, { type: "urls", urls: [PAGE], trigger: "user", by: "a@example.org" });
    const before = now();
    expect(before.scanning!.rescan).toEqual({ scanId: null, running: [], waiting: [PAGE] });
    const other = lib.createSite(db, { name: "Site B", baseUrl: "https://b.example.org/" }).id;
    lib.finishScan(db, lib.startScan(db, other, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1 }));
    lib.cancelRequest(db, lib.queuedRescan(db, site)!.id);
    expect(now()).toEqual({ scanning: null, progress: before.progress });
  });

  it("counts the pages stored, of a long scan and of a rescan beside it", () => {
    const store = (id: number) => db.prepare("update scans set pages_done = pages_done + 1 where id = ?").run(id);
    const long = start("full");
    store(long);
    expect(now().progress.pagesRead).toBe(1);
    store(start("urls"));
    expect(now().progress.pagesRead).toBe(2);
    lib.finishScan(db, long);
    expect(now().progress.pagesRead).toBe(2);
  });
});

describe("a screen that shows it", () => {
  interface Data extends Standing { site: { id: number }; rows: string }
  const running = (over: Partial<Scanning> = {}): Scanning => ({ state: "running", scanId: 5, rescan: null, ...over });
  let server: Data;
  let asks: string[];
  let reads: number;
  let done: number;
  let slow: number;
  let refuse: boolean;
  let hidden: boolean;
  let leave: () => void;
  let answer: (() => Promise<unknown>) | null;

  /** A scan ends on the server: the site's own unless another still waits or runs. */
  const end = (over: Partial<Data> = {}, completed = true) => {
    const { ended, completed: before, pagesRead } = server.progress;
    server = { ...server, scanning: null, rows: "new", progress: { ended: ended + 1, completed: before + (completed ? 1 : 0), pagesRead }, ...over };
  };
  const store = () => (server = { ...server, rows: `${server.rows}+`, progress: { ...server.progress, pagesRead: server.progress.pagesRead! + 1 } });
  const open = () => {
    const data = shallowRef<Data>({ ...server });
    const reread = async () => {
      reads++;
      if (refuse) throw new Error("no connection");
      const before = data.value;
      const now = { ...server };
      await (slow ? new Promise((resolve) => setTimeout(resolve, slow)) : Promise.resolve());
      if (data.value !== before) return false;
      data.value = now;
      return true;
    };
    return { data, ...useScanning(data, reread, () => done++) };
  };
  const later = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    asks = [];
    reads = done = slow = 0;
    refuse = hidden = false;
    answer = null;
    server = { site: { id: 1 }, scanning: running(), progress: { ended: 4, completed: 4, pagesRead: 100 }, rows: "old" };
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("shallowRef", shallowRef);
    vi.stubGlobal("onMounted", (run: () => void) => run());
    vi.stubGlobal("onBeforeUnmount", (run: () => void) => (leave = run));
    vi.stubGlobal("document", { get visibilityState() { return hidden ? "hidden" : "visible"; } });
    vi.stubGlobal("api", async (path: string) => {
      asks.push(path);
      if (refuse) throw new Error("no connection");
      return answer ? answer() : { scanning: server.scanning, progress: server.progress };
    });
  });
  afterEach(() => {
    leave();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks only how the scan stands until it done, then reads its data once and is quiet", async () => {
    server.scanning = { ...running(), state: "waiting", scanId: null };
    const page = open();
    server.scanning = running();
    await later();
    expect(page.scanning.value?.state).toBe("running");
    await later(600_000);
    expect(new Set(asks)).toEqual(new Set(["/api/sites/1/scanning"]));
    expect([asks.length, reads, done]).toEqual([121, 0, 0]);
    end();
    await later();
    expect([page.data.value.rows, page.scanning.value, reads, done]).toEqual(["new", null, 1, 1]);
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

  it("reads again when a rescan beside a long scan done, and goes on asking", async () => {
    const page = open();
    server.scanning = running({ rescan: { scanId: 6, running: ["u"], waiting: [] } });
    await later();
    expect(page.scanning.value?.rescan?.running).toEqual(["u"]);
    expect(reads).toBe(0);
    end({ scanning: running() });
    await later();
    expect([page.data.value.rows, reads, done, page.scanning.value?.scanId]).toEqual(["new", 1, 1, 5]);
    await later();
    expect([asks.length, reads]).toEqual([3, 1]);
  });

  it("reads again when the next scan started before it looked", async () => {
    const page = open();
    end({ scanning: running({ scanId: 6 }) });
    await later();
    expect([page.data.value.rows, page.scanning.value?.scanId, reads]).toEqual(["new", 6, 1]);
  });

  it("asks nothing while hidden, and finds out when it is seen again", async () => {
    const page = open();
    hidden = true;
    await later(60_000);
    end();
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
    end();
    // The look is answered; the reading after it is not.
    answer = async () => ((refuse = true), { scanning: null, progress: server.progress });
    await later();
    expect([page.data.value.rows, page.scanning.value?.state, reads, done]).toEqual(["old", "running", 1, 0]);
    refuse = false;
    answer = null;
    await later();
    expect([page.data.value.rows, page.scanning.value, done]).toEqual(["new", null, 1]);
  });

  it("looks at once when a scan is asked for, without reading its data", async () => {
    server.scanning = null;
    const page = open();
    server.scanning = { state: "waiting", scanId: null, rescan: { scanId: null, running: [], waiting: ["u"] } };
    await page.asked();
    expect([page.scanning.value?.rescan?.waiting, reads]).toEqual([["u"], 0]);
    end();
    await later();
    expect([page.data.value.rows, done]).toEqual(["new", 1]);
  });

  it("finds out about a scan asked for whose first look failed, even when it is over by then", async () => {
    server.scanning = null;
    const page = open();
    refuse = true;
    await page.asked();
    refuse = false;
    end();
    await later();
    expect([page.data.value.rows, reads, done]).toEqual(["new", 1, 1]);
    await later(60_000);
    expect(reads).toBe(1);
  });

  it("drops an answer that comes after a newer one, or after newer data", async () => {
    const page = open();
    const held: ((value: unknown) => void)[] = [];
    answer = () => new Promise((resolve) => held.push(resolve));
    await later(10_000);
    const rescan = { scanId: 6, running: ["u"], waiting: [] };
    held[1]!({ scanning: running({ rescan }), progress: server.progress });
    await later(0);
    held[0]!({ scanning: running(), progress: server.progress });
    await later(0);
    expect(page.scanning.value?.rescan).toEqual(rescan);
    await later();
    page.data.value = { ...server, scanning: running({ scanId: 7 }), rows: "filtered" };
    held[2]!({ scanning: running(), progress: { ...server.progress, ended: 3 } });
    await later(0);
    expect([page.data.value.rows, page.scanning.value?.scanId, reads]).toEqual(["filtered", 7, 0]);
  });

  it("shows pages as they are stored, at most once in the set time, and says nothing about an end", async () => {
    const page = open();
    for (let i = 0; i < 119; i++) {
      store();
      await later();
    }
    const most = Math.floor((119 * 5) / openScreen.rereadSeconds);
    expect(reads).toBeGreaterThanOrEqual(most - 1);
    expect(reads).toBeLessThanOrEqual(most);
    // What is on the page is never further behind than the set time, and the look that ends it.
    const behind = server.rows.length - page.data.value.rows.length;
    expect(behind).toBeLessThanOrEqual(openScreen.rereadSeconds / openScreen.lookSeconds + 1);
    expect([done, asks.length]).toEqual([0, 119]);
    end();
    await later();
    expect([page.data.value.rows, done]).toEqual(["new", 1]);
  });

  it("reads nothing while no page is stored", async () => {
    open();
    await later(600_000);
    expect(reads).toBe(0);
  });

  it("leaves a slow reading alone for many times as long as it took, and never has two under way", async () => {
    slow = 12_000;
    open();
    for (let i = 0; i < 239; i++) {
      store();
      await later();
    }
    // One in 20 at most: 12 seconds of reading, 240 of rest.
    const every = 12 * openScreen.rereadRest;
    expect(reads).toBeLessThanOrEqual(1 + Math.ceil((239 * 5) / every));
    expect(reads).toBeGreaterThanOrEqual(2);
  });

  it("reads at once when a scan ends, however lately it read", async () => {
    const page = open();
    store();
    await later(openScreen.rereadSeconds * 1000 + 5000);
    expect(reads).toBe(1);
    end();
    await later();
    expect([page.data.value.rows, reads, done]).toEqual(["new", 2, 1]);
  });

  it("does not follow the pages stored on a screen whose data does not count them", async () => {
    delete server.progress.pagesRead;
    open();
    const { ended, completed } = server.progress;
    server = { ...server, progress: { ended, completed, pagesRead: 7 } };
    await later(600_000);
    expect(reads).toBe(0);
  });

  it("does not say that a page was scanned again when the request was withdrawn, or the scan did not complete", async () => {
    server.scanning = null;
    const page = open();
    server = { ...server, scanning: { state: "waiting", scanId: null, rescan: { scanId: null, running: [], waiting: ["u"] } } };
    await page.asked();
    server = { ...server, scanning: null };
    await later();
    expect([page.scanning.value, reads, done]).toEqual([null, 0, 0]);
    for (const [i, completed] of [false, true].entries()) {
      server = { ...server, scanning: running() };
      await page.asked();
      end({}, completed);
      await later();
      expect([page.data.value.rows, reads, done, page.scans.value], String(completed)).toEqual(["new", i + 1, i, 4 + i]);
    }
  });

  it("asks again after refused connections and bad answers, for as long as they last", async () => {
    const page = open();
    refuse = true;
    await later(300_000);
    expect(asks.length).toBe(60);
    refuse = false;
    end();
    await later();
    expect([page.data.value.rows, done]).toEqual(["new", 1]);
  });
});

describe("one page asked for", () => {
  let there: Ref<boolean>;
  let scans: Ref<number>;
  const set = async (now: boolean, completed: number) => {
    there.value = now;
    scans.value = completed;
    await nextTick();
  };
  beforeEach(() => {
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    there = ref(false);
    scans = ref(4);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is scanned once it is no longer waiting or read, and a scan has completed", async () => {
    const { state, ask } = useAsked(() => there.value, () => scans.value);
    ask();
    await set(true, 4);
    // A long scan beside it completed: the page is still waiting.
    await set(true, 5);
    expect(state.value).toBe("asked");
    await set(false, 6);
    expect(state.value).toBe("scanned");
  });

  it("is scanned although it was never seen waiting", async () => {
    const { state, ask } = useAsked(() => there.value, () => scans.value);
    ask();
    await set(false, 5);
    expect(state.value).toBe("scanned");
  });

  it("is not scanned when the request was withdrawn, or the scan did not complete", async () => {
    const { state, ask } = useAsked(() => there.value, () => scans.value);
    ask();
    await set(true, 4);
    await set(false, 4);
    expect(state.value).toBeNull();
    // And a scan that completes later has nothing to do with it.
    await set(false, 5);
    expect(state.value).toBeNull();
  });
});

describe("reading a page's data again", () => {
  const open = async () => {
    const data = shallowRef<unknown>("old");
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useState", () => ref(null));
    vi.stubGlobal("useFetch", async () => ({ data, error: ref(null), refresh: async () => {}, pending: ref(false) }));
    const page = await usePageData("/api/pages/1", () => ({ page: 2 }));
    return { data, reread: page.reread };
  };
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the page when the connection fails or the server answers badly", async () => {
    const { data, reread } = await open();
    for (const error of [new Error("fetch failed"), Object.assign(new Error("Bad Gateway"), { statusCode: 502 })]) {
      vi.stubGlobal("$fetch", async () => Promise.reject(error));
      await expect(reread()).rejects.toThrow();
      expect(data.value).toBe("old");
    }
  });

  it("asks with the page's own filter, and gives way to data that came first", async () => {
    const { data, reread } = await open();
    const asked = vi.fn(async (..._: unknown[]) => "new");
    vi.stubGlobal("$fetch", asked);
    expect(await reread()).toBe(true);
    expect(data.value).toBe("new");
    expect(asked.mock.calls[0]).toMatchObject(["/api/pages/1", { query: { page: 2 } }]);
    vi.stubGlobal("$fetch", async () => ((data.value = "filtered"), "late"));
    expect(await reread()).toBe(false);
    expect(data.value).toBe("filtered");
  });
});
