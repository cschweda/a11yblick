import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { readContentPicture, saveContentPicture, tidyShots, verifyElsewhere, claimElsewhere, contentAt, elsewhereList, exportOthers, finishScan, issueList, keepElsewhere, openDb, othersLetter, publicSummary, recordFormula, siteScore, siteSummaries, startScan, storePage, testElsewhereAgain, upsertSite } from "../src/index.ts";

// Third-party content that a site links to or shows, such as a story map (design
// §10.9): tested when it is shown on a page, listed apart, and for a person to
// fix or pass with a note before the site can show 100.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const STORY = "https://storymaps.arcgis.com/stories/8607e513363e49f5b02a6e7d8a82432a";
const VIDEO = "https://www.youtube.com/watch?v=abcdefghijk";
const OLD = new Date("2027-01-20T00:00:00Z");

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (pages: Record<string, { links?: string[]; hiddenLinks?: string[]; embeds?: string[]; status?: string }>, end: "completed" | null = "completed") => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, { status, ...page }] of Object.entries(pages))
      storePage(db, site, scanId, { url: `https://one.test${path}`, status: status ?? "scanned", statusReason: null, httpStatus: 200, title: `Page ${path}`, timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], links: [], score: { criteria: [{ criterion: "4.1.2", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 }, ...page } as never, { map: loadRuleMap(), versionsChanged: false });
    if (end) finishScan(db, scanId, end);
    return scanId;
  };
  return { db, site, scan };
}
const tested = (failed: number, over: Record<string, unknown> = {}) => ({ page: { status: "scanned", statusReason: null, title: "Introduction to R3", findings: [
  ...Array.from({ length: failed }, () => ({ check: "form-label", criteria: ["4.1.2"], scored: true, outcome: "failed", rules: [{ engine: "axe", ruleId: "label", outcome: "failed", message: "No label" }] })),
  { check: "color-contrast", criteria: ["1.4.3"], scored: true, outcome: "needsReview", rules: [] },
  { check: "empty-heading", criteria: [], scored: false, outcome: "failed", rules: [] },
], ...over } }) as never;

/** The parts of a Word file, by name; pictures left out. */
function wordParts(file: Buffer): Record<string, string> {
  const end = file.length - 22;
  const out: Record<string, string> = {};
  for (let i = 0, at = file.readUInt32LE(end + 16); i < file.readUInt16LE(end + 10); i++) {
    const name = file.toString("utf8", at + 46, at + 46 + file.readUInt16LE(at + 28));
    const from = file.readUInt32LE(at + 42) + 30 + Buffer.byteLength(name);
    if (!name.endsWith(".jpg")) out[name] = inflateRawSync(file.subarray(from, from + file.readUInt32LE(at + 20))).toString();
    at += 46 + Buffer.byteLength(name);
  }
  return out;
}
/** What a Word file says. */
const documentText = (file: Buffer) => wordParts(file)["word/document.xml"]!.replace(/<\/w:p>/g, "\n").replace(/<w:[^>]*>|<\/w:[^>]*>/g, "");

describe("the address of content on another service", () => {
  it("knows one item of content however it is linked or embedded", () => {
    for (const same of [`${STORY}?header&cover=false`, `${STORY}/`, `${STORY}#part`, STORY.replace("https", "http")]) expect(contentAt(same)?.url, same).toBe(STORY);
    for (const same of ["https://youtu.be/abcdefghijk?t=4", "https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1", "https://m.youtube.com/watch?v=abcdefghijk&list=x"]) expect(contentAt(same)?.url, same).toBe(VIDEO);
    expect(contentAt(STORY)).toMatchObject({ host: "storymaps.arcgis.com", kind: "Story map", name: "ArcGIS" });
  });

  it("keeps nothing of an address but what says which content it is", () => {
    expect(contentAt("https://ada:pw@acme.maps.arcgis.com/apps/webappviewer/index.html?id=abc123&token=secret&email=ada@example.org")!.url).toBe("https://acme.maps.arcgis.com/apps/webappviewer/index.html?id=abc123");
  });

  it("leaves out what is no content: profiles, front pages, look-alikes and other websites", () => {
    for (const no of ["https://www.youtube.com/@agency", "https://www.youtube.com/embed/videoseries?list=x", "https://storymaps.arcgis.com/", "https://www.arcgis.com/home", "https://storymaps.arcgis.com.evil.test/stories/8607e513363e49f5b02a6e7d8a82432a", "https://example.org/stories/8607e513363e49f5b02a6e7d8a82432a", "javascript:alert(1)", "not an address"]) expect(contentAt(no), no).toBeNull();
  });
});

describe("content published elsewhere", () => {
  it("is listed once, with every page that links to it or shows it, and goes when no page does", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY, "https://example.org/"] }, "/b": { embeds: [`${STORY}?cover=false`] }, "/c": { links: [VIDEO], hiddenLinks: [VIDEO] } });
    expect(elsewhereList(db, site).map((c) => [c.url, c.testable, c.testedAt, c.pages.map((p) => [p.url, p.how])])).toEqual([[STORY, true, null, [["https://one.test/a", "link"], ["https://one.test/b", "embed"]]]]);
    // A page that could not be read takes nothing away.
    scan({ "/a": { status: "failed" }, "/b": {} });
    expect(elsewhereList(db, site)[0]!.pages.map((p) => p.url)).toEqual(["https://one.test/a"]);
    scan({ "/a": {} });
    expect(elsewhereList(db, site)).toEqual([]);
    expect(claimElsewhere(db, OLD)).toBeNull();
  });

  it("is tested at its own address, again after a week, and what fails is kept with its date", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [STORY] } });
    const at = new Date("2027-01-01T00:00:00Z");
    const item = claimElsewhere(db, at)!;
    expect(item.url).toBe(STORY);
    expect(claimElsewhere(db, at)).toBeNull();
    keepElsewhere(db, item, tested(2), at);
    expect(elsewhereList(db, site)[0]).toMatchObject({ title: "Introduction to R3", testedAt: at.toISOString(), problem: null, elements: 2, waiting: 1, failures: [{ check: "form-label", elements: 2, criteria: [{ id: "4.1.2" }], said: ["No label"] }] });
    expect(claimElsewhere(db, new Date("2027-01-07T00:00:00Z"))).toBeNull();
    expect(claimElsewhere(db, new Date("2027-01-09T00:00:00Z"))!.id).toBe(item.id);
  });

  it("does not forget what failed when a later test could not be made, and says so", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [STORY] } });
    const item = claimElsewhere(db, new Date("2027-01-01T00:00:00Z"))!;
    keepElsewhere(db, item, tested(2), new Date("2027-01-01T00:00:00Z"));
    keepElsewhere(db, item, tested(0, { status: "blocked", statusReason: "a challenge page" }), OLD);
    expect(elsewhereList(db, site)[0]).toMatchObject({ elements: 2, testedAt: "2027-01-01T00:00:00.000Z", problem: "a challenge page" });
    keepElsewhere(db, item, { error: "robots.txt" }, OLD);
    expect(elsewhereList(db, site)[0]).toMatchObject({ elements: 2, problem: "robots.txt" });
  });

  it("tests only what a page shows: what is only linked is opened for its title and picture, and needs a person", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY] } });
    const linked = claimElsewhere(db, new Date("2027-01-01T00:00:00Z"))!;
    expect(linked).toMatchObject({ url: STORY, test: false });
    keepElsewhere(db, linked, tested(3));
    const cell = () => siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere;
    expect(cell()).toMatchObject({ waiting: 1, failing: 0, notScanned: 1, clear: 0, first: [{ url: STORY, name: "Introduction to R3", kind: "Story map", service: "ArcGIS", result: "not scanned", elements: 0, how: "link" }] });
    // Shown on a page from now on: nothing kept from before is taken for a result.
    scan({ "/a": { links: [STORY] }, "/b": { embeds: [STORY] } });
    expect(elsewhereList(db, site)[0]).toMatchObject({ testable: true, testedAt: null, needsPerson: true });
    testElsewhereAgain(db, site, linked.id);
    const shown = claimElsewhere(db, new Date("2027-01-01T01:00:00Z"))!;
    expect(shown.test).toBe(true);
    keepElsewhere(db, shown, tested(3));
    expect(cell()).toMatchObject({ waiting: 1, failing: 1, notScanned: 0, first: [{ result: "fails", elements: 3, how: "both" }] });
    expect(() => testElsewhereAgain(db, site + 1, linked.id)).toThrow("There is no such content");
  });

  it("leaves nothing to do for what is shown on a page when the test found nothing and asked nothing", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [STORY] } });
    const item = claimElsewhere(db, OLD)!;
    keepElsewhere(db, item, tested(0));
    expect(elsewhereList(db, site)[0]).toMatchObject({ needsPerson: true, waiting: 1 });
    keepElsewhere(db, item, tested(0, { findings: [] }));
    expect(elsewhereList(db, site)[0]).toMatchObject({ needsPerson: false, elements: 0 });
    expect(siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere).toMatchObject({ waiting: 0, clear: 1, first: [] });
  });

  it("keeps the site's score from 100 until a person passes it, and each change is in the score's history", () => {
    const { db, site, scan } = rig();
    const now = () => { const { score, held } = siteScore(db, site); return [score, held]; };
    const last = () => (({ score, note }) => [score, note])(db.prepare("select score, note from score_history where site_id = ? order by id desc limit 1").get(site) as { score: number; note: string | null });
    scan({ "/a": {} });
    expect(now()).toEqual([100, null]);
    // A scan under way, or cancelled, moves nothing, though the list has the link already.
    const under = scan({ "/a": { links: [VIDEO] } }, null);
    expect(elsewhereList(db, site)).toHaveLength(1);
    expect(now()).toEqual([100, null]);
    finishScan(db, under, "cancelled");
    expect(now()).toEqual([100, null]);
    scan({ "/a": { links: [VIDEO] } });
    expect(now()).toEqual([99.9, "third"]);
    const { id } = elsewhereList(db, site)[0]!;
    verifyElsewhere(db, site, id, "Ada Lovelace said to approve this.", "bo@example.org");
    expect(now()).toEqual([100, null]);
    expect(last()).toEqual([100, "third-party content was passed by hand"]);
    // Passed once, it is not asked about again by a later scan.
    scan({ "/a": { links: [VIDEO] } });
    expect(now()).toEqual([100, null]);
    verifyElsewhere(db, site, id, null, "bo@example.org");
    expect(last()).toEqual([99.9, "a pass of third-party content was taken back"]);
    // Shown on a page, and the test finds nothing: 100 with no person.
    scan({ "/a": { embeds: [STORY] } });
    expect(now()).toEqual([99.9, "third"]);
    keepElsewhere(db, claimElsewhere(db, OLD)!, tested(0, { findings: [] }));
    expect(now()).toEqual([100, null]);
    expect(last()).toEqual([100, "third-party content shown on the site was tested"]);
  });

  it("promises no 100 for a repair while such content still needs a person", () => {
    const { db, site, scan } = rig();
    const failing = { findings: [{ check: "form-label", criteria: ["4.1.2"], scored: true, kind: null, foundBy: ["axe"], fingerprint: "f1", nodePath: "/p[1]", snippet: null, outcome: "failed", label: "axe-only", rules: [{ engine: "axe", ruleId: "label", outcome: "failed", message: "No label" }] }], score: { criteria: [{ criterion: "4.1.2", outcome: "failed" }], passed: 0, failed: 1, needsReview: 0, notApplicable: 0 } };
    scan({ "/a": { links: [VIDEO], ...failing }, "/b": {} } as never);
    const promised = () => { const { rows } = issueList(db, site, {}); return Math.round((siteScore(db, site).score! + rows[0]!.pointsAlone) * 10) / 10; };
    expect(siteScore(db, site).score).toBe(50);
    expect(promised()).toBe(99.9);
    verifyElsewhere(db, site, elsewhereList(db, site)[0]!.id, "Ada Lovelace said to approve this.", "bo@example.org");
    expect(promised()).toBe(100);
  });

  it("says in the history of a site at 100 that the rule was added, once", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [VIDEO] } });
    // As it stood under the version before.
    db.prepare("update score_history set score = 100 where site_id = ?").run(site);
    const entries = () => (db.prepare("select note from score_history where site_id = ? order by id").all(site) as { note: string | null }[]).map((r) => r.note);
    db.prepare("update score_history set formula_version = (select value from (select ? as value))").run(FORMULA_VERSION);
    recordFormula(db);
    recordFormula(db);
    expect(entries().filter((n) => n?.startsWith("A case was added to the rule, and the site did not change."))).toHaveLength(1);
  });

  it("is named by its kind and its own number when its title is only the name of the service", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [VIDEO], embeds: [VIDEO] } });
    keepElsewhere(db, elsewhereList(db, site)[0]!, tested(4, { title: "YouTube" }));
    const id = new URL(VIDEO).searchParams.get("v");
    expect(siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere.first).toMatchObject([{ name: `Video on YouTube (${id})`, how: "both" }]);
  });

  it("is listed and named although it could not be scanned, after what fails, and said to need a manual check", () => {
    const { db, site, scan } = rig();
    const [talk, ...others] = ["aaaa", "bbbb", "cccc"].map((v) => `https://docs.google.com/forms/d/${v}/viewform`);
    scan({ "/a": { embeds: [STORY, talk!, ...others] } });
    const item = (url: string) => elsewhereList(db, site).find((c) => c.url === url)!;
    keepElsewhere(db, item(talk!), tested(2, { title: "A talk" }));
    keepElsewhere(db, item(others[0]!), tested(0, { title: "Another talk" }));
    keepElsewhere(db, item(STORY), { error: "timed out after 600 seconds" });
    const card = siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere;
    expect(card).toMatchObject({ waiting: 4, passed: 0, failing: 1, notScanned: 2 });
    expect(card.first.map((c) => c.result)).toEqual(["fails", "not scanned", "not scanned"]);
    const csv = [...exportOthers(db, [site], "/nowhere").lines].join("");
    expect(csv).toContain("could not be tested, needs a person to check it (timed out after 600 seconds)");
    expect(csv).toContain("not tested yet, needs a person to check it");
    // Where it is on the site comes first, and then the content.
    expect(csv).toContain("site,site address,page URL,page title,address of content published elsewhere,type of content");
    expect(csv).toMatch(new RegExp(`https://one\\.test/a,[^,]*,${STORY.replaceAll(".", "\\.")},Story map`));
    const words = (content?: number) => documentText(othersLetter(db, site, "/nowhere", { timeZone: "America/Chicago", content })!.data);
    for (const text of [words(), words(item(STORY).id)]) {
      expect(text).toContain("Content that needs a manual check");
      expect(text).toContain("could not be completed (timed out after 600 seconds)");
      expect(text).toContain("https://one.test/a");
      expect(text.indexOf("On this website, from 1 page")).toBeLessThan(text.indexOf("Address of the content"));
    }
    expect(words(item(STORY).id)).not.toContain("What can be done");
    expect(words()).toMatch(/How to check this content[\s\S]*Esri[\s\S]*Siteimprove Accessibility Checker[\s\S]*What to send back/);
  });

  it("is settled once a person passes it with a note: not tested, counted or flagged again, and on the record", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [STORY], links: [VIDEO] } });
    const item = (url: string) => elsewhereList(db, site).find((c) => c.url === url)!;
    keepElsewhere(db, item(STORY), tested(3));
    const pass = (said: string) => verifyElsewhere(db, site, item(STORY).id, said, "ada@example.org");
    for (const said of ["", "  ", "ok", "x".repeat(5_001)]) expect(() => pass(said)).toThrow();
    expect(item(STORY).verified).toBeNull();
    const score = JSON.stringify(siteSummaries(db, null)[0]!.score);
    pass("maker@example.org wrote: I checked it with NVDA. It meets WCAG 2.1 A and AA.");
    expect(item(STORY).verified).toMatchObject({ by: "ada@example.org", said: expect.stringContaining("NVDA") });
    expect(siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere).toMatchObject({ waiting: 1, passed: 1, failing: 0, first: [{ url: VIDEO }] });
    expect(JSON.stringify(siteSummaries(db, null)[0]!.score)).toBe(score);
    expect(claimElsewhere(db, OLD)!.url).toBe(VIDEO);
    expect(claimElsewhere(db, OLD)).toBeNull();
    // A later scan of the site finds the link again, and leaves the pass as it is.
    scan({ "/a": { embeds: [STORY], links: [VIDEO] } });
    expect(item(STORY).verified).not.toBeNull();
    const letter = documentText(othersLetter(db, site, "/nowhere", { timeZone: "America/Chicago" })!.data);
    expect(letter).toContain("Content a person has passed");
    expect(letter).not.toMatch(/maker@example\.org|NVDA\. It meets/);
    const open = JSON.stringify(publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }));
    expect(open).toContain('"elsewhere":{"items":2,"confirmed":1,"tested":0,"failing":0}');
    expect(open).not.toMatch(/maker@example|NVDA/);
    verifyElsewhere(db, site, item(STORY).id, null, "ada@example.org");
    expect(claimElsewhere(db, new Date("2027-03-01T00:00:00Z"))!.url).toBe(STORY);
  });

  it("has a picture in the report, kept with the site and only while the item is there", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY] } });
    const root = mkdtempSync(join(tmpdir(), "content-"));
    const [one] = elsewhereList(db, site);
    // The head of a JPEG of 1280 by 900, which is all the report reads of it.
    const jpeg = Buffer.from("ffd8ffe000040000ffc0000b080384050001011100ffd9", "hex");
    const letter = () => othersLetter(db, site, root, { timeZone: "America/Chicago" })!.data;
    expect(documentText(letter())).toContain("There is no picture of it.");
    saveContentPicture(db, root, one!.id, jpeg);
    expect(readContentPicture(db, root, site, one!.id)).toEqual(jpeg);
    expect(readContentPicture(db, root, site + 1, one!.id)).toBeNull();
    expect(documentText(letter())).toContain("The top of it, as it looked on");
    expect(letter().includes("word/media/picture1.jpg")).toBe(true);
    expect(tidyShots(db, root)).toBe(0);
    db.exec("delete from elsewhere");
    expect(tidyShots(db, root)).toBe(1);
    rmSync(root, { recursive: true });
  });

  it("gives no automated result for content inside its supplier's own page, such as a video: other websites are not scanned", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [VIDEO] } });
    // Also one that was tested before this was decided: 336 elements of YouTube's own page.
    keepElsewhere(db, elsewhereList(db, site)[0]!, tested(336, { title: "A talk" }));
    const video = elsewhereList(db, site)[0]!;
    expect(video).toMatchObject({ title: "A talk", kind: "Video", inside: true, elements: 0, failures: [], waiting: 0, testedAt: null, problem: null });
    expect(siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere).toMatchObject({ waiting: 1, failing: 0, notScanned: 1, first: [{ result: "not scanned", elements: 0 }] });
    expect(publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }).sites[0]!.elsewhere).toEqual({ items: 1, confirmed: 0, tested: 0, failing: 0 });
    const csv = [...exportOthers(db, [site], "/nowhere").lines].join("");
    expect(csv).toContain("not tested: other websites are not scanned, and this is inside a page of YouTube. It needs a person to check it, above all its captions");
    expect(csv).not.toContain("336");
    const words = documentText(othersLetter(db, site, "/nowhere", { timeZone: "America/Chicago" })!.data);
    expect(words).toContain("Content that needs a manual check");
    for (const [url, inside] of [["https://vimeo.com/123456", true], ["https://docs.google.com/document/d/a/edit", true], ["https://docs.google.com/forms/d/a/viewform", false], ["https://issuu.com/a/docs/b", true], [STORY, false]] as const) expect(contentAt(url)!.inside, url).toBe(inside);
    expect(words).toContain("not made. A person has to check the video, above all its captions.");
    expect(words).not.toContain("336");
  });

  it("is reported in a Word file that people who use assistive technology can read", () => {
    const { db, site, scan } = rig();
    const videos = ["aaaaaaaaaaa", "bbbbbbbbbbb"].map((v) => `https://www.youtube.com/watch?v=${v}`);
    scan({ "/a": { embeds: [STORY], links: videos } });
    const root = mkdtempSync(join(tmpdir(), "content-"));
    const item = (url: string) => elsewhereList(db, site).find((c) => c.url === url)!;
    for (const c of elsewhereList(db, site)) saveContentPicture(db, root, c.id, Buffer.from("ffd8ffe000040000ffc0000b080384050001011100ffd9", "hex"));
    keepElsewhere(db, item(STORY), tested(2));
    verifyElsewhere(db, site, item(videos[0]!).id, "Checked by Ada.", "bo@example.org");
    const part = wordParts(othersLetter(db, site, root, { timeZone: "America/Chicago" })!.data);
    rmSync(root, { recursive: true });
    const body = part["word/document.xml"]!;
    // A title and a language (2.4.2, 3.1.1).
    expect(part["docProps/core.xml"]).toMatch(/<dc:title>[^<]+<.*<dc:language>en-US</);
    expect(part["word/styles.xml"]).toContain('<w:lang w:val="en-US"/>');
    // One first heading, no level left out, none empty (1.3.1, 2.4.6).
    const headings = [...body.matchAll(/<w:pStyle w:val="Heading(\d)"\/>.*?<w:t [^>]*>([^<]*)</g)].map((m) => [Number(m[1]), m[2]!.trim()] as const);
    expect(headings.length).toBeGreaterThan(8);
    expect(headings.filter(([level]) => level === 1)).toHaveLength(1);
    headings.forEach(([level, words], n) => expect(words !== "" && level <= (headings[n - 1]?.[0] ?? 0) + 1, words).toBe(true));
    // Every picture is described, and in line with the text (1.1.1, 1.3.2).
    const pictures = [...body.matchAll(/<wp:docPr [^>]*>/g)].map((m) => m[0]);
    expect(pictures).toHaveLength(2);
    for (const p of pictures) expect(p).toMatch(/descr="Picture of the top of “[^"]+”/);
    expect(body).not.toContain("wp:anchor");
    // Every table has a row of headings, and no merged cells (1.3.1).
    const tables = body.split("<w:tbl>").slice(1);
    expect(tables).toHaveLength(2);
    for (const t of tables) expect(t.slice(0, t.indexOf("</w:tr>"))).toContain("<w:tblHeader/>");
    expect(body).not.toMatch(/gridSpan|vMerge/);
    // Lists are lists; what is done in order is numbered, each list from 1.
    expect([...new Set([...body.matchAll(/<w:numId w:val="(\d)"/g)].map((m) => m[1]))].sort()).toEqual(["1", "2", "3"]);
    expect(part["word/numbering.xml"]!.match(/startOverride w:val="1"/g)).toHaveLength(2);
    // Every link says something (2.4.4), and Word's own checker can be used.
    for (const [, inner] of body.matchAll(/<w:hyperlink [^>]*>(.*?)<\/w:hyperlink>/g)) expect(inner!.replace(/<[^>]*>/g, "").trim()).not.toBe("");
    expect(part["word/settings.xml"]).toMatch(/compatibilityMode"[^>]*w:val="15"/);
  });

  it("is in no figure of the score, and only counts of it are public", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [STORY] } });
    const score = () => siteSummaries(db, null)[0]!.score;
    const shown = () => JSON.stringify(publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }));
    const counts = () => publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }).sites[0]!.elsewhere;
    const before = [JSON.stringify(score()), shown()];
    expect(counts()).toEqual({ items: 1, confirmed: 0, tested: 0, failing: 0 });
    keepElsewhere(db, claimElsewhere(db)!, tested(9));
    expect(counts()).toEqual({ items: 1, confirmed: 0, tested: 1, failing: 1 });
    expect([JSON.stringify(score()), shown().replace('"tested":1,"failing":1', '"tested":0,"failing":0')]).toEqual(before);
    expect(shown()).not.toMatch(/arcgis|Introduction to R3/);
  });

  it("is in the CSV and in the Word report, all of it or one item, and says what is left to do", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { embeds: [STORY] }, "/b": { links: [VIDEO] } });
    const story = elsewhereList(db, site).find((c) => c.url === STORY);
    keepElsewhere(db, story!, tested(2));
    const csv = [...exportOthers(db, [site], "/nowhere").lines].join("");
    expect(csv).toContain(STORY);
    expect(csv).toMatch(/https:\/\/one\.test\/a.*Introduction to R3.*no/);
    const options = { timeZone: "America/Chicago" };
    expect(othersLetter(db, site, "/nowhere", options)!.data.length).toBeGreaterThan(1000);
    expect(othersLetter(db, site, "/nowhere", { ...options, content: story!.id })!.filename).toContain("introduction-to-r3");
  });
});
