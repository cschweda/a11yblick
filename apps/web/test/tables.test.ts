import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Every table numbers its rows in the first column (docs/design.md §11). A
// table that does not says why, with one of these words:
//   figures   a few fixed rows of figures side by side, where a row number would read as one more figure
//   numbered  its first column already is a number of its own (a finding's, an entry's)
const WHY = ["figures", "numbered"];
const app = fileURLToPath(new URL("../app/", import.meta.url));

/** The tags named `name` in `html`, each with its attributes; a ">" inside quotes does not end one. */
const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}((?:\\s+[^\\s"'>=]+(?:="[^"]*")?)*)\\s*>`, "g"))].map((m) => ({ attributes: m[1]!, after: html.slice(m.index + m[0].length) }));

describe("every table numbers its rows", () => {
  const files = globSync("**/*.vue", { cwd: app });
  let tables = 0;
  for (const file of files) {
    const source = readFileSync(app + file, "utf8");
    for (const table of tags(source, "table")) {
      tables++;
      const html = table.after.slice(0, table.after.indexOf("</table>"));
      const why = /data-uncounted="([^"]*)"/.exec(table.attributes)?.[1];
      it(`${file}, table ${tables}`, () => {
        if (why !== undefined) return expect(WHY).toContain(why);
        const [head, ...rows] = tags(html, "tr");
        expect(head!.after.trimStart().startsWith('<th scope="col" class="count">No.</th>')).toBe(true);
        expect(rows.length).toBeGreaterThan(0);
        // A row begins with its number, or is one cell across the whole table.
        for (const row of rows) expect(row.after.trimStart()).toMatch(/^(<td class="count num">|<t[dh][^>]*:?colspan=)/);
      });
    }
  }
  it("and they were all found", () => expect(tables).toBeGreaterThan(40));
});
