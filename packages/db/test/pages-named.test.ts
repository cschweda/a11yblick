import { expect, it } from "vitest";
import { openDb, pagesNamed, upsertSite } from "../src/index.ts";

// A pasted list names pages the way people copy them. Only pages the site has are scanned again.
function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const add = (path: string, status = "scanned") => Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status) values (?, ?, '2026-01-01', '2026-01-01', ?)").run(site, `https://one.test${path}`, status).lastInsertRowid);
  return { db, site, add };
}

it("finds pages by whole address or path, with or without the last slash, once each", () => {
  const { db, site, add } = rig();
  for (const path of ["/", "/a/", "/b", "/c/?page=2"]) add(path);
  expect(pagesNamed(db, site, "https://one.test/a\n/a/ , /b/#top\r\n/c?page=2\nhttps://one.test")).toEqual({ urls: ["https://one.test/a/", "https://one.test/b", "https://one.test/c/?page=2", "https://one.test/"], setAside: [], unknown: [] });
});

it("says back what is no page of the site, and scans none of it", () => {
  const { db, site, add } = rig();
  add("/a/");
  expect(pagesNamed(db, site, "/a/\n/nope/\nhttps://two.test/a/\nfile:///etc/passwd\nhttp://[\n/a/?x=1")).toEqual({ urls: ["https://one.test/a/"], setAside: [], unknown: ["/nope/", "https://two.test/a/", "file:///etc/passwd", "http://[", "/a/?x=1"] });
});

it("takes the page that was read where an address is stored with and without the slash", () => {
  const { db, site, add } = rig();
  add("/a", "skipped");
  add("/a/");
  expect(pagesNamed(db, site, "/a").urls).toEqual(["https://one.test/a/"]);
});

it("leaves alone a page set aside", () => {
  const { db, site, add } = rig();
  const id = add("/a/");
  db.prepare("update pages set set_aside_at = '2026-01-02' where id = ?").run(id);
  expect(pagesNamed(db, site, "/a/")).toEqual({ urls: [], setAside: ["https://one.test/a/"], unknown: [] });
});

it("reads an address with a comma in it, a list between commas and quotes, and paths of a site in a folder", () => {
  const { db, site, add } = rig();
  for (const path of ["/a,b/", "/c/", "/d/"]) add(path);
  expect(pagesNamed(db, site, '/a,b/\n"/c/","/d/"').urls).toEqual(["https://one.test/a,b/", "https://one.test/c/", "https://one.test/d/"]);
  const folder = upsertSite(db, { name: "Folder", baseUrl: "https://one.test/part/" }).id;
  db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://one.test/part/about', '2026-01-01', '2026-01-01')").run(folder);
  expect(pagesNamed(db, folder, "/about/\n/part/about\nabout").urls).toEqual(["https://one.test/part/about"]);
});
