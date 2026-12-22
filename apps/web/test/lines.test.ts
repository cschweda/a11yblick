import { describe, expect, it } from "vitest";
import { lineStream } from "../server/utils/lines.ts";
import { places, TooMany, turns } from "../server/utils/turns.ts";

describe("a download, line by line", () => {
  it("sends every line, and gives its place back once", async () => {
    let ended = 0;
    const lines = Array.from({ length: 1234 }, (_, i) => `${i}\r\n`);
    const { stream, stop } = lineStream(lines, async (work) => work(), () => ended++);
    expect(await new Response(stream).text()).toBe(lines.join(""));
    stop();
    expect(ended).toBe(1);
  });

  it("works out nothing more once its visitor has left, however often that is repeated", async () => {
    const take = turns(100);
    const enter = places(3, 0);
    let active = 0;
    let most = 0;
    let read = 0;
    function* endless() {
      most = Math.max(most, ++active);
      try {
        for (;;) yield `${read++}\r\n`;
      } finally {
        active--;
      }
    }
    let refused = 0;
    for (let round = 0; round < 20; round++) {
      const open = await Promise.all(
        Array.from({ length: 5 }, async () => {
          const leave = await enter(1).catch((error: unknown) => {
            if (error instanceof TooMany) return null;
            throw error;
          });
          if (!leave) return void refused++;
          const { stream, stop } = lineStream(endless(), (work) => take(null, work), leave);
          const reader = stream.getReader();
          await reader.read();
          return { reader, stop };
        }),
      );
      for (const one of open) {
        one?.stop();
        await one?.reader.read().catch(() => {});
      }
    }
    expect(refused).toBe(40);
    expect(most).toBeLessThanOrEqual(3);
    expect(active).toBe(0);
    const then = read;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(read).toBe(then);
  });

  it("gives its place back when a line cannot be worked out", async () => {
    let ended = 0;
    function* broken() {
      yield "a\r\n";
      throw new Error("no");
    }
    const { stream } = lineStream(broken(), async (work) => work(), () => ended++);
    await expect(new Response(stream).text()).rejects.toThrow();
    expect(ended).toBe(1);
  });
});
