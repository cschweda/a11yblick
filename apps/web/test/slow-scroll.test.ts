import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { eased } from "../app/utils/slow-scroll.ts";

const app = fileURLToPath(new URL("../app/", import.meta.url));

describe("the way back to the top", () => {
  it("starts and ends gently, never goes back down, and arrives", () => {
    const steps = Array.from({ length: 21 }, (_, n) => eased(n / 20));
    expect([steps[0], steps[10], steps[20], eased(1.4)]).toEqual([0, 0.5, 1, 1]);
    steps.slice(1).forEach((s, n) => expect(s).toBeGreaterThanOrEqual(steps[n]!));
    expect(steps[1]!).toBeLessThan(0.01);
  });

  it("is at the end of every kind of page", () => {
    for (const file of [...readdirSync(`${app}layouts`).map((f) => `layouts/${f}`), "error.vue"]) expect(readFileSync(app + file, "utf8"), file).toContain("<BackToTop />");
  });
});
