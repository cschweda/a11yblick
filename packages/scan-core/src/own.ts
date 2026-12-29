import { fingerprint } from "./fingerprint.ts";
import { levelOf, scoredCriteria } from "./rule-map.ts";
import type { Resolution } from "./normalize.ts";
import { renderSnippet } from "./redact.ts";
import type { RuleMap } from "./rule-map.ts";
import type { Finding, NormalizedResult } from "./types.ts";

// What a11yblick checks itself, beside the two engines.
//
// Two scored tests are a11yblick's own: this one (design §5.11), and
// `colour-pair` (colours.ts, design §5.18).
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

/** A PDF used as an image, which most browsers show as a broken one, and described only by the PDF's name. */
function isPdfName(name: string, src: string): boolean {
  const text = name.trim();
  return /[^\s.]\.pdf$/i.test(text) && !/^download\b/i.test(text) && /\.pdf$/i.test(src.trim().replace(/[?#].*$/s, ""));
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
    if (!isFileName(name) && !isPdfName(name, attrs.get("src") ?? "")) continue;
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

/** An image with a lot of text that is not on the page (image-text.ts, design §5.12). */
export const IMAGE_TEXT_CHECK = "image-of-text";

/** A large image whose text could not be read, so that nobody has compared it with the page. */
export const IMAGE_UNREAD_CHECK = "image-not-read";

/** A part of the page that is closed to every engine (closed.ts, design §5.16). */
export const CLOSED_PART_CHECK = "closed-part";

/** An element wider than a window 320 pixels wide (too-wide.ts, design §5.17). */
export const TOO_WIDE_CHECK = "too-wide";

/** Text whose colour is set without a background, or the other way round (colours.ts, design §5.18). */
export const COLOUR_PAIR_CHECK = "colour-pair";

/** A link that differs from its sentence in colour and typeface only (colours.ts, design §5.18). */
export const LINK_TYPEFACE_CHECK = "link-typeface";

/** One failure for the page, at the first text concerned. The cause is the page's own style, so it is one issue whichever text comes first. */
export function ownFailure(at: Resolution, map: RuleMap, check: typeof COLOUR_PAIR_CHECK): Finding | null {
  const asked = askPerson(at, map, check);
  return asked && { ...asked, outcome: "failed", label: "own-check", fingerprint: fingerprint(check, { t: "body", a: [], c: [] }, null) };
}

/** The question for a person about one image, one closed part, one element that is too wide, or one link. It cannot pass or fail anything. */
export function askPerson(at: Resolution, map: RuleMap, check: typeof IMAGE_TEXT_CHECK | typeof IMAGE_UNREAD_CHECK | typeof CLOSED_PART_CHECK | typeof TOO_WIDE_CHECK | typeof COLOUR_PAIR_CHECK | typeof LINK_TYPEFACE_CHECK): Finding | null {
  const info = map.checks[check];
  if (!info || !at.path || !at.snippet) return null;
  const scored = new Set(scoredCriteria(map).map((c) => c.id));
  return {
    check,
    nodePath: at.path,
    outcome: "needsReview",
    label: "own-review",
    foundBy: [],
    engines: { alfa: "none", axe: "none" },
    rules: [],
    criteria: [...info.criteria],
    level: levelOf(map, info.criteria),
    scored: info.criteria.some((c) => scored.has(c)),
    snippet: renderSnippet(at.snippet),
    landmark: at.landmark ?? null,
    inContent: at.inContent ?? null,
    fingerprint: fingerprint(check, at.snippet, at.landmark ?? null),
    kind: null,
  };
}
