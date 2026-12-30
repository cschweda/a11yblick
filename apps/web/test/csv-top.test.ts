import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withTop } from "../server/utils/csv-top.ts";

const file = () => ({ filename: "a11yblick-one-report-2026-12-30.csv", lines: ["\uFEFFa,b\r\n", "1,2\r\n"] });
const at = { now: new Date("2026-12-30T03:05:09Z"), timeZone: "America/Chicago", help: "Example Desk", helpNote: "Please do not contact the web developer directly.", note: "Our own words." };

describe("the top of a CSV file", () => {
  it("says what made it, when, and where to ask, before the table", () => {
    const text = [...withTop(file(), at).lines].join("");
    const lines = text.split("\r\n");
    expect(lines[0]).toMatch(/^\uFEFF"a11yblick: /);
    expect(lines[1]).toBe('"Downloaded from a11yblick on Tuesday, December 29, 2026 at 9:05:09 PM CST"');
    expect(lines[2]).toContain("file a ticket with Example Desk. Please do not contact the web developer directly.");
    expect(lines[3]).toMatch(/^"Our own words\. /);
    expect(lines.slice(4, 7)).toEqual(["", "a,b", "1,2"]);
    expect(text.match(/\uFEFF/g)).toHaveLength(1);
  });
  it("has the day and the time in the file's name", () => {
    expect(withTop(file(), at).filename).toBe("a11yblick-one-report-2026-12-29-2105.csv");
  });
  it("names nobody when there is no help desk", () => {
    expect([...withTop(file(), { ...at, help: null }).lines].join("")).toContain("ask whoever manages this a11yblick");
  });
});

describe("a download", () => {
  it("is the same button everywhere", () => {
    const app = new URL("../app/", import.meta.url);
    for (const name of (readdirSync(app, { recursive: true }) as string[]).filter((f) => f.endsWith(".vue") && !f.endsWith("DownloadButton.vue"))) {
      const text = readFileSync(new URL(name.split("/").map(encodeURIComponent).join("/"), app), "utf8");
      expect([...text.matchAll(/<(?:a|UButton)\b[^>]*(?:\.csv|\.docx|\/export|"csv)[^>]*>/g)].map((m) => m[0]), name).toEqual([]);
    }
  });
  it("stands at the top of every screen that shows a site's results", () => {
    const pages = new URL("../app/pages/", import.meta.url);
    const without: string[] = [];
    for (const name of (readdirSync(pages, { recursive: true }) as string[]).filter((f) => f.endsWith(".vue"))) {
      const head = readFileSync(new URL(name.split("/").map(encodeURIComponent).join("/"), pages), "utf8").match(/<SiteHead\b.*/)?.[0];
      if (head && !head.includes(":files=")) without.push(name);
    }
    // One is a form that tests a page, the other the site's settings: neither shows results.
    expect(without.sort()).toEqual(["sites/[id]/check.vue", "sites/[id]/settings.vue"]);
  });
});
