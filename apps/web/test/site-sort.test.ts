import { expect, test } from "vitest";
import { siteSortOf, sortSites } from "../app/utils/site-sort.ts";

const sites = [
  { name: "metapeek", score: 100, scannedAt: "2026-12-27T10:00:00Z" },
  { name: "Arrest data", score: null, scannedAt: null },
  { name: "Zoning", score: 98.5, scannedAt: "2026-12-28T10:00:00Z" },
  { name: "Bridges", score: 100, scannedAt: "2026-12-20T10:00:00Z" },
];
const order = (sort: Parameters<typeof sortSites>[1]) => sortSites(sites, sort).map((s) => s.name);

test("by name, whatever the capitals", () => {
  expect(order("name")).toEqual(["Arrest data", "Bridges", "metapeek", "Zoning"]);
  expect(order("name-desc")).toEqual(["Zoning", "metapeek", "Bridges", "Arrest data"]);
});
test("by the last scan, with a site never scanned at the end both ways", () => {
  expect(order("recent")).toEqual(["Zoning", "metapeek", "Bridges", "Arrest data"]);
  expect(order("oldest")).toEqual(["Bridges", "metapeek", "Zoning", "Arrest data"]);
});
test("by score, equal ones by name, with no score at the end both ways", () => {
  expect(order("highest")).toEqual(["Bridges", "metapeek", "Zoning", "Arrest data"]);
  expect(order("lowest")).toEqual(["Zoning", "Bridges", "metapeek", "Arrest data"]);
});
test("anything else in the address means by name", () => {
  for (const value of [undefined, "", "score", ["lowest"], "toString"]) expect(siteSortOf(value)).toBe("name");
  expect(siteSortOf("lowest")).toBe("lowest");
});
