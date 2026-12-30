import { describe, expect, it } from "vitest";
import { archiveServers, openAuthDb, ownFileServers, setArchiveServers, setOwnFileServers } from "../src/auth.ts";
import { archivedOn, externalLinked, externalTo, exportFiles, fileDetail, fileList, filesLinked, openDb, recordFiles, upsertSite } from "../src/index.ts";
import { serverName } from "../src/file-servers.ts";

// Whose server a file is on: a site's own address, one an admin has named, or another organization's.
const NAMED = ["cms.example", "archive.example.net"];

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.example.org/" }).id;
  upsertSite(db, { name: "Two", baseUrl: "https://two.example.org/sub/" });
  return { db, site };
}

describe("external", () => {
  it("is a file on none of the monitored sites' addresses and none of the servers named", () => {
    const external = externalTo(rig().db, NAMED)!;
    for (const own of ["https://one.example.org/a.pdf", "https://www.one.example.org/a.pdf", "http://two.example.org/a.pdf", "https://cms.example/a.pdf", "https://v3.cms.example/a.pdf", "https://a.b.cms.example:8443/a.pdf", "https://CMS.example./a.pdf", "https://archive.example.net/files/a.pdf"]) expect(external(own), own).toBe(false);
    // Names that only look alike, and the servers beside or above one that is named.
    for (const other of ["https://notcms.example/a.pdf", "https://cms.example.evil.test/a.pdf", "https://other.example.net/a.pdf", "https://example.net/a.pdf", "https://budget.example.org/a.pdf", "https://evil.test/cms.example/a.pdf", "https://cms.example@evil.test/a.pdf"]) expect(external(other), other).toBe(true);
  });
  it("is said of no file until someone has named a server", () => {
    const { db, site } = rig();
    expect(externalTo(db, [])).toBeNull();
    expect(fileList(db, site)).toMatchObject({ external: null });
  });
  it("is in the list, its filter, its figures, the detail and the download, and leaves the count of files as it was", () => {
    const { db, site } = rig();
    const page = (db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://one.example.org/', '2026-12-28T00:00:00Z', '2026-12-28T00:00:00Z') returning id").get(site) as { id: number }).id;
    recordFiles(db, site, page, ["https://v3.cms.example/ours.pdf", "https://budget.test/theirs.pdf"]);
    const external = externalTo(db, NAMED)!;
    expect(fileList(db, site, {}, external)).toMatchObject({ files: 2, external: 1, total: 2 });
    expect(fileList(db, site, { whose: "external" }, external).rows.map((f) => [f.name, f.external])).toEqual([["theirs.pdf", true]]);
    const [ours] = fileList(db, site, { whose: "own" }, external).rows;
    expect(ours).toMatchObject({ name: "ours.pdf", external: false });
    expect(fileDetail(db, site, ours!.id, external)!.file.external).toBe(false);
    const [head, ...lines] = [...exportFiles(db, site, {}, new Date(), () => null, external).lines].map((l) => l.trim().split(/,"This file was made|,about this file$|,$/)[0]!.split(",").at(-1));
    expect([head, ...lines.sort()]).toEqual(["local or external", "external", "local"]);
    // The page is in no score yet, so neither figure beside the score has it.
    expect([filesLinked(db, site), externalLinked(db, site, external)]).toEqual([null, 0]);
  });
});

describe("archived", () => {
  it("is a file on a server named as the archive or one under it, whoever's it is, and is said of none until one is named", () => {
    expect(archivedOn([])).toBeNull();
    const archived = archivedOn(["archive.example.net"])!;
    for (const yes of ["https://archive.example.net/files/a.pdf", "https://old.archive.example.net/a.pdf", "https://ARCHIVE.example.net./a.pdf"]) expect(archived(yes), yes).toBe(true);
    for (const no of ["https://example.net/archive/a.pdf", "https://myarchive.example.net/a.pdf", "https://archive.example.net.evil.test/a.pdf", "https://evil.test/archive.example.net/a.pdf", "https://archive.example.net@evil.test/a.pdf"]) expect(archived(no), no).toBe(false);
  });
  it("is in the list, its filter, its figure, the detail and the download", () => {
    const { db, site } = rig();
    const page = (db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://one.example.org/', '2026-12-30T00:00:00Z', '2026-12-30T00:00:00Z') returning id").get(site) as { id: number }).id;
    recordFiles(db, site, page, ["https://archive.example.net/old.pdf", "https://cms.example/new.pdf", "https://cms.example/newer.pdf"]);
    expect(fileList(db, site, { archive: "yes" })).toMatchObject({ archived: null, total: 3 });
    const archived = archivedOn(["archive.example.net"])!;
    expect(fileList(db, site, {}, null, archived)).toMatchObject({ files: 3, archived: 1, total: 3 });
    const { rows } = fileList(db, site, { archive: "yes" }, null, archived);
    expect(rows.map((f) => [f.name, f.archived, f.external])).toEqual([["old.pdf", true, null]]);
    expect(fileList(db, site, { archive: "no" }, null, archived).rows.map((f) => f.name).sort()).toEqual(["new.pdf", "newer.pdf"]);
    expect(fileDetail(db, site, rows[0]!.id, null, archived)!.file.archived).toBe(true);
    const lines = [...exportFiles(db, site, { archive: "yes" }, new Date(), () => null, null, undefined, archived).lines];
    expect(lines[0]).toContain("on the archive server,local or external");
    expect(lines[1]).toMatch(/,yes,/);
  });
  it("has a list of servers of its own", () => {
    const accounts = openAuthDb(":memory:");
    expect(setArchiveServers(accounts, ["https://archive.example.net/files/"])).toEqual({ before: [], after: ["archive.example.net"] });
    expect([archiveServers(accounts), ownFileServers(accounts)]).toEqual([["archive.example.net"], []]);
    expect(() => setArchiveServers(accounts, ["net"])).toThrow("is not the name of a server");
  });
});

describe("the servers an admin names", () => {
  it("can be given as names or addresses, and are kept once each", () => {
    const accounts = openAuthDb(":memory:");
    expect(ownFileServers(accounts)).toEqual([]);
    expect(setOwnFileServers(accounts, [" https://CMS.example/uploads/ ", "archive.example.net", "", "cms.example"])).toEqual({ before: [], after: ["archive.example.net", "cms.example"] });
    expect(setOwnFileServers(accounts, ["cms.example", "archive.example.net"])).toBeNull();
    expect(ownFileServers(accounts)).toEqual(["archive.example.net", "cms.example"]);
  });
  it("are refused when they are no server, or a whole ending", () => {
    for (const no of ["gov", "localhost", "", "a b.example", "ftp://files.example.org", "javascript:alert(1)", "*.example.org", "10.0.0.1", ".example.org"]) expect(serverName(no), no).toBeNull();
    const accounts = openAuthDb(":memory:");
    expect(() => setOwnFileServers(accounts, ["cms.example", "gov"])).toThrow("“gov” is not the name of a server");
    expect(ownFileServers(accounts)).toEqual([]);
  });
  it("are none when what is kept cannot be read", () => {
    const accounts = openAuthDb(":memory:");
    accounts.prepare("insert into settings (key, value) values ('own-file-servers', 'garbage')").run();
    expect(ownFileServers(accounts)).toEqual([]);
  });
});
