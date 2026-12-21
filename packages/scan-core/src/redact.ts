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
  const attrs = node.a.map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${escapeAttr(maskText(value))}"`)).join("");
  const open = `<${node.t}${attrs}>`;
  if (VOID.has(node.t)) return open;
  const children = node.c.map((child) => (typeof child === "string" ? escapeText(maskText(child)) : renderSnippet(child))).join("");
  const more = node.more ? `<!-- ${node.more} more -->` : "";
  return `${open}${children}${more}</${node.t}>`;
}
