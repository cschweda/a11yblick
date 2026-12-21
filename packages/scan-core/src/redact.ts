// Redaction on the Node side. Element snippets are redacted inside the page
// (page-agent.js) before they leave it; this covers engine messages, which can
// quote attribute values, and renders the redacted snippet tree as text.
import type { SnippetNode } from "./types.ts";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\w])/g;

/** Mask email addresses and phone numbers. Same patterns as the page agent. */
export function maskText(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]");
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
  const attrs = node.a.map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`)).join("");
  const open = `<${node.t}${attrs}>`;
  if (VOID.has(node.t)) return open;
  const children = node.c.map((child) => (typeof child === "string" ? escapeText(child) : renderSnippet(child))).join("");
  const more = node.more ? `<!-- ${node.more} more -->` : "";
  return `${open}${children}${more}</${node.t}>`;
}
