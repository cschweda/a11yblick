// Redaction on the Node side. Element snippets are redacted inside the page
// (page-agent.js) before they leave it; this covers engine messages, which can
// quote attribute values, and renders the redacted snippet tree as text.
import type { SnippetNode } from "./types.ts";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\w])/g;

// The same address as a link carries it: "mailto:ada%40example.org". Masked
// here and not in the page agent, because the agent's copy is also what an
// issue's fingerprint is made from: masking more there would give issues a new
// identity and report the old ones fixed.
const ENCODED_EMAIL = /(?:[A-Za-z0-9._+-]|%2B)+%40[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gi;

/** Mask email addresses, percent-encoded ones too, and phone numbers. */
export function maskText(text: string): string {
  return text.replace(EMAIL, "[email]").replace(ENCODED_EMAIL, "[email]").replace(PHONE, "[phone]");
}

/** What an engine said, at most this long. */
const MESSAGE_MAX = 2000;

/**
 * An engine's message, masked. Messages quote the page, and masking takes
 * time that grows with the square of an unbroken run of letters: a long one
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
