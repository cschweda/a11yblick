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
