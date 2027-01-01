import { expect, it } from "vitest";
import { createSite, openDb, publicSummary, siteSummaries, tagsOf, updateSite } from "../src/index.ts";

// What kind of thing a site is (design §11.2).
it("keeps the tags a site is given, in one order, and refuses one that does not exist", () => {
  const db = openDb(":memory:");
  const site = createSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const tags = () => siteSummaries(db, null)[0]!.tags;
  const onSummary = () => publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }).sites[0]!.tags;
  expect(tags()).toEqual([]);
  expect(updateSite(db, site, { tags: ["project", "website", "website"] }).changed).toEqual(["tags"]);
  expect(tags()).toEqual(["website", "project"]);
  expect(onSummary()).toEqual(["website", "project"]);
  expect(updateSite(db, site, { tags: ["website", "project"] }).changed).toEqual([]);
  expect(updateSite(db, site, { name: "Uno" }).changed).toEqual(["name"]);
  expect(tags()).toEqual(["website", "project"]);
  expect(() => updateSite(db, site, { tags: ["website", "<b>"] })).toThrow("There is no such tag.");
  updateSite(db, site, { tags: [] });
  expect(onSummary()).toEqual([]);
});
it("leaves out what is no longer a tag, or never was a list", () => {
  expect(tagsOf('["website","gone",7]')).toEqual(["website"]);
  for (const bad of ["", "{}", "null", "not json", '"website"']) expect(tagsOf(bad)).toEqual([]);
});
