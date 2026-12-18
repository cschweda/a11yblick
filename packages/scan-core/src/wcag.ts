import { createRequire } from "node:module";
import type { CriterionInfo } from "./rule-map.ts";
import type { WcagLevel } from "./types.ts";

// The list of WCAG 2.1 success criteria and their levels comes from
// @siteimprove/alfa-wcag (MIT), so it is not retyped by hand. Used only when
// the rule map is built; a scan reads the list from rule-map.json.

type Version = [string, { level: WcagLevel }];

export async function wcag21Criteria(): Promise<CriterionInfo[]> {
  const require = createRequire(import.meta.url);
  const entry = require.resolve("@siteimprove/alfa-wcag");
  const dataUrl = new URL("./criterion/data.js", `file://${entry}`).href;
  const { Criteria } = (await import(dataUrl)) as {
    Criteria: Record<string, { title: string; versions: Version[] }>;
  };
  const out: CriterionInfo[] = [];
  for (const [id, info] of Object.entries(Criteria)) {
    const v21 = info.versions.find(([version]) => version === "2.1");
    if (v21) out.push({ id, title: info.title, level: v21[1].level });
  }
  const key = (id: string) => id.split(".").map((n) => n.padStart(3, "0")).join(".");
  return out.sort((a, b) => key(a.id).localeCompare(key(b.id)));
}
