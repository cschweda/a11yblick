import { describe, expect, it } from "vitest";
import { LIMITS, detectStatus, loadBlockMarkers, matchBlockMarker } from "../src/status.ts";
import type { PageFacts } from "../src/status.ts";

const markers = loadBlockMarkers();
const url = "https://example.test/page";
const ok: PageFacts = { requestedUrl: url, finalUrl: url, httpStatus: 200, contentType: "text/html; charset=utf-8", title: "A page", textLength: 4000, elements: 300 };
const status = (facts: Partial<PageFacts>) => detectStatus({ ...ok, ...facts }, markers).status;

describe("detectStatus", () => {
  it("an ordinary page can be scanned", () => {
    expect(detectStatus(ok, markers)).toEqual({ status: "scanned", reason: null });
  });

  it.each([404, 410])("HTTP %i is gone", (code) => {
    expect(status({ httpStatus: code })).toBe("gone");
  });

  it.each([403, 429, 503])("HTTP %i is blocked", (code) => {
    expect(status({ httpStatus: code })).toBe("blocked");
  });

  it.each([400, 500, 502])("HTTP %i is failed", (code) => {
    expect(status({ httpStatus: code })).toBe("failed");
  });

  it("a timeout, a crash or a network error is failed", () => {
    expect(status({ error: { kind: "timeout", message: "page load timed out" } })).toBe("failed");
    expect(status({ error: { kind: "crash", message: "Page crashed" } })).toBe("failed");
    expect(status({ error: { kind: "network", message: "net::ERR_NAME_NOT_RESOLVED" } })).toBe("failed");
  });

  it("a download or a non-HTML content type is not-html", () => {
    expect(status({ error: { kind: "download", message: "Download is starting" } })).toBe("not-html");
    expect(status({ contentType: "application/pdf" })).toBe("not-html");
    expect(status({ contentType: "application/xhtml+xml" })).toBe("scanned");
  });

  it("a redirect to another host is redirected-out; www and the same host are not", () => {
    expect(status({ finalUrl: "https://login.other.test/" })).toBe("redirected-out");
    expect(status({ finalUrl: "https://www.example.test/page/" })).toBe("scanned");
    expect(status({ finalUrl: "https://example.test/elsewhere" })).toBe("scanned");
    expect(status({ finalUrl: "https://cdn.example.test/", scopeHosts: ["example.test", "cdn.example.test"] })).toBe("scanned");
  });

  it("exceeding the transfer or element limit is failed", () => {
    expect(status({ transferBytes: LIMITS.transferBytes + 1 })).toBe("failed");
    expect(status({ elements: LIMITS.elements + 1 })).toBe("failed");
    expect(status({ transferBytes: LIMITS.transferBytes, elements: LIMITS.elements })).toBe("scanned");
  });
});

describe("block detection", () => {
  it("a challenge page served with HTTP 200 is blocked", () => {
    expect(status({ title: "Just a moment...", textLength: 60 })).toBe("blocked");
    expect(status({ html: '<script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script>' })).toBe("blocked");
    expect(status({ matchedSelectors: ["#challenge-form, #challenge-running, #cf-challenge-running, .cf-error-details"] })).toBe("blocked");
    expect(status({ headers: { "cf-mitigated": "challenge" } })).toBe("blocked");
    expect(status({ html: "Request unsuccessful. Incapsula incident ID: 123-456" })).toBe("blocked");
  });

  it("a CAPTCHA frame blocks only a page with almost no content of its own", () => {
    const frames = ["https://www.google.com/recaptcha/api2/anchor?k=abc"];
    expect(status({ frames, textLength: 80 })).toBe("blocked");
    expect(status({ frames, textLength: 5000 })).toBe("scanned"); // a contact form with reCAPTCHA
  });

  it("blocked wins over a 4xx/5xx reading as failed, and gone wins over blocked", () => {
    expect(status({ httpStatus: 500, title: "Just a moment..." })).toBe("blocked");
    expect(status({ httpStatus: 404, title: "Just a moment..." })).toBe("gone");
  });

  it("names the marker that matched", () => {
    expect(matchBlockMarker({ ...ok, title: "Attention Required! | Cloudflare" }, markers)?.id).toBe("cloudflare-title");
    expect(matchBlockMarker(ok, markers)).toBeNull();
  });

  it("every marker in the data file is a valid pattern", () => {
    for (const marker of markers.markers) {
      expect(["title", "html", "header", "frame", "selector"]).toContain(marker.where);
      if (marker.where !== "selector") expect(() => new RegExp(marker.pattern, "i")).not.toThrow();
    }
  });
});
