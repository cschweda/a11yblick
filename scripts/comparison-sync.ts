// The comparison with Siteimprove, written into the README from
// comparison/comparison.ts, which a11yblick.com is built from too.
//
//   node scripts/comparison-sync.ts           write the README's section
//   node scripts/comparison-sync.ts --check   say whether it is in step (pnpm test runs this)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DISCLAIMER, FLUX, HOW, LEAD, OTHER_PRODUCTS, OTHERS, READ, ROWS, sourceOf, SOURCES } from "../comparison/comparison.ts";
import { day } from "./audits-sync.ts";

const README = fileURLToPath(new URL("../README.md", import.meta.url));
const START = "<!-- comparison:start (written by pnpm comparison:sync from comparison/comparison.ts; do not edit by hand) -->";
const END = "<!-- comparison:end -->";

const cell = (text: string) => text.replace(/\|/g, "\\|");

export function section(): string {
  const others = ROWS.filter((r) => OTHERS[r.key]);
  return `${START}
## How it compares with Siteimprove

${LEAD}

**${FLUX}**

| Function | a11yblick | Siteimprove |
|---|---|---|
${ROWS.map((r) => `| **${cell(r.what)}** | ${cell(r.a11yblick)} | ${cell(r.siteimprove)}${sourceOf(r) ? ` ([source](${sourceOf(r)}))` : ""} |`).join("\n")}

Siteimprove’s pages were read on ${day(READ.siteimprove)}. ${HOW}

<details>
<summary>Axe Monitor, Silktide, Pope Tech and Pa11y Dashboard</summary>

Read on ${day(READ.others)}, on the makers’ own pages.

| Function | a11yblick | ${OTHER_PRODUCTS.map((p) => p.name).join(" | ")} |
|---|---|${OTHER_PRODUCTS.map(() => "---").join("|")}|
${others.map((r) => `| **${cell(r.what)}** | ${cell(r.a11yblick)} | ${OTHERS[r.key]!.map(cell).join(" | ")} |`).join("\n")}

Sources: ${SOURCES.slice(1).map(([who, links]) => `${who} (${links.map(([t, u]) => `[${t}](${u})`).join(", ")})`).join("; ")}.

</details>

${DISCLAIMER} The same table, with every source: [a11yblick.com/compare](https://a11yblick.com/compare/).
${END}`;
}

export function withSection(readme: string): string {
  const [from, to] = [readme.indexOf(START), readme.indexOf(END)];
  if (from < 0 || to < from) throw new Error("README.md has no place for the comparison.");
  return readme.slice(0, from) + section() + readme.slice(to + END.length);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const now = readFileSync(README, "utf8");
  const then = withSection(now);
  if (process.argv.includes("--check")) {
    if (now !== then) {
      console.error("README.md is not in step with comparison/comparison.ts. Run: pnpm comparison:sync");
      process.exitCode = 1;
    }
  } else if (now !== then) writeFileSync(README, then);
}
