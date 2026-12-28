import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteNav } from "../app/utils/site-nav.ts";

// Opened from a figure on another screen, and the printed report.
const NOT_IN_BAR = ["engines", "report"];

describe("the menu bar of a site", () => {
  const nav = siteNav(7);
  const all = nav.flatMap((entry) => ("links" in entry ? entry.links : [entry]));
  it("leads to every screen a site has, each once", () => {
    const folder = new URL("../app/pages/sites/[id]/", import.meta.url);
    const screens = readdirSync(folder).filter((name) => !name.startsWith("[") && name !== "index.vue").map((name) => name.replace(/\.vue$/, ""));
    const to = all.map((link) => link.to);
    expect(new Set(to).size).toBe(to.length);
    expect(to).toContain("/sites/7");
    for (const screen of screens) if (!NOT_IN_BAR.includes(screen)) expect(to, screen).toContain(`/sites/7/${screen}`);
  });
  it("is short enough to stay on one line", () => {
    expect(nav.length).toBeLessThanOrEqual(9);
  });
});
