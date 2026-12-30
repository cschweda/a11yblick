import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { BAR_EVERY_MS, STATUS_WORDS } from "../app/utils/bar.ts";

// One bar at the foot of every window, in the app and on a11yblick.com.
const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const rules = (css: string) => css.slice(css.indexOf(".bottombar {"), css.indexOf("@media print { .bottombar"));

describe("the bar at the foot of the window", () => {
  it("is in every layout, once", () => {
    for (const layout of ["default", "bare", "report"]) expect(read(`apps/web/app/layouts/${layout}.vue`).match(/<BottomBar \/>/g), layout).toHaveLength(1);
  });
  it("looks the same on a11yblick.com", () => {
    expect(rules(read("apps/site/src/style.css"))).toBe(rules(read("apps/web/app/assets/css/main.css")));
    expect(rules(read("apps/site/src/style.css"))).toContain("position: sticky");
  });
  it("says the same words there, as often", () => {
    const script = read("apps/site/static/bar.js");
    for (const [level, word] of Object.entries(STATUS_WORDS)) if (level !== "unknown") expect(script).toContain(`${level}: "${word}"`);
    expect(script).toContain(`setInterval(again, ${BAR_EVERY_MS})`);
  });
  it("asks the installation the config file names, by way of the site itself", () => {
    expect(read("netlify.toml")).toContain(`from = "/running"\n  to = "${config.instance.homepageApp}health"\n  status = 200`);
    expect(read("netlify.toml")).toContain(`from = "/figures"\n  to = "${config.instance.homepageApp}api/public/figures"\n  status = 200`);
    expect(read("apps/site/static/figures.js")).toContain(`setInterval(again, ${BAR_EVERY_MS})`);
  });
});
