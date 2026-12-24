import { fingerprint } from "./fingerprint.ts";
import { levelOf, scoredCriteria } from "./rule-map.ts";
import type { RuleMap } from "./rule-map.ts";
import type { Finding, NormalizedResult } from "./types.ts";

// The one scored test that is a11yblick's own (design §5.11).
//
// Both engines ask whether an image has a description, not whether it says
// anything, so alt="Mock Trial Flyer.jpg" passes both. The W3C documents it
// as a failure of 1.1.1 (technique F30). It is charged to neither engine.

export const FILE_NAME_CHECK = "image-alt-file-name";

/** The check whose passing images are looked at again. */
export const IMAGE_CHECK = "image-alt";

const FILE_NAME = /[^\s.]\.(?:jpe?g|png|gif|webp|avif|svg|bmp|tiff?|heic)$/i;

/**
 * Only the certain kind: the whole description ends as an image file does.
 * "Download map.png" names a file on purpose, so it is left alone.
 */
export function isFileName(name: string): boolean {
  const text = name.trim();
  return FILE_NAME.test(text) && !/^download\b/i.test(text);
}

/** Images an engine passed whose description is a file name: one finding each, however many engines saw it. */
export function ownFindings(results: NormalizedResult[], map: RuleMap): Finding[] {
  const info = map.checks[FILE_NAME_CHECK];
  if (!info) return [];
  const scored = new Set(scoredCriteria(map).map((c) => c.id));
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const r of results) {
    if (r.check !== IMAGE_CHECK || r.outcome !== "passed" || !r.nodePath || seen.has(r.nodePath) || r.snippetTree?.t !== "img") continue;
    const attrs = new Map(r.snippetTree.a);
    if (/^\s*(?:none|presentation)\b/i.test(attrs.get("role") ?? "")) continue; // decoration
    if (attrs.get("aria-labelledby")?.trim()) continue; // named by other text, which is not read here
    const name = attrs.get("aria-label")?.trim() || (attrs.get("alt") ?? "");
    if (!isFileName(name)) continue;
    seen.add(r.nodePath);
    out.push({
      check: FILE_NAME_CHECK,
      nodePath: r.nodePath,
      outcome: "failed",
      label: "own-check",
      foundBy: [],
      engines: { alfa: "none", axe: "none" },
      rules: [],
      criteria: [...info.criteria],
      level: levelOf(map, info.criteria),
      scored: info.criteria.some((c) => scored.has(c)),
      snippet: r.snippet,
      landmark: r.landmark,
      inContent: r.inContent,
      fingerprint: fingerprint(FILE_NAME_CHECK, r.snippetTree, r.landmark),
      kind: null,
    });
  }
  return out;
}
