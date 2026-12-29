import { beforeEach, describe, expect, it } from "vitest";
import { createSite, deleteSite, getSite, loadMigrations, migrate, nameSites, openDb, siteNames, slugFrom, updateSite } from "../src/index.ts";
import type { Db } from "../src/index.ts";

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
});

describe("a site's short name", () => {
  it.each([
    ["https://parks.example.gov/", "parks"],
    ["https://www.example.gov/", "example"],
    ["https://example.gov/library/", "library"],
    ["https://example.gov/a/Adult%20Learning/", "adult-learning"],
    ["https://example.gov/2026/", "example"],
    ["http://127.0.0.1:4000/", "site-127-0-0-1"],
    ["https://xn--bcher-kva.example/", "xn-bcher-kva"],
  ])("comes from the address %s: %s", (url, slug) => expect(slugFrom(url)).toBe(slug));

  it("is one site's only, and each new site has one", () => {
    const names = ["https://parks.example.gov/", "https://parks.example.org/", "https://parks.example.net/"].map((baseUrl) => getSite(db, createSite(db, { name: "Parks", baseUrl }).id)!.slug);
    expect(names).toEqual(["parks", "parks-2", "parks-3"]);
  });

  it("can be changed, and never to a number, another site's, or what is not a name", () => {
    const one = createSite(db, { name: "One", baseUrl: "https://one.example.gov/" }).id;
    createSite(db, { name: "Two", baseUrl: "https://two.example.gov/" });
    expect(updateSite(db, one, { slug: " First-Site " }).changed).toEqual(["slug"]);
    expect(siteNames(db, null)).toEqual({ 1: "first-site", 2: "two" });
    for (const slug of ["", "12", "a/b", "../admin", "a--b", "-a", "é", "a b", "a".repeat(41)]) expect(() => updateSite(db, one, { slug }), slug).toThrow(/short name can have/);
    expect(() => updateSite(db, one, { slug: "two" })).toThrow(/Another site/);
    expect(siteNames(db, [one])).toEqual({ 1: "first-site" });
    // Saved as it is, nothing changed.
    expect(updateSite(db, one, { slug: "first-site" }).changed).toEqual([]);
  });

  it("is given to the sites from before there were any", () => {
    const old = openDb(":memory:", { migrate: false });
    migrate(old, loadMigrations().slice(0, 40));
    for (const [id, url] of [[1, "https://parks.example.gov/"], [2, "https://example.gov/parks/"]] as const) old.prepare("insert into sites (id, name, base_url, created_at) values (?, ?, ?, ?)").run(id, "Parks", url, "2026-12-01T00:00:00.000Z");
    migrate(old);
    expect(siteNames(old, null)).toEqual({});
    nameSites(old);
    nameSites(old);
    expect(siteNames(old, null)).toEqual({ 1: "parks", 2: "parks-2" });
  });

  it("is left out of links when it is not a name, and once its site is deleted", () => {
    const [one, two] = ["one", "two"].map((n) => createSite(db, { name: n, baseUrl: `https://${n}.example.gov/` }).id);
    db.prepare("update sites set slug = ? where id = ?").run("../admin", one!);
    expect(siteNames(db, null)).toEqual({ [two!]: "two" });
    deleteSite(db, two!);
    expect(siteNames(db, null)).toEqual({});
  });
});
