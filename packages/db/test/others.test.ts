import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRuleMap } from "@a11yblick/scan-core";
import { afterAll, describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { auth, embeddedTests, exportOthers, exportReport, othersLetter, finishScan, issueList, markIssue, measuredEnough, notedMatters, noteSubject, openDb, othersReport, passMeasured, publicSummary, reviewList, saveShot, setVerdict, siteOverview, siteSummaries, startScan, storePage, upsertSite } from "../src/index.ts";

// What other companies' content on a site's pages fails (design §10.6): a
// chart, a map or a video in a frame that only its provider can change.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const root = mkdtempSync(join(tmpdir(), "a11yblick-others-"));
afterAll(() => rmSync(root, { recursive: true }));

interface Found { frame?: string; check?: string; criteria?: string[]; scored?: boolean; outcome?: "failed" | "needsReview"; n?: number; /** the same element from one scan to the next */ same?: string }

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  let n = 0;
  const scan = (pages: Record<string, Found[]>, end: "completed" | "cancelled" | null = "completed") => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, found] of Object.entries(pages)) {
      const findings = found.flatMap((f) => Array.from({ length: f.n ?? 1 }, () => {
        const outcome = f.outcome ?? "failed";
        return { check: f.check ?? "form-label", criteria: f.criteria ?? ["4.1.2"], scored: f.scored ?? true, kind: null, foundBy: ["axe"], fingerprint: `${path}-${f.same ?? ++n}`, nodePath: f.frame ? null : `/p[${n}]`, snippet: null, outcome, label: outcome === "failed" ? "axe-only" : "needs-review", rules: [{ engine: "axe", ruleId: "label", outcome, message: `No label ${n}`, ...(f.frame ? { frame: f.frame } : {}) }] };
      }));
      const failed = findings.some((f) => f.scored && f.outcome === "failed") ? 1 : 0;
      storePage(db, site, scanId, { url: `https://one.test${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: `Page ${path} <b> ada@example.org`, timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings, score: { criteria: [{ criterion: "4.1.2", outcome: failed ? "failed" : "passed" }], passed: 1 - failed, failed, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    }
    if (end) finishScan(db, scanId, end);
    return scanId;
  };
  const pageId = (path: string) => (db.prepare("select id from pages where url = ?").get(`https://one.test${path}`) as { id: number }).id;
  return { db, site, scan, pageId };
}

describe("the report of what other companies' content fails", () => {
  it("groups the failures by whose content it is, then by page, and counts the elements", () => {
    const { db, site, scan } = rig();
    scan({
      "/a": [{ frame: "www.youtube.com", n: 2 }, { frame: "www.youtube.com", check: "aria-allowed-attr" }, {}],
      "/b": [{ frame: "www.youtube.com" }],
      "/c": [{ frame: "charts.example" }],
      "/d": [{}],
    });
    const { sources, pages } = othersReport(db, site, root);
    expect(pages).toBe(3);
    expect(sources.map((s) => [s.host, s.name, s.elements])).toEqual([["www.youtube.com", "YouTube", 4], ["charts.example", null, 1]]);
    expect(sources[0]!.pages.map((p) => [p.url, p.failures.map((f) => [f.check, f.elements, f.criteria.map((c) => c.id)]), p.ownToo])).toEqual([
      ["https://one.test/a", [["form-label", 2, ["4.1.2"]], ["aria-allowed-attr", 1, ["4.1.2"]]], true],
      ["https://one.test/b", [["form-label", 1, ["4.1.2"]]], false],
    ]);
    expect(sources[0]!.pages[0]!.failures[0]!.said).toHaveLength(2);
    expect(sources[0]!.pages[0]!.failures[0]!.fix).toBeTruthy();
  });

  it("holds only failures of WCAG 2.1 A and AA that still stand", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "maps.example", check: "empty-heading", criteria: [], scored: false }, { frame: "maps.example", check: "color-contrast", criteria: ["1.4.3"], outcome: "needsReview" }], "/b": [{ frame: "b.example" }], "/c": [{ frame: "c.example" }] });
    markIssue(db, (db.prepare("select i.id from issues i join occurrences o on o.issue_id = i.id join pages p on p.id = o.page_id where p.url like '%/b'").get() as { id: number }).id, "false-positive", "The label is there.", "ada@example.org");
    expect(othersReport(db, site, root).sources.map((s) => s.host)).toEqual(["c.example"]);
    scan({ "/a": [], "/b": [], "/c": [] });
    expect(othersReport(db, site, root)).toEqual({ pages: 0, sources: [], noFailure: [] });
  });

  it("shows the content in the page's picture, and names what is there with no failure recorded", () => {
    const { db, site, scan, pageId } = rig();
    const scanId = scan({ "/a": [{ frame: "www.youtube.com" }], "/b": [] });
    const shot = (frames: unknown[]) => ({ jpeg: Buffer.from("ffd8ff00", "hex"), width: 1280, height: 900, cut: false, unmarked: 0, marks: [], frames }) as never;
    expect(othersReport(db, site, root).sources[0]!.pages[0]!.picture).toBeNull();
    saveShot(db, root, site, pageId("/a"), scanId, shot([{ host: "www.youtube.com", x: 5, y: 6, w: 300, h: 200 }]));
    saveShot(db, root, site, pageId("/b"), scanId, shot([{ host: "storymaps.arcgis.com", x: 5, y: 6, w: 300, h: 200 }]));
    const report = othersReport(db, site, root);
    expect(report.sources[0]!.pages[0]!.picture).toMatchObject({ pageId: pageId("/a"), x: 5, y: 6, w: 300, h: 200, width: 1280 });
    expect(report.noFailure).toMatchObject([{ host: "storymaps.arcgis.com", name: "ArcGIS", kind: "Map", pages: [{ id: pageId("/b"), url: "https://one.test/b" }] }]);
    saveShot(db, root, site, pageId("/a"), scanId + 1, shot([{ host: "www.youtube.com", x: 5, y: 6, w: 300, h: 200 }]));
    expect(othersReport(db, site, root).sources[0]!.pages[0]!.picture).toBeNull();
  });
});

describe("what is left to fix, the site's own and other companies'", () => {
  it("counts each by itself, and the two together are all that fails", () => {
    const { db, site, scan } = rig();
    scan({
      "/a": [{ frame: "www.youtube.com", n: 2 }, { check: "color-contrast", criteria: ["1.4.3"] }],
      "/b": [{ frame: "charts.example" }, { frame: "charts.example", scored: false }],
      "/c": [{ n: 3 }],
      // The site's own frame, which is the site's to answer for.
      "/d": [{ frame: "maps.one.test" }],
    });
    const { failing } = siteOverview(db, site);
    expect(failing).toMatchObject({ pages: 3, elements: 5, content: expect.any(Number) });
    expect(failing.content + failing.code + failing.other).toBe(5);
    expect(failing.thirdParty).toEqual({ pages: 2, elements: 3, from: ["charts.example", "YouTube"], elsewhere: { waiting: 0, passed: 0, clear: 0, failing: 0, notScanned: 0, first: [] } });
    expect(siteSummaries(db, null)[0]!.failing).toEqual(failing);
    // The score is not touched: the page with only somebody else's failure still fails.
    expect(siteOverview(db, site).score.failed).toBe(4);
  });

  it("leaves out what was judged a false positive, and is empty when nothing is embedded", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "b.example", same: "x" }] });
    markIssue(db, (db.prepare("select id from issues").get() as { id: number }).id, "false-positive", "The label is there.", "ada@example.org");
    expect(siteOverview(db, site).failing).toMatchObject({ pages: 0, elements: 0, thirdParty: { pages: 0, elements: 0, from: [] } });
  });

  it("does not list other companies' groups as the site's own content or code", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "www.youtube.com" }], "/b": [{}] });
    const n = (owner?: "content" | "code" | "other" | "third-party") => issueList(db, site, owner ? { owner } : {}).total;
    expect(n("third-party")).toBe(1);
    expect(n("content") + n("code") + n("other") + n("third-party")).toBe(n());
    expect((["own"] as const).map((owner) => issueList(db, site, { owner }).total)).toEqual([1]);
    expect(siteOverview(db, site).fixFirst.map((f) => f.issueId)).toEqual(issueList(db, site, { owner: "own" }).all.map((i) => i.id));
  });

  it("goes in a file of its own, and is named in the full report", () => {
    const { db, site, scan, pageId } = rig();
    const scanId = scan({ "/a": [{ frame: "www.youtube.com", n: 2 }, { check: "color-contrast", criteria: ["1.4.3"] }], "/b": [] });
    saveShot(db, root, site, pageId("/b"), scanId, { jpeg: Buffer.from("ffd8ff00", "hex"), width: 1280, height: 900, cut: false, unmarked: 0, marks: [], frames: [{ host: "storymaps.arcgis.com", x: 5, y: 6, w: 300, h: 200 }] } as never);
    upsertSite(db, { name: "Two", baseUrl: "https://two.test/" });
    const lines = [...exportOthers(db, [site], root).lines];
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/https:\/\/one\.test\/a,Page \/a <b> [^,]*,,Video,YouTube,www\.youtube\.com,fails,.*,2,.*Only whoever made or supplies the content,yes,/);
    expect(lines[2]).toMatch(/https:\/\/one\.test\/b,Page \/b <b> [^,]*,,Map,ArcGIS,storymaps\.arcgis\.com,no failure recorded/);
    expect([...exportOthers(db, [], root).lines]).toEqual([expect.any(String), expect.stringContaining("NOTHING IS LISTED")]);
    const report = [...exportReport(db, site).lines];
    expect(report.filter((l) => l.includes("third party: YouTube"))).toHaveLength(2);
    expect([...exportReport(db, site, { owner: "own" }).lines]).toHaveLength(2);
  });
});

describe("the report to e-mail", () => {
  /** The parts of a Word file, read from its own list of them. */
  const parts = (file: Buffer) => {
    const end = file.length - 22;
    const out: Record<string, string> = {};
    for (let i = 0, at = file.readUInt32LE(end + 16); i < file.readUInt16LE(end + 10); i++) {
      const name = file.toString("utf8", at + 46, at + 46 + file.readUInt16LE(at + 28));
      const from = file.readUInt32LE(at + 42) + 30 + Buffer.byteLength(name);
      out[name] = inflateRawSync(file.subarray(from, from + file.readUInt32LE(at + 20))).toString();
      at += 46 + Buffer.byteLength(name);
    }
    return out;
  };
  const to = { timeZone: "America/Chicago", scannedAt: "2026-12-29T12:00:00.000Z", now: new Date("2026-12-30T03:00:00.000Z") };

  it("has each page's address, title, type of content and issues, and nothing the site can fix", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "www.youtube.com", n: 2 }, { check: "color-contrast", criteria: ["1.4.3"] }], "/b": [{ frame: "charts.example" }], "/c": [{}] });
    const file = othersLetter(db, site, root, to)!;
    expect(file.filename).toBe("third-party-content-one-2026-12-30.docx");
    const word = parts(file.data);
    const said = word["word/document.xml"]!;
    for (const text of ["https://one.test/a", "Page /a &lt;b&gt;", "Video, supplied by YouTube (www.youtube.com)", "Embedded content, supplied by charts.example", "Form field has no label", "4.1.2 Name, Role, Value", "December 29, 2026"]) expect(said).toContain(text);
    expect(said).not.toContain("https://one.test/c");
    expect(said).not.toMatch(/1\.4\.3|ada@example\.org/);
    // Word asks its reader about these on opening a file.
    expect(said).not.toMatch(/instrText|fldChar|fldSimple/);
    expect(Object.values(word).join("")).not.toContain("updateFields");
    expect(word["word/_rels/document.xml.rels"]).toContain('Target="https://one.test/a" TargetMode="External"');
  });

  it("begins a page for each table, and says where the app is and where questions go", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "www.youtube.com", n: 2 }], "/b": [{ frame: "charts.example" }], "/c": [{}] });
    const read = (more: object) => parts(othersLetter(db, site, root, { ...to, ...more })!.data)["word/document.xml"]!;
    const said = read({ app: "https://app.example.org/", help: "County help desk" });
    const before = said.split(/<w:tbl>/).slice(0, -1).map((part) => part.split("</w:tbl>").at(-1)!);
    expect(before.length).toBeGreaterThanOrEqual(2);
    // Nothing but the line that names it, or its heading and a sentence, stands between the break and the table.
    for (const part of before) expect(part.slice(part.lastIndexOf("<w:pageBreakBefore/>")).split("<w:p>").length, part.slice(-300)).toBeLessThanOrEqual(2);
    expect(before.every((part) => part.includes("<w:pageBreakBefore/>"))).toBe(true);
    expect(said).toContain("https://app.example.org/");
    expect(said).toContain("please file a ticket with County help desk");
    expect(said).toContain("Please do not contact the web developer directly.");
    expect(said).not.toContain("the person who sent this report");
    // Every YouTube video may have captions that nobody has read; a report without one does not speak of it.
    for (const text of ["YouTube videos: check the captions", "auto-generated", "Duplicate and edit", "https://www.w3.org/WAI/media/av/captions/"]) expect(Object.values(parts(othersLetter(db, site, root, to)!.data)).join("")).toContain(text);
    expect(read({ host: "charts.example" })).not.toContain("check the captions");
    // An instance with no help desk sends nobody to one.
    expect(read({})).toContain("answer the person who sent this report");
    expect(read({})).not.toContain("file a ticket");
  });

  it("can be about one supplier, and is not made when there is nothing to say", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "www.youtube.com" }], "/b": [{ frame: "charts.example" }] });
    const one = othersLetter(db, site, root, { ...to, host: "charts.example" })!;
    expect(one.filename).toBe("third-party-content-one-charts-example-2026-12-30.docx");
    expect(parts(one.data)["word/document.xml"]).not.toContain("YouTube");
    expect(othersLetter(db, site, root, { ...to, host: "nobody.example" })).toBeNull();
    expect(othersLetter(db, 999, root, to)).toBeNull();
  });
});

describe("what a note is about", () => {
  it("is put into words, and the report says how the matter stands now", () => {
    const { db, site, scan, pageId } = rig();
    scan({ "/a": [{ check: "form-label" }, { frame: "www.youtube.com" }], "/b": [{ check: "color-contrast", criteria: ["1.4.3"], outcome: "needsReview" }] });
    const issue = (db.prepare("select i.id from issues i join occurrences o on o.issue_id = i.id where o.node_path is not null").get() as { id: number }).id;
    const item = (db.prepare("select id from review_items").get() as { id: number }).id;
    const on = (kind: "site" | "page" | "issue" | "review" | "supplier", id: string | number, of = site) => noteSubject(db, of, kind, String(id), root);
    expect(on("page", pageId("/a"))).toMatchObject({ what: "The page", pageUrl: "https://one.test/a" });
    expect(on("issue", issue)).toMatchObject({ number: String(issue), what: "Form field has no label", check: "form-label", pageUrl: "https://one.test/a", foundAt: expect.stringMatching(/Z$/) });
    expect(on("supplier", "www.youtube.com")!.what).toBe("Content supplied by YouTube (www.youtube.com)");
    const review = on("review", item)!;
    expect(review.what).toMatch(/^Referred to a person: /);
    expect(review.pageUrl).toBe("https://one.test/b");
    // Not by its number, which a later entry can be given.
    expect(review.id).toMatch(/^[0-9a-f]{32}$/);
    for (const [kind, id] of [["page", 999], ["issue", 999], ["review", 999], ["supplier", "nobody.example"], ["page", "1 or 1=1"], ["issue", ""]] as const) expect(on(kind, id), `${kind} ${id}`).toBeNull();
    const other = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
    for (const [kind, id] of [["page", pageId("/a")], ["issue", issue], ["review", item], ["supplier", "www.youtube.com"]] as const) expect(on(kind, id, other), kind).toBeNull();

    const accounts = auth.openAuthDb(":memory:");
    const whose = { id: site, name: "One", address: "https://one.test/", createdAt: "2020-01-01T00:00:00.000Z" };
    for (const about of [on("page", pageId("/a"))!, on("issue", issue)!, on("supplier", "www.youtube.com")!, on("page", pageId("/a"))!]) auth.addNote(accounts, { site: whose, by: { name: "Ada", email: "ada@example.org" }, about, outcome: "told", person: "", body: "Told them." });
    const matters = notedMatters(db, site, auth.siteNotes(accounts, whose), root);
    expect(matters.map((m) => [m.kind, m.notes.map((n) => n.seq), m.state, m.open.length])).toEqual([["page", [1, 4], null, 1], ["issue", [2], "open", 0], ["supplier", [3], null, 1]]);
    expect(matters[1]!.help!.fix).toBeTruthy();
    expect(matters[0]!.open).toEqual(["Form field has no label"]);
    scan({ "/a": [], "/b": [] });
    expect(notedMatters(db, site, auth.siteNotes(accounts, whose), root).map((m) => [m.state, m.open.length])).toEqual([[null, 0], ["fixed", 0], [null, 0]]);
  });

  it("is never another problem or page that was given its number", () => {
    const accounts = auth.openAuthDb(":memory:");
    const whose = { id: 1, name: "One", address: "https://one.test/", createdAt: "2020-01-01T00:00:00.000Z" };
    const put = (about: NonNullable<ReturnType<typeof noteSubject>>, body: string) => auth.addNote(accounts, { site: whose, by: { name: "Ada", email: "ada@example.org" }, about, outcome: "cannot-fix", person: "The vendor", body });
    const before = rig();
    before.scan({ "/a": [{ check: "form-label" }] });
    const [issue, page] = [noteSubject(before.db, 1, "issue", "1", root)!, noteSubject(before.db, 1, "page", "1", root)!];
    put(issue, "About the label");
    put({ ...issue, id: "1" }, "About the label, as 1.0.41 kept it");
    put(page, "About page a");
    const notes = () => auth.siteNotes(accounts, whose);
    // Both ways of keeping it are one matter, and are found from the issue.
    expect(notedMatters(before.db, 1, notes(), root).map((m) => [m.kind, m.id, m.state, m.notes.length])).toEqual([["issue", "1", "open", 2], ["page", "1", null, 1]]);
    expect(auth.notesOn(accounts, whose, issue).map((n) => n.seq)).toEqual([1, 2]);

    // The scans go back to before all that, and the numbers go to something else.
    const after = rig();
    after.scan({ "/z": [{ check: "image-alt" }] });
    const [otherIssue, otherPage] = [noteSubject(after.db, 1, "issue", "1", root)!, noteSubject(after.db, 1, "page", "1", root)!];
    expect(auth.notesOn(accounts, whose, otherIssue)).toEqual([]);
    expect(auth.notesOn(accounts, whose, otherPage)).toEqual([]);
    expect(notedMatters(after.db, 1, notes(), root).map((m) => [m.kind, m.id, m.state, m.what])).toEqual([["issue", null, null, "Form field has no label"], ["issue", null, null, "Form field has no label"], ["page", null, null, "The page"]]);
  });
});

describe("telling failures inside embedded content from the site's own", () => {
  it("counts the tests that fail, or wait, only because of it, and names whose content it is", () => {
    const { db, site, scan } = rig();
    scan({
      "/embed": [{ frame: "www.youtube.com", n: 2 }],
      "/both": [{ frame: "www.youtube.com" }, { check: "aria-allowed-attr" }],
      "/own": [{}],
      "/asked": [{ frame: "public.data.illinois.gov", outcome: "needsReview" }],
      "/asked-both": [{ frame: "public.data.illinois.gov", outcome: "needsReview" }, { outcome: "needsReview", check: "aria-allowed-attr" }],
    });
    expect(embeddedTests(db, site)).toEqual({ failed: 1, withOwn: 1, waiting: 1, from: ["Tableau", "YouTube"] });
    // The site's own failure on that page turns out to be none: what is left there is the embed's.
    const own = (db.prepare("select i.id from issues i join occurrences o on o.issue_id = i.id join pages p on p.id = o.page_id where p.url like '%/both' and i.check_id = 'aria-allowed-attr'").get() as { id: number }).id;
    markIssue(db, own, "false-positive", "It is allowed there.", "ada@example.org");
    expect(embeddedTests(db, site)).toMatchObject({ failed: 2, withOwn: 0 });
    expect(siteOverview(db, site).embedded).toEqual(embeddedTests(db, site));
  });

  it("is on the public summary as two counts, with no supplier named", () => {
    const { db, site, scan } = rig();
    scan({ "/embed": [{ frame: "www.youtube.com" }], "/own": [{}] });
    const [shown] = publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }).sites;
    expect(shown!.embedded).toEqual({ failed: 1, waiting: 0 });
    expect(shown!.failed).toBe(2);
    expect(JSON.stringify(shown)).not.toMatch(/youtube/i);
  });

  it("marks an issue as a third party's only when every element of it is in embedded content", () => {
    const { db, site, scan } = rig();
    scan({ "/embed": [{ frame: "www.youtube.com" }], "/own": [{}] });
    const rows = issueList(db, site).rows;
    expect(rows.map((r) => r.embedded).sort((a, b) => a.length - b.length)).toEqual([[], [{ host: "www.youtube.com", name: "YouTube" }]]);
    expect(issueList(db, site, { owner: "third-party" }).total).toBe(1);
    expect(issueList(db, site, { owner: "third-party" }).rows[0]!.embedded).toHaveLength(1);
  });

  it("says the same while another scan is under way, or was cancelled: the score is the last completed scan's, and so is this", () => {
    const { db, site, scan } = rig();
    const embed: Found = { frame: "www.youtube.com", same: "embed" };
    const own: Found = { check: "aria-allowed-attr", same: "own" };
    scan({ "/both": [embed, own], "/embed": [embed] });
    const before = embeddedTests(db, site);
    expect(before).toMatchObject({ failed: 1, withOwn: 1 });
    // The page's own failure is gone, and the other page's embed: neither is in the score until a scan ends.
    const under = scan({ "/both": [embed], "/embed": [own] }, null);
    expect(embeddedTests(db, site)).toEqual(before);
    finishScan(db, under, "cancelled");
    expect(embeddedTests(db, site)).toEqual(before);
    scan({ "/both": [embed], "/embed": [own] });
    expect(embeddedTests(db, site)).toMatchObject({ failed: 1, withOwn: 0 });
  });

  it("needs a note to pass a question inside somebody else's content, one at a time, and none for the site's own", () => {
    const { db, site, scan } = rig();
    const asked = (check: string, frame?: string): Found => ({ check, outcome: "needsReview", criteria: ["2.4.7"], ...(frame ? { frame } : {}) });
    scan({ "/a": [asked("focus-visible", "www.youtube.com"), asked("focus-visible"), asked("empty-heading", "forms.one.test")] });
    const rows = reviewList(db, site, {}).rows;
    const of = (path: (r: (typeof rows)[number]) => boolean) => rows.find(path)!;
    const [theirs, own, framed] = [of((r) => r.thirdParty !== null), of((r) => r.nodePath !== null), of((r) => r.check === "empty-heading")];
    expect([theirs.thirdParty, own.thirdParty, framed.thirdParty]).toEqual(["YouTube", null, null]);
    for (const note of [null, "  "]) expect(() => setVerdict(db, theirs.id, "pass", "ada@example.org", note)).toThrow("A note is required");
    expect(setVerdict(db, theirs.id, "pass", "ada@example.org", "The supplier wrote that this is right.").items).toBe(1);
    expect(setVerdict(db, own.id, "pass", "ada@example.org").items).toBe(1);
    expect(setVerdict(db, framed.id, "pass", "ada@example.org").items).toBe(1);
  });

  it("is in no pass for many at once", () => {
    const { db, site, scan } = rig();
    const contrast = (frame?: string): Found => ({ check: "color-contrast", outcome: "needsReview", criteria: ["1.4.3"], ...(frame ? { frame } : {}) });
    scan({ "/a": [contrast("www.youtube.com"), contrast()] });
    db.prepare("update review_items set measured = '{\"ratio\":7,\"required\":4.5,\"uniform\":true,\"pixels\":900,\"meets\":true}', measured_meets = 1").run();
    expect(measuredEnough(db, site).waiting.items).toBe(1);
    expect(passMeasured(db, site, "ada@example.org")).toBe(1);
    expect(reviewList(db, site, { verdict: "unreviewed" }).rows.map((r) => r.thirdParty)).toEqual(["YouTube"]);
  });

  it("keeps what waited in embedded content known until a scan that no longer finds it is completed", () => {
    const { db, site, scan } = rig();
    const asked = (same: string): Found => ({ frame: "www.youtube.com", outcome: "needsReview", same });
    const items = () => (db.prepare("select count(*) as n from review_items where site_id = ?").get(site) as { n: number }).n;
    scan({ "/a": [asked("a")], "/b": [asked("b")] });
    expect(embeddedTests(db, site).waiting).toBe(2);
    const under = scan({ "/a": [] }, null);
    expect(embeddedTests(db, site).waiting).toBe(2);
    finishScan(db, under, "cancelled");
    // Another page's scan says nothing of this one.
    scan({ "/b": [asked("b")] });
    expect(embeddedTests(db, site).waiting).toBe(2);
    scan({ "/a": [] });
    expect(embeddedTests(db, site).waiting).toBe(1);
    expect(items()).toBe(1);
  });

  it("never calls the site's own content a third party's, though it is in a frame no engine can place", () => {
    const { db, site, scan } = rig();
    scan({ "/a": [{ frame: "one.test" }], "/b": [{ frame: "www.one.test" }], "/c": [{ frame: "forms.one.test" }], "/d": [{ frame: "notone.test" }] });
    expect(embeddedTests(db, site)).toEqual({ failed: 1, withOwn: 0, waiting: 0, from: ["notone.test"] });
    expect(issueList(db, site).rows.flatMap((r) => r.embedded.map((e) => e.host))).toEqual(["notone.test"]);
    expect(issueList(db, site, { owner: "third-party" }).total).toBe(1);
    expect(othersReport(db, site, root).sources.map((s) => s.host)).toEqual(["notone.test"]);
  });

  it("gives a score that a person's decision made its place on the summary, and the line ends as the score stands", () => {
    const { db, site, scan } = rig();
    scan({ "/own": [{}] });
    const shown = () => publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }).sites[0]!;
    db.prepare("update score_history set cause = 'review'").run();
    expect(shown().trend.map((p) => p.score)).toEqual([shown().score]);
    db.prepare("update score_history set cause = 'scan', provisional = 1").run();
    expect(shown().trend.at(-1)!.provisional).toBe(shown().provisional);
  });

  it("finds none where nothing is embedded", () => {
    const { db, site, scan } = rig();
    scan({ "/own": [{}] });
    expect(embeddedTests(db, site)).toEqual({ failed: 0, withOwn: 0, waiting: 0, from: [] });
  });
});
