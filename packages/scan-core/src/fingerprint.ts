import { createHash } from "node:crypto";
import type { SnippetNode } from "./types.ts";

// Fingerprint (design §8.1): canonical check + normalized snippet + landmark
// context. It never includes WCAG criteria, so a rule-map change cannot make
// issues look new or fixed.

/** Attributes whose value is prose: only "empty or not" is kept. */
const TEXT_ATTRS = new Set([
  "alt",
  "title",
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "aria-roledescription",
  "placeholder",
  "label",
  "summary",
  "content",
  "datetime",
]);

/** Attributes whose value is an address: path kept, query and fragment dropped. */
const URL_ATTRS = new Set(["href", "src", "srcset", "action", "data-src", "poster", "data", "xlink:href"]);

const MONTHS =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DATES = [
  /\b\d{4}-\d{1,2}-\d{1,2}(?:[t ]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:z|[+-]\d{2}:?\d{2})?)?\b/gi,
  /\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g,
  new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi"),
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?,?\\s+\\d{4}\\b`, "gi"),
];

/**
 * Strip what a framework or a CMS generates: dates, hash-like tokens, digits.
 * "input-123" and "input-456" both become "input-".
 */
export function stripGenerated(value: string): string {
  let out = value;
  for (const pattern of DATES) out = out.replace(pattern, "");
  // hash-like runs: 6+ hex characters with at least one digit (data-v-7ba5bd90)
  out = out.replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{6,}\b/gi, "");
  out = out.replace(/\d+/g, "");
  return out.replace(/\s+/g, " ").trim();
}

function normalizeAttr(name: string, value: string): [string, string] {
  const key = stripGenerated(name.toLowerCase());
  if (TEXT_ATTRS.has(name)) return [key, value.trim() === "" ? "" : "*"];
  if (URL_ATTRS.has(name)) {
    const path = value.split(/[?#]/)[0] ?? "";
    return [key, stripGenerated(path)];
  }
  if (name === "class") {
    const tokens = value.split(/\s+/).map(stripGenerated).filter(Boolean);
    return [key, [...new Set(tokens)].sort().join(" ")];
  }
  return [key, stripGenerated(value)];
}

/**
 * The snippet reduced to structure: tags and normalized attributes, no text.
 * Runs of identical siblings collapse to one, so a list with three items and
 * one with five look the same.
 */
export function normalizeSnippet(node: SnippetNode): string {
  const attrs = node.a
    .map(([name, value]) => normalizeAttr(name, value))
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
    .map(([name, value]) => (value === "" ? name : `${name}=${value}`));
  const children: string[] = [];
  for (const child of node.c) {
    if (typeof child === "string") continue;
    const text = normalizeSnippet(child);
    if (children[children.length - 1] !== text) children.push(text);
  }
  const inner = children.length ? `(${children.join(",")})` : "";
  return `${node.t}${attrs.length ? `[${attrs.join("|")}]` : ""}${inner}`;
}

export function fingerprint(check: string, snippet: SnippetNode | null, landmark: string | null): string {
  const parts = [check, snippet ? normalizeSnippet(snippet) : "", landmark ?? "none"];
  return createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 16);
}
