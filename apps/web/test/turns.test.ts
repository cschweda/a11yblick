import { describe, expect, it } from "vitest";
import { places, TooMany, turns } from "../server/utils/turns.ts";

const hold = (ms: number) => {
  const until = performance.now() + ms;
  while (performance.now() < until);
};

describe("work on a whole site's results", () => {
  it("is done one piece at a time, with everything else answered in between", async () => {
    const take = turns(100);
    let last = performance.now();
    let longest = 0;
    const beat = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 1);
    const order: number[] = [];
    await Promise.all(Array.from({ length: 30 }, (_, i) => take(1, () => (hold(20), order.push(i)))));
    clearInterval(beat);
    expect(order).toEqual(Array.from({ length: 30 }, (_, i) => i));
    // 600 ms of work in all; nothing else ever waited for more than a few pieces of it.
    expect(longest).toBeLessThan(200);
  });

  it("lets one account have only so many waiting, and leaves the others alone", async () => {
    const take = turns(3);
    const asked = await Promise.allSettled([1, 1, 1, 1, 1, 2].map((account) => take(account, () => account)));
    expect(asked.map((a) => (a.status === "fulfilled" ? a.value : a.reason instanceof TooMany))).toEqual([1, 1, 1, true, true, 2]);
    // Answered, they no longer count.
    expect(await take(1, () => "again")).toBe("again");
  });

  it("never refuses the next part of something already let in, and does not count it", async () => {
    const take = turns(1);
    expect(await Promise.all([take(1, () => "a"), take(null, () => "b"), take(null, () => "c")])).toEqual(["a", "b", "c"]);
  });

  it("goes on after a piece that fails", async () => {
    const take = turns(3);
    const [bad, good] = await Promise.allSettled([take(1, () => Promise.reject(new Error("no"))), take(1, () => "fine")]);
    expect(bad.status).toBe("rejected");
    expect(good).toMatchObject({ status: "fulfilled", value: "fine" });
  });
});

describe("screens being put together for one account", () => {
  it("wait for each other, a flood is refused, and every place is given back", async () => {
    const enter = places(2, 3);
    let inside = 0;
    let most = 0;
    const visit = async () => {
      const leave = await enter(1);
      most = Math.max(most, ++inside);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inside--;
      leave();
      leave();
      return "seen";
    };
    const all = await Promise.allSettled(Array.from({ length: 8 }, visit));
    expect(all.filter((a) => a.status === "fulfilled")).toHaveLength(5);
    expect(all.filter((a) => a.status === "rejected" && a.reason instanceof TooMany)).toHaveLength(3);
    expect(most).toBe(2);
    // Another account is not held up, and the first has all its places again.
    expect(await Promise.all([enter(2), enter(1), enter(1)])).toHaveLength(3);
  });

  it("are not kept for ever by one who never leaves", async () => {
    const enter = places(1, 3, 30);
    const slow = await enter("link");
    const next = await Promise.race([enter("link"), new Promise((resolve) => setTimeout(() => resolve("still waiting"), 1000))]);
    expect(next).toBeTypeOf("function");
    // Leaving after that gives back nothing twice.
    slow();
    const third = enter("link");
    expect(await Promise.race([third, new Promise((resolve) => setTimeout(() => resolve("waiting"), 5))])).toBe("waiting");
    (next as () => void)();
    expect(await third).toBeTypeOf("function");
  });
});
