import { describe, expect, it } from "vitest";
import { safeNext } from "../app/utils/format.ts";

// Where sign-in sends someone afterwards (security audit of December 20, 2026, finding 2).
describe("after signing in", () => {
  const origin = "https://app.example.org";

  it("goes to a page of this app", () => {
    expect(safeNext("/sites/3/issues?state=all#top", origin)).toBe("/sites/3/issues?state=all#top");
    expect(safeNext("/", origin)).toBe("/");
  });

  it.each(["/.//evil.example", "/x/..//evil.example", "/%2e//evil.example", "/./\\evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example/", "javascript:alert(1)", "evil.example", "", null, undefined, ["/a"], 7])("never to another site: %j", (next) => {
    const to = safeNext(next, origin);
    expect(new URL(to, origin).origin).toBe(origin);
    expect(to.startsWith("/")).toBe(true);
    expect(to.startsWith("//")).toBe(false);
    // And it is still this site when followed as written, as the browser will.
    expect(new URL(to, `${origin}/login`).origin).toBe(origin);
  });
});
