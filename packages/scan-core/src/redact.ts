// Redaction on the Node side. Element snippets are redacted inside the page
// (page-agent.js) before they leave it; this covers engine messages, which can
// quote attribute values, and renders the redacted snippet tree as text.
import type { SnippetNode } from "./types.ts";

const LOCAL = /[A-Za-z0-9._%+-]/;
const PHONE = /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\w])/g;

// The same address as a link carries it: "mailto:ada%40example.org". Masked
// here and not in the page agent, because the agent's copy is also what an
// issue's fingerprint is made from: masking more there would give issues a new
// identity and report the old ones fixed.
const ENCODED_LOCAL = /[A-Za-z0-9._+-]/;
const DOMAIN = /[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/y;

/**
 * Mask what stands around each `at`. Found from the sign outwards: a pattern
 * that starts at the name tries again from every letter of a long word, and a
 * page can make a word long enough to hold the scanner for minutes.
 */
function maskAround(text: string, at: RegExp, startOf: (i: number, from: number, sign: number) => number): string {
  let out = "";
  let done = 0;
  for (const sign of text.matchAll(at)) {
    if (sign.index < done) continue;
    let start = sign.index;
    for (let next = startOf(start, done, sign.index); next < start; next = startOf(start, done, sign.index)) start = next;
    if (start === sign.index) continue;
    DOMAIN.lastIndex = sign.index + sign[0].length;
    if (!DOMAIN.test(text)) continue;
    out += `${text.slice(done, start)}[email]`;
    done = DOMAIN.lastIndex;
  }
  return done ? out + text.slice(done) : text;
}

/** Mask email addresses, percent-encoded ones too, and phone numbers. */
export function maskText(text: string): string {
  const plain = maskAround(text, /@/g, (i, from) => (i > from && LOCAL.test(text[i - 1]!) ? i - 1 : i));
  return maskAround(plain, /%40/g, (i, from, sign) => {
    if (i > from && ENCODED_LOCAL.test(plain[i - 1]!)) return i - 1;
    // "%2B", a plus sign: its "2B" has been taken for letters already.
    return i > from && i + 2 <= sign && /^%2B$/i.test(plain.slice(i - 1, i + 2)) ? i - 1 : i;
  }).replace(PHONE, "[phone]");
}

/** What an engine said, at most this long. */
const MESSAGE_MAX = 2000;

/**
 * An engine's message, masked. Messages quote the page, and a long one
 * is cut first, at a place where nothing is cut in two that would then not be
 * recognised as an address or a number.
 */
export function maskMessage(message: string): string {
  if (message.length <= MESSAGE_MAX) return maskText(message);
  let end = MESSAGE_MAX;
  // Back past anything an address or a number may be made of, spaced numbers included.
  while (end > MESSAGE_MAX - 400 && /[A-Za-z0-9._%+@()\s-]/.test(message[end - 1]!) && !(/\s/.test(message[end - 1]!) && !/[\d()+.\s-]/.test(message[end - 2] ?? "") && end < MESSAGE_MAX)) end--;
  return `${maskText(message.slice(0, end))}…`;
}

export function shorten(text: string, limit = 80): string {
  return text.length > limit ? text.slice(0, limit) + "…" : text;
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(text: string): string {
  return escapeText(text).replace(/"/g, "&quot;");
}

/** Render a redacted snippet tree as HTML-like text for display. */
export function renderSnippet(node: SnippetNode): string {
  const attrs = node.a.map(([name, value]) => (value === "" ? ` ${maskText(name)}` : ` ${maskText(name)}="${escapeAttr(maskText(value))}"`)).join("");
  // Broken markup turns words into names: <dana@example.org> is an element, and in alt=Call 312-555-0188 the number is an attribute.
  const tag = maskText(node.t);
  const open = `<${tag}${attrs}>`;
  if (VOID.has(node.t)) return open;
  const children = node.c.map((child) => (typeof child === "string" ? escapeText(maskText(child)) : renderSnippet(child))).join("");
  const more = node.more ? `<!-- ${node.more} more -->` : "";
  return `${open}${children}${more}</${tag}>`;
}
