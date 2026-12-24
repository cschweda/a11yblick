import { scanning } from "../../../a11yblick.config.ts";
import { readFileSync } from "node:fs";
import { maskText } from "./redact.ts";
import type { PageStatus } from "./types.ts";

// Page status (design §5.2). Every page attempt gets exactly one status, and
// only `scanned` results count anywhere.

export interface BlockMarker {
  id: string;
  vendor: string;
  where: "title" | "html" | "header" | "frame" | "selector";
  pattern: string;
  sparse?: boolean;
}

export interface BlockMarkers {
  version: string;
  blockingStatus: number[];
  sparseTextLimit: number;
  markers: BlockMarker[];
}

export function loadBlockMarkers(): BlockMarkers {
  return JSON.parse(readFileSync(new URL("../data/block-markers.json", import.meta.url), "utf8")) as BlockMarkers;
}

/** Everything status detection may look at. All of it optional but the URL. */
export interface PageFacts {
  requestedUrl: string;
  finalUrl?: string | null;
  httpStatus?: number | null;
  contentType?: string | null;
  headers?: Record<string, string>;
  title?: string;
  html?: string;
  frames?: string[];
  /** marker selectors that matched in the page */
  matchedSelectors?: string[];
  textLength?: number;
  elements?: number;
  transferBytes?: number;
  /** navigation error, if the page never loaded */
  error?: { kind: "timeout" | "crash" | "network" | "download"; message: string } | null;
  /** hosts the page may end up on; default: the requested host */
  scopeHosts?: string[];
}

export interface Limits {
  loadMs: number;
  transferBytes: number;
  elements: number;
  /** everything done with one page; no limit when left out */
  pageMs?: number;
}

/** Set in a11yblick.config.ts (`scanning.limits`). */
export const LIMITS: Limits = { ...scanning.limits };

export interface StatusVerdict {
  status: PageStatus;
  reason: string | null;
}

function bareHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/** The first block marker that matches, or null. */
export function matchBlockMarker(facts: PageFacts, markers: BlockMarkers): BlockMarker | null {
  const sparse = (facts.textLength ?? Infinity) < markers.sparseTextLimit;
  for (const marker of markers.markers) {
    if (marker.sparse && !sparse) continue;
    if (marker.where === "selector") {
      if (facts.matchedSelectors?.includes(marker.pattern)) return marker;
      continue;
    }
    const re = new RegExp(marker.pattern, "i");
    if (marker.where === "title" && re.test((facts.title ?? "").trim())) return marker;
    if (marker.where === "html" && facts.html && re.test(facts.html)) return marker;
    if (marker.where === "frame" && facts.frames?.some((src) => re.test(src))) return marker;
    if (marker.where === "header" && facts.headers) {
      for (const [name, value] of Object.entries(facts.headers)) {
        if (re.test(`${name.toLowerCase()}: ${value}`)) return marker;
      }
    }
  }
  return null;
}

/** The type alone: the header is the site's own text, and this is stored for good. */
function contentTypeReason(header: string | null | undefined): string {
  const type = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,60}(?=\s*(;|$))/i.exec((header ?? "").trim().slice(0, 200))?.[0];
  return type ? `content type ${maskText(type)}` : "content type not recognised";
}

function isHtml(contentType: string | null | undefined): boolean {
  if (!contentType) return true; // unknown: let the document decide
  return /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType.trim());
}

/**
 * Decide the status from the facts gathered before the engines run. The
 * order matters: a challenge page served with 200, or a 404 page, must never
 * be mistaken for the page that was asked for. Returns `scanned` when nothing
 * stands in the way; the scan may still end as `unstable`.
 */
export function detectStatus(facts: PageFacts, markers: BlockMarkers, limits: Limits = LIMITS): StatusVerdict {
  if (facts.error) {
    if (facts.error.kind === "download") return { status: "not-html", reason: "the URL started a download" };
    return { status: "failed", reason: `${facts.error.kind}: ${facts.error.message}` };
  }
  const code = facts.httpStatus ?? null;
  if (code === 404 || code === 410) return { status: "gone", reason: `HTTP ${code}` };

  const marker = matchBlockMarker(facts, markers);
  if (marker) return { status: "blocked", reason: `challenge page: ${marker.vendor} (${marker.id})` };
  if (code !== null && markers.blockingStatus.includes(code)) return { status: "blocked", reason: `HTTP ${code}` };
  if (code !== null && code >= 400) return { status: "failed", reason: `HTTP ${code}` };

  if (!isHtml(facts.contentType)) return { status: "not-html", reason: contentTypeReason(facts.contentType) };

  if (facts.finalUrl) {
    let finalHost: string;
    let scope: string[];
    try {
      finalHost = bareHost(new URL(facts.finalUrl).hostname);
      scope = (facts.scopeHosts ?? [new URL(facts.requestedUrl).hostname]).map(bareHost);
    } catch {
      return { status: "failed", reason: `unparseable URL ${facts.finalUrl}` };
    }
    if (!scope.includes(finalHost)) return { status: "redirected-out", reason: `redirected to ${finalHost}` };
  }

  if ((facts.transferBytes ?? 0) > limits.transferBytes) {
    return { status: "failed", reason: `transfer limit exceeded (${facts.transferBytes} bytes)` };
  }
  if ((facts.elements ?? 0) > limits.elements) {
    return { status: "failed", reason: `element limit exceeded (${facts.elements} elements)` };
  }
  return { status: "scanned", reason: null };
}
