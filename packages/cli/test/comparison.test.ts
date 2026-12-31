import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NS, OTHERS, ROWS, sourceOf, SOURCES } from "../../../comparison/comparison.ts";
import { withSection } from "../../../scripts/comparison-sync.ts";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");

describe("the comparison with other products", () => {
  it("is in the README as it is in its source, near the top", () => {
    const readme = read("README.md");
    expect(withSection(readme) === readme, "run pnpm comparison:sync").toBe(true);
    expect(readme.indexOf("<!-- comparison:start")).toBeLessThan(readme.indexOf("\n## "));
  });

  it("gives a source, one of those listed, for each statement about Siteimprove, and says nothing where there is none", () => {
    const listed = new Set(SOURCES[0]![1].map(([, url]) => url));
    for (const row of ROWS) {
      expect(row.siteimprove === NS, row.key).toBe(sourceOf(row) === null);
      if (sourceOf(row)) expect(listed.has(sourceOf(row)!), row.key).toBe(true);
      // Never a bare "No" of somebody else's product.
      for (const said of [row.siteimprove, ...(OTHERS[row.key] ?? [])]) expect(said, row.key).not.toMatch(/^No\b(?! price| license)/);
    }
    for (const key of Object.keys(OTHERS)) expect(ROWS.some((r) => r.key === key), key).toBe(true);
  });

  it("calls planned only what the design has on its list", () => {
    const later = read("docs/design.md").split("\n## 17. ")[1]!;
    const words: Record<string, RegExp> = { signin: /Pages behind logins/, content: /Content health/, speed: /Lighthouse module/, seo: /SEO/, analytics: /Visitor statistics/, mcp: /MCP server/ };
    for (const row of ROWS.filter((r) => /planned/i.test(r.a11yblick))) expect(later, row.key).toMatch(words[row.key]!);
  });
});
