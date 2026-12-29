import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aboutFile } from "../src/csv-about.ts";
import { csvFile } from "../src/views.ts";

// A CSV file given to somebody who has nothing else, or to an AI assistant,
// says what it is and what is still to be done.
const now = new Date("2026-12-29T18:00:00Z");

describe("what a CSV file says of itself", () => {
  it("is known for every file the app makes", () => {
    const src = new URL("../src/", import.meta.url);
    const names = readdirSync(src).flatMap((file) => [...readFileSync(new URL(file, src), "utf8").matchAll(/return (?:answer && )?csv(?:File)?\([^"`]*?(?:\?\? "[^"]*", |"all-sites", )?["`]([a-z-]+)/g)].map((m) => m[1]!.replace(/-$/, ""))).filter((name) => name !== "site");
    expect(names.length).toBeGreaterThanOrEqual(13);
    for (const name of new Set(names)) expect(aboutFile(name === "issue" || name === "question" ? `${name}-1` : name, "One", { now, empty: false }), name).toMatch(/STILL TO|TO LOOK AT|NOTHING HERE IS TO BE FIXED|EVERY ROW|one row for each/);
  });

  it("stands once, in the last column of the first row", () => {
    const [head, first, second, ...more] = [...csvFile("One", "report", ["a", "b"], [[1, 2], [3, 4]], now, { address: "https://one.test/", lastScan: "2026-12-28T00:00:00Z" }).lines];
    expect(head).toBe("\uFEFFa,b,about this file\r\n");
    expect(first).toMatch(/^1,2,"This file was made by a11yblick.*https:\/\/one\.test\/.*Last scan of the site: 2026-12-28.*STILL TO FIX/);
    expect(second).toBe("3,4,\r\n");
    expect(more).toEqual([]);
  });

  it("says so when nothing is listed", () => {
    expect([...csvFile("One", "issues", ["a", "b"], [], now).lines][1]).toMatch(/^,,"This file.*NOTHING IS LISTED/);
  });
});
