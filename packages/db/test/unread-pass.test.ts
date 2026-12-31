import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRuleMap } from "@a11yblick/scan-core";
import { afterAll, describe, expect, it } from "vitest";
import { finishScan, openDb, passUnread, readUnread, reviewList, saveFocus, saveUnread, setVerdict, siteScore, startScan, storePage, tidyShots, unreadImages, upsertSite, withdrawUnread } from "../src/index.ts";

// One pass for the large images the scanner could not read, seen side by side (design §5.12).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
// A PNG file of one pixel.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const img = (n: string) => `<img src="/${n}.webp" alt>`;

function rig() {
  const root = mkdtempSync(join(tmpdir(), "a11yblick-unread-"));
  roots.push(root);
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (items: { at: string; html?: string; check?: string; seen?: boolean }[], { bytes = png, kept = true } = {}) => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const pictures = items.filter((i) => i.seen !== false).map((i) => ({ nodePath: i.at, width: 2, height: 2, png: bytes }));
    const { pageId } = storePage(db, site, id, {
      url: "https://one.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 },
      findings: items.map((i) => ({ check: i.check ?? "image-not-read", outcome: "needsReview", fingerprint: `fp-${i.at}`, nodePath: i.at, snippet: i.html ?? img(i.at), label: "own-review", criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: [] })),
      imageText: { asked: [], missed: items.map((i) => i.at), unread: 0, pictures },
    } as never, { map: loadRuleMap(), versionsChanged: false });
    if (kept) {
      saveFocus(root, site, pageId, []);
      saveUnread(root, site, pageId, pictures);
    }
    finishScan(db, id, "completed");
    return pageId;
  };
  const verdicts = () => Object.fromEntries(reviewList(db, site, { verdict: "all" }).rows.map((r) => [r.nodePath, r.verdict]));
  return { root, db, site, scan, verdicts };
}

describe("images the scanner could not read", () => {
  it("are listed with a picture each; one without a picture is counted and never passed this way", () => {
    const { root, db, site, scan, verdicts } = rig();
    scan([{ at: "a" }, { at: "b" }, { at: "c", seen: false }, { at: "d", check: "image-of-text" }]);
    const now = unreadImages(db, site, root);
    expect(now.images.map((i) => i.nodePath)).toEqual(["a", "b"]);
    expect(now).toMatchObject({ waiting: 2, unseen: 1, passed: 0, images: [{ url: "https://one.test/", width: 2, height: 2 }, {}] });
    expect(passUnread(db, site, root, "ada@example.org", now.shown)).toBe(2);
    expect(verdicts()).toEqual({ a: "pass", b: "pass", c: "unreviewed", d: "unreviewed" });
    expect(reviewList(db, site, { verdict: "pass" }).rows[0]).toMatchObject({ reviewer: "ada@example.org", basis: "picture", reviewedAt: expect.any(String) });
    expect(unreadImages(db, site, root)).toMatchObject({ waiting: 0, unseen: 1, passed: 2, images: [] });
    expect(withdrawUnread(db, site)).toBe(2);
    expect(verdicts()).toMatchObject({ a: "unreviewed", b: "unreviewed" });
  });

  it("are passed only as they were shown, and never over a verdict", () => {
    const { root, db, site, scan, verdicts } = rig();
    scan([{ at: "a" }, { at: "b" }]);
    const { shown, images } = unreadImages(db, site, root);
    setVerdict(db, images[0]!.id, "fail", "bo@example.org");
    expect(() => passUnread(db, site, root, "ada@example.org", shown)).toThrow(/changed since/);
    expect(verdicts()).toEqual({ a: "fail", b: "unreviewed" });
    const before = unreadImages(db, site, root).shown;
    scan([{ at: "a" }, { at: "b" }]); // the same elements, and other pictures
    expect(() => passUnread(db, site, root, "ada@example.org", before)).toThrow(/changed since/);
  });

  it("no more than one screenful is shown and passed at a time", () => {
    const { root, db, site, scan } = rig();
    scan(Array.from({ length: 65 }, (_, n) => ({ at: `i${String(n).padStart(2, "0")}` })));
    const first = unreadImages(db, site, root);
    expect([first.images.length, first.waiting]).toEqual([60, 65]);
    expect(passUnread(db, site, root, "ada@example.org", first.shown)).toBe(60);
    expect(unreadImages(db, site, root)).toMatchObject({ waiting: 5, passed: 60 });
  });

  it("settle the check, and one that is another image later is asked about again", () => {
    const { root, db, site, scan, verdicts } = rig();
    scan([{ at: "a" }, { at: "b" }]);
    expect(siteScore(db, site)).toMatchObject({ needsReview: 1 });
    passUnread(db, site, root, "ada@example.org", unreadImages(db, site, root).shown);
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
    scan([{ at: "a" }, { at: "b", html: img("another") }]);
    expect(verdicts()).toEqual({ a: "pass", b: "unreviewed" });
  });

  it("are never shown or passed by the picture of an earlier scan, when the new one could not be kept", () => {
    const { root, db, site, scan } = rig();
    scan([{ at: "a" }]);
    const id = unreadImages(db, site, root).images[0]!.id;
    scan([{ at: "a" }], { bytes: Buffer.concat([png, Buffer.from("other")]), kept: false });
    const now = unreadImages(db, site, root);
    expect(now).toMatchObject({ images: [], waiting: 0, unseen: 1 });
    expect(readUnread(db, root, id)).toBeNull();
    expect(passUnread(db, site, root, "ada@example.org", now.shown)).toBe(0);
  });

  it("have their pictures read back, replaced by the next scan and tidied with the page", () => {
    const { root, db, site, scan } = rig();
    const page = scan([{ at: "a" }, { at: "b" }]);
    const { images } = unreadImages(db, site, root);
    expect(readUnread(db, root, images[0]!.id)?.equals(png)).toBe(true);
    expect(readUnread(db, root, 9999)).toBeNull();
    const files = () => readdirSync(join(root, String(site))).filter((f) => f.startsWith(`${page}-`));
    expect(files()).toHaveLength(2);
    db.prepare("update pages set shot = '{}' where id = ?").run(page);
    expect(tidyShots(db, root)).toBe(0);
    scan([{ at: "a" }]);
    expect(files()).toHaveLength(1);
    // A page too long for a picture of the whole of it keeps the pictures of its images.
    db.prepare("update pages set shot = null where id = ?").run(page);
    expect(tidyShots(db, root)).toBe(0);
    expect(readUnread(db, root, unreadImages(db, site, root).images[0]!.id)?.equals(png)).toBe(true);
    db.prepare("update pages set latest_status = 'gone' where id = ?").run(page);
    expect(tidyShots(db, root)).toBe(1);
  });
});
