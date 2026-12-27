import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageClock } from "../src/page-clock.ts";

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the time a page has", () => {
  it("does not run while its images are read", async () => {
    const over = vi.fn();
    const clock = pageClock(1000, over);
    await vi.advanceTimersByTimeAsync(400);
    const read = clock.apart(5000, () => wait(4000));
    await vi.advanceTimersByTimeAsync(4000);
    await read;
    await vi.advanceTimersByTimeAsync(599);
    expect(over).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(over).toHaveBeenCalledOnce();
  });
  it("runs out when the reading goes on past its own limit", async () => {
    const over = vi.fn();
    void pageClock(1000, over).apart(5000, () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(5999);
    expect(over).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(over).toHaveBeenCalledOnce();
  });
  it("ends with the page, also when the reading ends later, and is no limit where none is set", async () => {
    const over = vi.fn();
    const clock = pageClock(1000, over);
    const read = clock.apart(100, () => wait(50));
    clock.stop();
    await vi.advanceTimersByTimeAsync(50);
    await read;
    expect(await pageClock(undefined, over).apart(10, async () => 7)).toBe(7);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(over).not.toHaveBeenCalled();
  });
});
