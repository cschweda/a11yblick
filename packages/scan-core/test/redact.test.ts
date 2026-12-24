import { describe, expect, it } from "vitest";
import { maskText, renderSnippet } from "../src/redact.ts";

describe("redaction of what is stored", () => {
  it("masks an address in a link's percent-encoded form too", () => {
    expect(maskText("mailto:ada.quill%40example.org?subject=Hi")).toBe("mailto:[email]?subject=Hi");
    expect(maskText("/share?to=ada%2Bnews%40mail.example.org&x=1")).toBe("/share?to=[email]&x=1");
    expect(maskText("ada@example.org or 312-555-0142")).toBe("[email] or [phone]");
    // Not an address: left alone.
    expect(maskText("/search?q=50%25%20off&at=%40home")).toBe("/search?q=50%25%20off&at=%40home");
  });

  it("does so in attributes and text at every depth of a snippet", () => {
    const html = renderSnippet({ t: "p", a: [], c: ["to ada%40example.org", { t: "a", a: [["href", "mailto:ada%40example.org"]], c: [] }] });
    expect(html).toBe('<p>to [email]<a href="mailto:[email]"></a></p>');
  });
});

describe("the masking of addresses, done in one pass", () => {
  // What it did before, letter by letter: right, and slow on a long word.
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  const ENCODED = /(?:[A-Za-z0-9._+-]|%2B)+%40[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gi;
  const PHONE = /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\w])/g;
  const before = (text: string) => text.replace(EMAIL, "[email]").replace(ENCODED, "[email]").replace(PHONE, "[phone]");

  it("masks exactly what it did", () => {
    const parts = ["a", "b1", "@", "%40", "%2B", "%2b", "%", ".", "-", "_", "+", ".org", ".co", " ", "é", "/", "40", "2B", "a@b.org", "x%40y.net", "312-555-0142"];
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647);
    for (let i = 0; i < 60_000; i++) {
      const text = Array.from({ length: 1 + (next() % 12) }, () => parts[next() % parts.length]).join("");
      if (maskText(text) !== before(text)) expect(maskText(text), JSON.stringify(text)).toBe(before(text));
    }
  });
});
