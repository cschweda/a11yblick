import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { afterAll, describe, expect, it } from "vitest";
import { compareWords, readImage, stopReader, wordsOf } from "../src/image-text.ts";
import { scanPages } from "../src/scan.ts";
import { scorePage } from "../src/score.ts";
import config from "../../../a11yblick.config.ts";
import { IMAGE_TEXT_CHECK, IMAGE_UNREAD_CHECK, imageTextFinding } from "../src/own.ts";
import { map as small, tree } from "./helpers.ts";

const flyer = readFileSync(new URL("../../../corpus/traps/pages/26-image-of-text/flyer.png", import.meta.url));
afterAll(() => stopReader());

describe("the words in an image", () => {
  it("are read here, without a neural network", async () => {
    const words = await readImage(flyer);
    expect(words.size).toBeGreaterThanOrEqual(30);
    for (const word of ["thursday", "library", "registration", "interpreters"]) expect(words.has(word), word).toBe(true);
  }, 30_000);

  it("are the same on every reading, whatever was read before", async () => {
    // Forgotten in between, so that each is a real reading and not one from memory.
    const other = readFileSync(new URL("../../../apps/web/public/trap-pages/25-file-name-alt-flawed.png", import.meta.url));
    await stopReader();
    const first = await readImage(flyer);
    await stopReader();
    await readImage(other);
    expect([...(await readImage(flyer))].sort()).toEqual([...first].sort());
  }, 30_000);

  it("a file that is no picture gives an error, and the next one is still read", async () => {
    await expect(readImage(Buffer.from("not a picture"))).rejects.toThrow();
    expect((await readImage(flyer)).size).toBeGreaterThan(20);
  }, 30_000);

  it("reading that takes too long is stopped", async () => {
    await expect(readImage(flyer, 1)).rejects.toThrow(/too long/);
    expect((await readImage(flyer)).size).toBeGreaterThan(20);
  }, 30_000);
});

describe("whether the page says what the image says", () => {
  const image = new Set("alpha bravo charlie delta echo1 foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu".match(/[a-z]{4,}/g)!);
  it("counts only the words found nowhere on the page", () => {
    expect(compareWords(image, "").missing).toBe(image.size);
    expect(compareWords(image, [...image].join(" ").toUpperCase())).toEqual({ words: image.size, missing: 0, ask: false });
  });
  it("asks from fifteen missing words, not before", () => {
    const list = [...image];
    expect(compareWords(image, list.slice(15).join(" "))).toMatchObject({ missing: 15, ask: true });
    expect(compareWords(image, list.slice(14).join(" "))).toMatchObject({ missing: 14, ask: false });
  });
  it("does not ask when the page has most of a long text", () => {
    const long = new Set(Array.from({ length: 60 }, (_, i) => `word${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`));
    const list = [...long];
    expect(compareWords(long, list.slice(19).join(" "))).toMatchObject({ missing: 19, ask: false });
    expect(compareWords(long, list.slice(20).join(" "))).toMatchObject({ missing: 20, ask: true });
  });
  it("takes words of four letters or more", () => expect([...wordsOf("At the FREE event, 9am: Free lunch!")]).toEqual(["free", "event", "lunch"]));
});

describe("what comes of it", () => {
  const map = { ...small, checks: { ...small.checks, [IMAGE_TEXT_CHECK]: { title: "Image of text", act: [], criteria: ["1.1.1"], editorial: "always" as const, rules: [] } } };
  const finding = imageTextFinding({ path: "/html[1]/body[1]/img[1]", snippet: tree("img", [["src", "a.png"], ["alt", "Flyer"]]), landmark: "main", inContent: null }, map)!;
  it("is a question for a person, and holds none of the words", () => {
    expect(finding).toMatchObject({ check: IMAGE_TEXT_CHECK, outcome: "needsReview", label: "own-review", foundBy: [], rules: [], criteria: ["1.1.1"] });
    expect(finding.fingerprint).toBeTruthy();
  });
  it("is neither passed nor failed, and keeps the page from 100", () => {
    const passed = { ...finding, check: "image-alt", outcome: "passed" as const, label: "both-agree" as const };
    // Another check of the page passed; under 1.1.1 itself, an image that passed does not make the criterion passed while this waits.
    const title = { ...passed, check: "document-title", criteria: ["2.4.2"] };
    expect(scorePage([title, passed, finding], map)).toMatchObject({ score: 50, passed: 1, failed: 0, needsReview: 1 });
    expect(scorePage([finding], map)).toMatchObject({ score: null, passed: 0, failed: 0, needsReview: 1 });
  });
});

describe("a flyer on a page", () => {
  it("that cannot be read in time is named and put to a person", async () => {
    const settings = config.scanning.imageText as { imageMs: number };
    const usual = settings.imageMs;
    const browser = await chromium.launch();
    await stopReader();
    settings.imageMs = 1;
    try {
      const [page] = await scanPages(browser, [new URL("../../../corpus/traps/pages/26-image-of-text/flawed.html", import.meta.url).href]);
      const finding = page!.findings.find((f) => f.check === IMAGE_UNREAD_CHECK)!;
      expect(finding).toMatchObject({ outcome: "needsReview", label: "own-review", criteria: ["1.1.1"], scored: true });
      expect(finding.snippet).toContain("flyer");
      expect(page!.imageText).toEqual({ asked: [], unread: 0, missed: [finding.nodePath] });
      expect(page!.score).toMatchObject({ score: 85.7, passed: 6, failed: 0, needsReview: 1 });
    } finally {
      settings.imageMs = usual;
      await browser.close();
    }
  }, 60_000);

  it("is asked about, with where it is in the picture; the same flyer with its words on the page is not", async () => {
    const browser = await chromium.launch();
    try {
      const at = (name: string) => new URL(`../../../corpus/traps/pages/26-image-of-text/${name}.html`, import.meta.url).href;
      const [flawed, twin] = await scanPages(browser, [at("flawed"), at("twin")], { screenshot: true });
      expect(flawed!.imageText).toMatchObject({ unread: 0, asked: [{ words: expect.any(Number), missing: expect.any(Number), pdf: false }] });
      const finding = flawed!.findings.find((f) => f.check === IMAGE_TEXT_CHECK)!;
      expect(flawed!.screenshot!.places.find((p) => p.path === finding.nodePath)).toMatchObject({ w: 480, h: 600 });
      expect(flawed!.score!).toMatchObject({ score: 85.7, passed: 6, failed: 0, needsReview: 1 });
      expect(twin!.score!.score).toBe(100);
      expect(JSON.stringify([flawed!.imageText, flawed!.findings])).not.toMatch(/interpreters|riverside/i);
      expect(twin!.imageText).toEqual({ asked: [], unread: 0, missed: [] });
      expect(twin!.findings.some((f) => f.check === IMAGE_TEXT_CHECK)).toBe(false);
    } finally {
      await browser.close();
    }
  }, 60_000);
});
