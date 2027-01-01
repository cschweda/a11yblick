import { expect, test } from "vitest";
import { NO_TAG, SITE_TAGS, partlyShown, tagCounts, tagOf, withTag } from "../app/utils/site-tags.ts";

const sites = [{ n: 1, tags: ["website", "program"] }, { n: 2, tags: ["web-app"] }, { n: 3, tags: [] }, { n: 4, tags: ["website"] }];

test("every tag has a name of its own, in small letters, and none is the word for no tag", () => {
  const ids = SITE_TAGS.map((t) => t.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.every((id) => /^[a-z]+(-[a-z]+)*$/.test(id) && id !== NO_TAG)).toBe(true);
});
test("lists the sites of one tag, and every site without one", () => {
  expect(withTag(sites, "website").map((s) => s.n)).toEqual([1, 4]);
  expect(withTag(sites, NO_TAG).map((s) => s.n)).toEqual([3]);
  expect(withTag(sites, null)).toHaveLength(4);
});
test("anything else in the address shows every site", () => {
  for (const value of [undefined, "", "Website", ["website"], "toString", "<b>"]) expect(tagOf(value)).toBeNull();
  expect(tagOf("web-app")).toBe("web-app");
});
test("offers only the tags in use, and nothing while no site has one", () => {
  expect(tagCounts(sites).map((t) => `${t.label} ${t.n}`)).toEqual(["Website 2", "Web app 1", "Program 1", "No tag 1"]);
  expect(tagCounts([{ tags: [] }])).toEqual([]);
});
test("says that the list is not the whole of it, and how many there are", () => {
  expect(partlyShown(2, 4, "website", "site", "sites")).toBe("Showing 2 of 4 sites: only those tagged “Website”. 2 more are not shown.");
  expect(partlyShown(3, 4, "web-app", "website", "websites")).toBe("Showing 3 of 4 websites: only those tagged “Web app”. 1 more is not shown.");
  expect(partlyShown(1, 4, NO_TAG, "site", "sites")).toBe("Showing 1 of 4 sites: only those with no tag. 3 more are not shown.");
  expect(partlyShown(4, 4, "website", "site", "sites")).toBe("Showing 4 of 4 sites: only those tagged “Website”. None is left out.");
});
