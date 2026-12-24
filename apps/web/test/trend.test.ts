import { describe, expect, it } from "vitest";
import { trendText } from "../app/utils/format.ts";

// What a screen reader says for a chart of scores: what someone who sees the
// line reads off it. (Every score and its date is in the table below it.)

const day = (n: number, score: number) => ({ at: `2026-12-${String(n).padStart(2, "0")}T18:00:00.000Z`, score });
const zone = "America/Chicago";

describe("a score chart in words", () => {
  it("says where it began, where it is, and how low and high it went between", () => {
    expect(trendText([day(1, 92.1), day(5, 88), day(9, 99.9), day(12, 97.5)], zone, "Site A: score")).toBe(
      "Site A: score over the last 4 times it was settled: from 92.1 on Dec 1, 2026 to 97.5 on Dec 12, 2026. Lowest 88.0, highest 99.9.",
    );
  });

  it("does not list a lowest and highest that say nothing new", () => {
    expect(trendText([day(1, 92.1), day(5, 99.9)], zone)).toBe("Score over the last 2 times it was settled: from 92.1 on Dec 1, 2026 to 99.9 on Dec 5, 2026.");
    expect(trendText([day(1, 100), day(5, 100), day(6, 100)], zone)).toBe("Score over the last 3 times it was settled: 100.0 every time, from Dec 1, 2026 to Dec 6, 2026.");
  });

  it("has a sentence for one score and for none", () => {
    expect(trendText([day(1, 92.1)], zone)).toBe("One score so far: 92.1, on Dec 1, 2026.");
    expect(trendText([], zone)).toBe("No score history yet.");
  });
});
