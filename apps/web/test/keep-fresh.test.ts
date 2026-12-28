import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFresh } from "../app/utils/keep-fresh.ts";

describe("a screen that keeps itself up to date", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("reads again at the interval, only while there is something to wait for, and stops when told", async () => {
    let wanted = true;
    let reads = 0;
    const stop = keepFresh(() => 5000, () => wanted, async () => void reads++);
    await vi.advanceTimersByTimeAsync(15_100);
    expect(reads).toBe(3);
    wanted = false;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reads).toBe(3);
    wanted = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(reads).toBe(4);
    stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reads).toBe(4);
  });

  it("never has two reads under way, and goes on after one that failed", async () => {
    let under = 0;
    let most = 0;
    let reads = 0;
    const stop = keepFresh(() => 5000, () => true, async () => {
      most = Math.max(most, ++under);
      await new Promise((resolve) => setTimeout(resolve, 12_000));
      under--;
      if (++reads === 1) throw new Error("no answer");
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(most).toBe(1);
    expect(reads).toBe(3);
    stop();
  });
});
