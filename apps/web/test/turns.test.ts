import { createServer } from "node:http";
import { connect } from "node:net";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { places, TooMany, turns, endAfter } from "../server/utils/turns.ts";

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
});

describe("an answer nobody finishes reading", () => {
  it("is ended when its time is up, and one that is read in time is left alone", async () => {
    let closed = 0;
    const server = createServer((_request, response) => {
      endAfter(response, 200);
      response.once("close", () => closed++);
      response.end("x".repeat(20_000_000));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const slow = connect(port, "127.0.0.1", () => slow.write("GET / HTTP/1.1\r\nHost: x\r\n\r\n"));
    slow.on("error", () => {}).pause();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(closed).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(closed).toBe(1);
    slow.destroy();
    expect((await (await fetch(`http://127.0.0.1:${port}/`)).text()).length).toBe(20_000_000);
    server.closeAllConnections();
    server.close();
  });

  it("does not free the place of a download that is still being sent", async () => {
    const enter = places(1, 0);
    const leave = await enter(1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(enter(1)).rejects.toBeInstanceOf(TooMany);
    leave();
    expect(await enter(1)).toBeTypeOf("function");
  });
});
