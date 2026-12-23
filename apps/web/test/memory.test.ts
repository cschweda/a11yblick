import { describe, expect, it } from "vitest";
import { MemoryWatch, levelOf, parseMeminfo } from "../server/utils/memory.ts";

const GB = 1024 ** 3;
const at = (percent: number) => ({ totalBytes: 4 * GB, availableBytes: (4 * GB * percent) / 100, swapTotalBytes: GB, swapFreeBytes: 0 });

describe("the server's memory", () => {
  it("is read from what Linux says", () => {
    const text = "MemTotal:        4004500 kB\nMemFree:          334976 kB\nMemAvailable:    2301516 kB\nSwapCached:        19244 kB\nSwapTotal:       1048572 kB\nSwapFree:         132180 kB\n";
    expect(parseMeminfo(text)).toEqual({ totalBytes: 4004500 * 1024, availableBytes: 2301516 * 1024, swapTotalBytes: 1048572 * 1024, swapFreeBytes: 132180 * 1024 });
    expect(parseMeminfo("nothing here")).toBeNull();
  });

  it("is low by what is available, however full swap is", () => {
    expect([50, 14, 6].map((p) => levelOf(at(p)))).toEqual(["ok", "low", "very-low"]);
  });

  it("raises one alert for a squeeze that lasts, none for a brief dip", () => {
    const watch = new MemoryWatch();
    const run = (...percents: number[]) => percents.map((p) => watch.look(at(p)));
    expect(run(50, 10, 10, 50)).toEqual([null, null, null, null]);
    expect(run(10, 10, 10, 10, 10)).toEqual([null, null, "low", null, null]);
    expect(run(5, 5)).toEqual(["very-low", null]); // worse: said again
    expect(run(10, 16, 10, 10, 10)).toEqual([null, null, null, null, null]); // hovering at the line: not again
    expect(run(60, 10, 10, 10)).toEqual([null, null, null, "low"]); // recovered, then low: said again
  });

  it("remembers the lowest of the last day", () => {
    const watch = new MemoryWatch();
    const now = Date.now();
    watch.look(at(5), now - 90_000_000);
    watch.look(at(30), now - 3_600_000);
    watch.look(at(60), now);
    expect(watch.lowest()).toEqual({ at: new Date(now - 3_600_000).toISOString(), availableBytes: at(30).availableBytes });
  });
});
