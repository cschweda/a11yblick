import { describe, expect, it } from "vitest";
import { fingerprint, normalizeSnippet, stripGenerated } from "../src/fingerprint.ts";
import { tree } from "./helpers.ts";

describe("stripGenerated", () => {
  it("removes digits, so generated ids collapse", () => {
    expect(stripGenerated("input-123")).toBe("input-");
    expect(stripGenerated("input-123")).toBe(stripGenerated("input-456"));
  });

  it("removes hash-like tokens", () => {
    expect(stripGenerated("data-v-7ba5bd90")).toBe(stripGenerated("data-v-0c4e11aa"));
    expect(stripGenerated("css-1a2b3c4d")).toBe(stripGenerated("css-9f8e7d6c"));
  });

  it("removes dates in common formats", () => {
    const forms = ["Posted 2026-12-18", "Posted 12/18/2026", "Posted December 18, 2026", "Posted 18 Dec 2026", "Posted 2026-12-18T09:30:00Z"];
    for (const form of forms) expect(stripGenerated(form)).toBe("Posted");
  });

  it("leaves ordinary words alone", () => {
    expect(stripGenerated("nav-link active")).toBe("nav-link active");
    expect(stripGenerated("decade")).toBe("decade");
  });
});

describe("normalizeSnippet", () => {
  it("ignores generated ids", () => {
    const a = tree("input", [["id", "input-123"], ["type", "text"]]);
    const b = tree("input", [["id", "input-456"], ["type", "text"]]);
    expect(normalizeSnippet(a)).toBe(normalizeSnippet(b));
  });

  it("ignores text content", () => {
    const a = tree("a", [["href", "/about"]], ["About us"]);
    const b = tree("a", [["href", "/about"]], ["Acerca de nosotros"]);
    expect(normalizeSnippet(a)).toBe(normalizeSnippet(b));
  });

  it("keeps whether a text attribute is empty, not what it says", () => {
    const filled = normalizeSnippet(tree("img", [["alt", "A cat"]]));
    expect(filled).toBe(normalizeSnippet(tree("img", [["alt", "A dog"]])));
    expect(filled).not.toBe(normalizeSnippet(tree("img", [["alt", ""]])));
    expect(filled).not.toBe(normalizeSnippet(tree("img")));
  });

  it("ignores attribute order and class order", () => {
    const a = tree("div", [["class", "b a"], ["role", "tab"]]);
    const b = tree("div", [["role", "tab"], ["class", "a b"]]);
    expect(normalizeSnippet(a)).toBe(normalizeSnippet(b));
  });

  it("drops query strings and fragments from addresses", () => {
    const a = tree("a", [["href", "/search?q=cats&page=2#top"]]);
    const b = tree("a", [["href", "/search?q=dogs"]]);
    expect(normalizeSnippet(a)).toBe(normalizeSnippet(b));
  });

  it("collapses runs of identical siblings", () => {
    const li = () => tree("li", [], [tree("a", [["href", "/x"]])]);
    expect(normalizeSnippet(tree("ul", [], [li(), li(), li()]))).toBe(normalizeSnippet(tree("ul", [], [li(), li(), li(), li(), li()])));
  });

  it("tells different structures apart", () => {
    expect(normalizeSnippet(tree("button", [["type", "submit"]]))).not.toBe(normalizeSnippet(tree("button", [["type", "reset"]])));
    expect(normalizeSnippet(tree("a", [], [tree("img")]))).not.toBe(normalizeSnippet(tree("a", [], [tree("svg")])));
  });
});

describe("fingerprint", () => {
  const img = tree("img", [["src", "/logo.png"]]);

  it("is the same for the same check, structure and landmark", () => {
    expect(fingerprint("image-alt", img, "banner")).toBe(fingerprint("image-alt", tree("img", [["src", "/logo.png?v=42"]]), "banner"));
  });

  it("changes with the check, the structure, or the landmark", () => {
    const base = fingerprint("image-alt", img, "banner");
    expect(fingerprint("link-name", img, "banner")).not.toBe(base);
    expect(fingerprint("image-alt", tree("img", [["src", "/other.png"]]), "banner")).not.toBe(base);
    expect(fingerprint("image-alt", img, "main")).not.toBe(base);
  });

  it("takes no WCAG criteria: its inputs are check, snippet and landmark only", () => {
    expect(fingerprint.length).toBe(3);
    expect(fingerprint("image-alt", img, "banner")).toMatch(/^[0-9a-f]{16}$/);
  });
});
