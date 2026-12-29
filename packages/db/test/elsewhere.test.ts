import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { readContentPicture, saveContentPicture, tidyShots, verifyElsewhere, claimElsewhere, contentAt, decideElsewhere, elsewhereList, exportOthers, finishScan, keepElsewhere, openDb, othersLetter, publicSummary, siteSummaries, startScan, storePage, testElsewhereAgain, upsertSite } from "../src/index.ts";

// Content published for a site on another service, such as a story map: tested
// at its own address, listed apart, never in the score (design §10.9).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const STORY = "https://storymaps.arcgis.com/stories/8607e513363e49f5b02a6e7d8a82432a";
const VIDEO = "https://www.youtube.com/watch?v=abcdefghijk";
const OLD = new Date("2027-01-20T00:00:00Z");

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (pages: Record<string, { links?: string[]; hiddenLinks?: string[]; embeds?: string[]; status?: string }>) => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, { status, ...page }] of Object.entries(pages))
      storePage(db, site, scanId, { url: `https://one.test${path}`, status: status ?? "scanned", statusReason: null, httpStatus: 200, title: `Page ${path}`, timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], links: [], ...page, score: { criteria: [{ criterion: "4.1.2", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scanId, "completed");
  };
  return { db, site, scan };
}
const tested = (failed: number, over: Record<string, unknown> = {}) => ({ page: { status: "scanned", statusReason: null, title: "Introduction to R3", findings: [
  ...Array.from({ length: failed }, () => ({ check: "form-label", criteria: ["4.1.2"], scored: true, outcome: "failed", rules: [{ engine: "axe", ruleId: "label", outcome: "failed", message: "No label" }] })),
  { check: "color-contrast", criteria: ["1.4.3"], scored: true, outcome: "needsReview", rules: [] },
  { check: "empty-heading", criteria: [], scored: false, outcome: "failed", rules: [] },
], ...over } }) as never;

/** What a Word file says, and the addresses it links to. */
function documentText(file: Buffer): string {
  const end = file.length - 22;
  let out = "";
  for (let i = 0, at = file.readUInt32LE(end + 16); i < file.readUInt16LE(end + 10); i++) {
    const name = file.toString("utf8", at + 46, at + 46 + file.readUInt16LE(at + 28));
    const from = file.readUInt32LE(at + 42) + 30 + Buffer.byteLength(name);
    if (/document\.xml/.test(name)) out += inflateRawSync(file.subarray(from, from + file.readUInt32LE(at + 20))).toString().replace(/<\/w:p>/g, "\n").replace(/<w:[^>]*>|<\/w:[^>]*>/g, "");
    at += 46 + Buffer.byteLength(name);
  }
  return out;
}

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
    expect(elsewhereList(db, site).map((c) => [c.url, c.ours, c.testedAt, c.pages.map((p) => [p.url, p.how])])).toEqual([[STORY, null, null, [["https://one.test/a", "link"], ["https://one.test/b", "embed"]]]]);
    // A page that could not be read takes nothing away.
    scan({ "/a": { status: "failed" }, "/b": {} });
    expect(elsewhereList(db, site)[0]!.pages.map((p) => p.url)).toEqual(["https://one.test/a"]);
    scan({ "/a": {} });
    expect(elsewhereList(db, site)).toEqual([]);
    expect(claimElsewhere(db, OLD)).toBeNull();
  });

  it("is tested at its own address, again after a week, and what fails is kept with its date", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY] } });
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
    scan({ "/a": { links: [STORY] } });
    const item = claimElsewhere(db, new Date("2027-01-01T00:00:00Z"))!;
    keepElsewhere(db, item, tested(2), new Date("2027-01-01T00:00:00Z"));
    keepElsewhere(db, item, tested(0, { status: "blocked", statusReason: "a challenge page" }), OLD);
    expect(elsewhereList(db, site)[0]).toMatchObject({ elements: 2, testedAt: "2027-01-01T00:00:00.000Z", problem: "a challenge page" });
    keepElsewhere(db, item, { error: "robots.txt" }, OLD);
    expect(elsewhereList(db, site)[0]).toMatchObject({ elements: 2, problem: "robots.txt" });
  });

  it("is not tested any more, nor counted, once a person says it is not the organization's; what is comes first", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY, VIDEO] } });
    const [story, video] = [STORY, VIDEO].map((url) => elsewhereList(db, site).find((c) => c.url === url)!);
    decideElsewhere(db, site, video!.id, true, "ada@example.org");
    expect(claimElsewhere(db, new Date("2027-01-01T00:00:00Z"))!.url).toBe(VIDEO);
    keepElsewhere(db, story!, tested(3));
    const cell = () => siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere;
    expect(cell()).toMatchObject({ waiting: 2, failing: 1, notScanned: 1, first: [{ id: story!.id, url: STORY, name: "Introduction to R3", kind: "Story map", service: "ArcGIS", result: "fails", elements: 3, how: "link" }, { result: "not scanned" }] });
    decideElsewhere(db, site, story!.id, false, "ada@example.org");
    expect(cell()).toMatchObject({ waiting: 1, failing: 0, notScanned: 1 });
    expect(elsewhereList(db, site).find((c) => c.id === story!.id)).toMatchObject({ ours: false, decidedBy: "ada@example.org" });
    testElsewhereAgain(db, site, video!.id);
    expect(claimElsewhere(db, new Date("2027-01-01T01:00:00Z"))!.url).toBe(VIDEO);
    expect(claimElsewhere(db, OLD)!.url).toBe(VIDEO);
    expect(() => decideElsewhere(db, site + 1, story!.id, true, "x")).toThrow("There is no such content");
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
    const others = ["bbbbbbbbbbb", "ccccccccccc"].map((v) => `https://www.youtube.com/watch?v=${v}`);
    scan({ "/a": { links: [STORY, VIDEO, ...others] } });
    const item = (url: string) => elsewhereList(db, site).find((c) => c.url === url)!;
    keepElsewhere(db, item(VIDEO), tested(2, { title: "A talk" }));
    keepElsewhere(db, item(others[0]!), tested(0, { title: "Another talk" }));
    keepElsewhere(db, item(STORY), { error: "timed out after 600 seconds" });
    const card = siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere;
    expect(card).toMatchObject({ waiting: 4, passed: 0, failing: 1, notScanned: 2 });
    expect(card.first.map((c) => c.result)).toEqual(["fails", "not scanned", "not scanned"]);
    const csv = [...exportOthers(db, [site], "/nowhere").lines].join("");
    expect(csv).toContain("could not be scanned, needs a manual check (timed out after 600 seconds)");
    expect(csv).toContain("not scanned yet, needs a manual check");
    const words = (content?: number) => documentText(othersLetter(db, site, "/nowhere", { timeZone: "America/Chicago", content })!.data);
    for (const text of [words(), words(item(STORY).id)]) {
      expect(text).toContain("Content that needs a manual check");
      expect(text).toContain("could not be completed (timed out after 600 seconds)");
      expect(text).toContain("https://one.test/a");
    }
    expect(words(item(STORY).id)).not.toContain("What can be done");
    expect(words()).toMatch(/How to check this content[\s\S]*Esri[\s\S]*Siteimprove Accessibility Checker[\s\S]*What to send back/);
  });

  it("is settled once a person passes it on its author's word: not tested, counted or flagged again, and on the record", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY, VIDEO] } });
    const item = (url: string) => elsewhereList(db, site).find((c) => c.url === url)!;
    keepElsewhere(db, item(STORY), tested(3));
    const pass = (author: string, said: string) => verifyElsewhere(db, site, item(STORY).id, { author, said }, "ada@example.org");
    for (const [author, said] of [["", "It meets A and AA"], ["not an address", "It meets A and AA"], ["maker@example.org", "  "], ["maker@example.org", "x".repeat(5_001)]]) expect(() => pass(author!, said!)).toThrow();
    expect(item(STORY).verified).toBeNull();
    const score = JSON.stringify(siteSummaries(db, null)[0]!.score);
    pass("maker@example.org", "I checked it with NVDA. It meets WCAG 2.1 A and AA.");
    expect(item(STORY).verified).toMatchObject({ author: "maker@example.org", by: "ada@example.org", said: expect.stringContaining("NVDA") });
    expect(siteSummaries(db, null)[0]!.failing.thirdParty.elsewhere).toMatchObject({ waiting: 1, passed: 1, failing: 0, first: [{ url: VIDEO }] });
    expect(JSON.stringify(siteSummaries(db, null)[0]!.score)).toBe(score);
    expect(claimElsewhere(db, OLD)!.url).toBe(VIDEO);
    expect(claimElsewhere(db, OLD)).toBeNull();
    // A later scan of the site finds the link again, and leaves the pass as it is.
    scan({ "/a": { links: [STORY, VIDEO] } });
    expect(item(STORY).verified).not.toBeNull();
    const letter = documentText(othersLetter(db, site, "/nowhere", { timeZone: "America/Chicago" })!.data);
    expect(letter).toContain("Content its author has confirmed");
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

  it("never moves the score, and only counts of it are public", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY] } });
    const score = () => siteSummaries(db, null)[0]!.score;
    const shown = () => JSON.stringify(publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }));
    const counts = () => publicSummary(db, { owner: "", contactName: "", contactEmail: "", siteIds: [site] }).sites[0]!.elsewhere;
    const before = [JSON.stringify(score()), shown()];
    expect(counts()).toEqual({ items: 1, confirmed: 0, tested: 0, failing: 0 });
    keepElsewhere(db, claimElsewhere(db)!, tested(9));
    expect(counts()).toEqual({ items: 1, confirmed: 0, tested: 1, failing: 1 });
    expect([JSON.stringify(score()), shown().replace('"tested":1,"failing":1', '"tested":0,"failing":0')]).toEqual(before);
    expect(shown()).not.toMatch(/arcgis|Introduction to R3/);
    decideElsewhere(db, site, elsewhereList(db, site)[0]!.id, false, "ada@example.org");
    expect(counts()).toEqual({ items: 0, confirmed: 0, tested: 0, failing: 0 });
    decideElsewhere(db, site, elsewhereList(db, site)[0]!.id, null, "ada@example.org");
    expect(elsewhereList(db, site)[0]!.elements).toBe(9);
  });

  it("is in the CSV and in the Word report, all of it or one item, and says it is not in the score", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { links: [STORY] }, "/b": { links: [VIDEO] } });
    const [story, video] = [STORY, VIDEO].map((url) => elsewhereList(db, site).find((c) => c.url === url)!);
    keepElsewhere(db, story!, tested(2));
    const csv = [...exportOthers(db, [site], "/nowhere").lines].join("");
    expect(csv).toContain(STORY);
    expect(csv).toMatch(/https:\/\/one\.test\/a.*Introduction to R3.*no/);
    const options = { timeZone: "America/Chicago" };
    expect(othersLetter(db, site, "/nowhere", options)!.data.length).toBeGreaterThan(1000);
    expect(othersLetter(db, site, "/nowhere", { ...options, content: story!.id })!.filename).toContain("introduction-to-r3");
    decideElsewhere(db, site, story!.id, false, "ada@example.org");
    decideElsewhere(db, site, video!.id, false, "ada@example.org");
    expect(othersLetter(db, site, "/nowhere", options)).toBeNull();
  });
});
