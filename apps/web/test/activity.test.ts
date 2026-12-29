import { describe, expect, it } from "vitest";
import type { SiteStatus, WaitingScan } from "@a11yblick/db";
import { activityOf } from "../app/utils/activity.ts";
import { fmtClock } from "../app/utils/format.ts";

type Scan = NonNullable<SiteStatus["current"]>;
const scan = (over: Partial<Scan>): Scan => ({ scanId: 1, type: "full", state: "scanning", startedAt: "2026-12-28T18:00:00Z", pagesFound: 200, pagesDone: 50, secondsLeft: 600, ...over }) as Scan;
const idle = { current: null, beside: null, queued: null, queuedPages: null, rebuild: null };
const site = (id: number, name: string, status: Partial<SiteStatus>) => ({ id, name, status: { siteId: id, ...idle, ...status } as SiteStatus });
const rebuild = (over: object) => ({ waiting: false, askedAt: "2026-12-28T18:00:00Z", startedAt: "2026-12-28T18:00:00Z", seen: true, scan: "full" as const, ...over });
const queued = { requestId: 9, type: "full" } as SiteStatus["queued"];

describe("what runs now, at the top of the Sites screen", () => {
  it("is nothing when nothing runs or waits", () => {
    expect(activityOf([site(1, "A", {})])).toEqual({ scans: [], rebuilds: [], paused: [], scansWaiting: [], rebuildsWaiting: [] });
  });

  it("names the sites that are scanned, the earliest first, with how far each is", () => {
    const now = activityOf([site(1, "Later", { current: scan({ startedAt: "2026-12-28T19:00:00Z" }) }), site(2, "Earlier", { current: scan({ scanId: 2 }) })]);
    expect(now.scans.map((s) => [s.siteId, s.name, s.percent])).toEqual([[2, "Earlier", 25], [1, "Later", 25]]);
  });

  it("knows no share while the pages are still being looked for", () => {
    expect(activityOf([site(1, "A", { current: scan({ state: "discovering", pagesDone: 0 }) })]).scans[0]!.percent).toBeNull();
  });

  it("counts a stalled scan, which keeps its place, but neither a paused one nor one that waits to go on", () => {
    const now = activityOf([site(1, "Stalled", { current: scan({ state: "stalled" }) }), site(2, "Paused", { current: scan({ state: "paused" }) }), site(3, "Resumed", { current: scan({ state: "queued" }) })]);
    expect(now.scans.map((s) => s.name)).toEqual(["Stalled"]);
    expect(now.paused.map((s) => s.name)).toEqual(["Paused"]);
    expect(now.scansWaiting.map((s) => s.name)).toEqual(["Resumed"]);
  });

  it("counts both scans of one site, and both that wait for one", () => {
    const now = activityOf([site(1, "A", { current: scan({}), beside: scan({ scanId: 2, type: "urls", startedAt: "2026-12-28T18:30:00Z" }) }), site(2, "B", { queued, queuedPages: { requestId: 10, requestedBy: [], pages: 3 } })]);
    expect(now.scans.map((s) => s.type)).toEqual(["full", "urls"]);
    expect(now.scansWaiting.map((s) => [s.name, s.type])).toEqual([["B", "full"], ["B", "urls"]]);
  });

  it("names the scans that wait in the order they will run", () => {
    const sites = [site(1, "A", { queued }), site(2, "B", { queued, queuedPages: { requestId: 10, requestedBy: [], pages: 3 } }), site(3, "C", { queued })];
    const order = [{ siteId: 2, type: "urls" }, { siteId: 3, type: "full" }, { siteId: 9, type: "full" }, { siteId: 1, type: "full" }, { siteId: 2, type: "full" }] as WaitingScan[];
    expect(activityOf(sites, order).scansWaiting.map((s) => [s.name, s.type])).toEqual([["B", "urls"], ["C", "full"], ["A", "full"], ["B", "full"]]);
    // One that began to wait a moment after the order was read is not lost.
    expect(activityOf(sites, order.slice(0, 2)).scansWaiting.map((s) => s.name)).toEqual(["B", "C", "A", "B"]);
  });

  it("tells a rebuild that runs from one that waits", () => {
    const now = activityOf([site(1, "Runs", { rebuild: rebuild({}) }), site(2, "Waits", { rebuild: rebuild({ waiting: true }) })]);
    expect([now.rebuilds.map((r) => r.name), now.rebuildsWaiting.map((r) => r.name)]).toEqual([["Runs"], ["Waits"]]);
  });

  it("gives a time so far in minutes and seconds", () => {
    expect([0, 65, 3700].map(fmtClock)).toEqual(["0:00", "1:05", "61:40"]);
  });
});
