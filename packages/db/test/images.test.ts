import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { proofPages, exportImages, finishScan, imagePages, imageReport, imageRows, markIssue, openDb, reviewList, saveShot, setVerdict, siteScore, startScan, storePage, upsertSite } from "../src/index.ts";

// Pages with an image a screen reader may not be able to read (design §5.12).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
interface Found { file?: string; text?: { words: number; missing: number; pdf?: boolean }; /** it could not be read */ missed?: boolean; at?: string }

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (pages: Record<string, { images: Found[]; unread?: number } | "old">) => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, page] of Object.entries(pages)) {
      const images = page === "old" ? [] : page.images;
      const findings = images.map((image, i) => {
        const nodePath = image.at ?? `/img[${i + 1}]`;
        const common = { nodePath, criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: [], fingerprint: `${image.file ? "f" : "t"}-${nodePath}`, snippet: `<img alt="${image.file ?? "A flyer"}">` };
        return image.file ? { ...common, check: "image-alt-file-name", outcome: "failed", label: "own-check" } : { ...common, check: image.missed ? "image-not-read" : "image-of-text", outcome: "needsReview", label: "own-review" };
      });
      const failed = findings.some((f) => f.outcome === "failed");
      storePage(db, site, scanId, {
        url: `https://one.test${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
        score: { criteria: [{ criterion: "1.1.1", outcome: failed ? "failed" : "passed" }], passed: failed ? 0 : 1, failed: failed ? 1 : 0, needsReview: 0, notApplicable: 0 },
        findings,
        ...(page === "old" ? {} : { imageText: { unread: page.unread ?? 0, missed: images.flatMap((image, i) => (image.missed ? [image.at ?? `/img[${i + 1}]`] : [])), asked: images.flatMap((image, i) => (image.text ? [{ nodePath: image.at ?? `/img[${i + 1}]`, pdf: false, ...image.text }] : [])) } }),
      } as never, { map: loadRuleMap(), versionsChanged: false });
    }
    finishScan(db, scanId, "completed");
  };
  return { db, site, scan };
}

describe("pages with an image a screen reader may not be able to read", () => {
  it("counts each page once, says which kind, fails only the certain kind, and does not count the other as passed", () => {
    const { db, site, scan } = rig();
    scan({ "/both": { images: [{ file: "Flyer.jpg" }, { text: { words: 60, missing: 50 } }] }, "/name": { images: [{ file: "a.png" }] }, "/text": { images: [{ text: { words: 40, missing: 30, pdf: true } }], unread: 2 }, "/fine": { images: [] } });
    expect(imagePages(db, site)).toMatchObject({ looked: true, pages: 3, of: 4, fileName: 2, text: 2, unread: 2 });
    expect(siteScore(db, site)).toMatchObject({ passed: 1, failed: 2, needsReview: 1 });
    const rows = imageRows(db, site);
    expect(rows.total).toBe(4);
    expect(rows.rows.map((r) => [new URL(r.url).pathname, r.kind])).toEqual([["/both", "file-name"], ["/both", "text"], ["/name", "file-name"], ["/text", "text"]]);
    expect(rows.rows[3]).toMatchObject({ words: 40, missing: 30, pdf: true, verdict: "unreviewed" });
    expect(rows.rows[0]).toMatchObject({ words: null, pdf: false });
  });

  it("counts an image that could not be read until a person has answered for it", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { images: [{ missed: true }] }, "/b": { images: [], unread: 1 } });
    expect(imagePages(db, site)).toMatchObject({ pages: 0, unread: 2, toAnswer: 1 });
    setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ada@example.org");
    expect(imagePages(db, site)).toMatchObject({ unread: 1, toAnswer: 0 });
  });

  it("does not say zero when no scan has looked", () => {
    const { db, site, scan } = rig();
    scan({ "/": "old" });
    expect(imagePages(db, site)).toMatchObject({ looked: false, pages: 0 });
    scan({ "/": { images: [] } });
    expect(imagePages(db, site)).toMatchObject({ looked: true, pages: 0, of: 1 });
  });

  it("lets go of one a person passed or marked false, and of one that is gone from the page", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { images: [{ text: { words: 40, missing: 30 } }] }, "/b": { images: [{ file: "b.png" }] }, "/c": { images: [{ text: { words: 40, missing: 30 }, at: "/img[9]" }] } });
    expect(imagePages(db, site).pages).toBe(3);
    const items = reviewList(db, site).rows;
    setVerdict(db, items.find((r) => r.url.endsWith("/a"))!.id, "pass", "ada@example.org");
    setVerdict(db, items.find((r) => r.url.endsWith("/c"))!.id, "fail", "ada@example.org");
    expect(imagePages(db, site).pages).toBe(2); // judged a failure: still a page to fix
    markIssue(db, (db.prepare("select id from issues").get() as { id: number }).id, "false-positive", "The file is what it shows.", "ada@example.org");
    expect(imagePages(db, site).pages).toBe(1);
    scan({ "/a": { images: [] }, "/b": { images: [] }, "/c": { images: [] } });
    expect(imagePages(db, site).pages).toBe(0);
  });

  it("keeps how the count changed", () => {
    const { db, site, scan } = rig();
    scan({ "/a": "old", "/b": "old" });
    scan({ "/a": { images: [{ file: "a.png" }] }, "/b": { images: [{ file: "b.png" }] } });
    scan({ "/a": { images: [{ file: "a.png" }] }, "/b": { images: [] } });
    expect(imagePages(db, site).history.map((h) => h.pages)).toEqual([2, 1]);
  });

  it("downloads with what to do about each", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { images: [{ file: "Flyer.jpg" }] }, "/t": { images: [{ text: { words: 40, missing: 30, pdf: true } }] } });
    const text = [...exportImages(db, site, new Date("2026-12-24T12:00:00Z")).lines].join("");
    expect(text.split("\r\n")).toHaveLength(4);
    expect(text).toContain("https://one.test/a");
    expect(text).toMatch(/type them on the page as text/i);
    expect(text).toMatch(/links to a PDF/);
  });
});

describe("real pages on the Proof page", () => {
  it("shows a chosen page's own score and the requirements it fails, and nothing found on it", () => {
    const { db, site, scan } = rig();
    scan({ "/bad": { images: [{ file: "Flyer.jpg" }] }, "/good": { images: [] } });
    const shown = proofPages(db, [{ siteId: site, url: "https://one.test/bad" }, { siteId: site, url: "https://one.test/good" }, { siteId: site, url: "https://one.test/never" }, { siteId: site + 1, url: "https://one.test/good" }]);
    expect(shown.map((p) => p.url)).toEqual(["https://one.test/bad", "https://one.test/good"]);
    expect(shown[0]).toMatchObject({ site: "One", scores: { combined: { score: 0, passed: 0, failed: 1 }, alfa: { score: null }, axe: { score: null } }, fails: [{ id: "1.1.1", title: expect.any(String), level: "A" }] });
    expect(shown[1]).toMatchObject({ scores: { combined: { score: 100 } }, fails: [] });
    expect(Object.keys(shown[0]!).sort()).toEqual(["fails", "needsReview", "picture", "scannedAt", "scores", "setAside", "site", "url"]);
    expect(JSON.stringify(shown)).not.toContain("Flyer.jpg");
  });
});

// What the report for the people who write the pages is made of.
describe("the report of images to fix", () => {
  it("names each image once with every page it is on, its description, its address and what was found", () => {
    const { db, site, scan } = rig();
    const flyer = `<img src="/img/flyer.png?a=1&amp;b=2" alt="A &quot;flyer&quot;">`;
    scan({ "/a": { images: [{ text: { words: 60, missing: 50 } }] }, "/b": { images: [{ text: { words: 60, missing: 41, pdf: true } }] }, "/c": { images: [{ file: "Trial.jpg" }] } });
    db.prepare("update review_items set snippet = ?").run(flyer);
    const report = imageReport(db, site, "/nowhere");
    expect(report.pages).toBe(3);
    expect(report.images).toHaveLength(2);
    expect(report.images[0]).toMatchObject({ kind: "text", src: "https://one.test/img/flyer.png?a=1&b=2", description: { is: "text", text: 'A "flyer"' }, words: 60, missing: 50, picture: null });
    expect(report.images[0]!.pages.map((p) => [p.url, p.pdf])).toEqual([["https://one.test/a", false], ["https://one.test/b", true]]);
    expect(report.images[1]).toMatchObject({ kind: "file-name", description: { is: "text", text: "Trial.jpg" }, src: null });
    expect(imageReport(db, site, "/nowhere", report.images[1]!.pages[0]!.id).images).toHaveLength(1);
  });

  it("says when an image has no description, one that hides it, or one that is not known", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { images: [{ text: { words: 60, missing: 50 } }] } });
    const says = (snippet: string) => {
      db.prepare("update review_items set snippet = ?").run(snippet);
      return imageReport(db, site, "/nowhere").images[0]!;
    };
    expect(says(`<img src="a.png">`).description).toEqual({ is: "none" });
    expect(says(`<img src="a.png" alt="">`).description).toEqual({ is: "empty" });
    expect(says(`<img src="a.png" alt title="Not heard">`).description).toEqual({ is: "empty" });
    expect(says(`<img src="a.png" title="Heard">`).description).toEqual({ is: "text", text: "Heard" });
    expect(says(`<img src="a.png" alt>`).description).toEqual({ is: "empty" });
    expect(says(`<img src="a.png" data-alt="no" alt="Yes">`).description).toEqual({ is: "text", text: "Yes" });
    expect(says(`<img src="a.png" alt="Short" aria-label="Spoken">`).description).toEqual({ is: "text", text: "Spoken" });
    expect(says(`<img src="a.png" alt="" aria-labelledby="x">`).description).toEqual({ is: "unknown" });
    expect(says(`<img src="a.png" alt="cut sho`).description).toEqual({ is: "unknown" });
    expect(says(`<img src="javascript:alert(1)" alt="x">`).src).toBeNull();
    expect(says(`<img src="data:image/png;base64,xx" alt="x">`).src).toBeNull();
    expect(says(`<img src="/a/very-long-…" alt="x">`).src).toBeNull();
  });

  it("keeps images apart when their address is not known, and leaves out what a person passed", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { images: [{ text: { words: 60, missing: 50 } }] }, "/b": { images: [{ text: { words: 60, missing: 50 } }] } });
    expect(imageReport(db, site, "/nowhere").images).toHaveLength(2);
    setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ada@example.org");
    expect(imageReport(db, site, "/nowhere").images).toHaveLength(1);
  });

  it("shows an image only in the picture of the scan that found it", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { images: [{ text: { words: 60, missing: 50 } }] } });
    const root = mkdtempSync(join(tmpdir(), "a11yblick-report-"));
    const row = db.prepare("select page_id, last_seen_scan from review_items").get() as { page_id: number; last_seen_scan: number };
    db.prepare("update review_items set place = ?").run(JSON.stringify({ x: 10, y: 20, w: 300, h: 400 }));
    const shot = { jpeg: Buffer.from("ffd8ff00", "hex"), width: 1280, height: 900, cut: false, unmarked: 0, marks: [] };
    saveShot(db, root, site, row.page_id, row.last_seen_scan, shot as never);
    expect(imageReport(db, site, root).images[0]!.picture).toMatchObject({ pageId: row.page_id, x: 10, y: 20, w: 300, h: 400, width: 1280, height: 900 });
    saveShot(db, root, site, row.page_id, row.last_seen_scan + 1, shot as never);
    expect(imageReport(db, site, root).images[0]!.picture).toBeNull();
    rmSync(root, { recursive: true });
  });
});
