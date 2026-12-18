import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inScope, normalizeUrl, parseSitemap, readSitemap } from "../src/sitemap.ts";

describe("normalizeUrl", () => {
  it("strips tracking parameters, sorts the query, and drops the fragment", () => {
    expect(normalizeUrl("https://Example.org/news?utm_source=x&b=2&a=1&fbclid=abc#top")).toBe("https://example.org/news?a=1&b=2");
  });
  it("keeps parameters that select content", () => {
    expect(normalizeUrl("https://example.org/search?q=grants&page=2")).toBe("https://example.org/search?page=2&q=grants");
  });
  it("keeps a hash route only when the site routes by hash", () => {
    expect(normalizeUrl("https://example.org/#/about")).toBe("https://example.org/");
    expect(normalizeUrl("https://example.org/#/about", { hashRouting: true })).toBe("https://example.org/#/about");
    expect(normalizeUrl("https://example.org/page#section", { hashRouting: true })).toBe("https://example.org/page");
  });
  it("gives one spelling for the same page", () => {
    expect(normalizeUrl("HTTPS://EXAMPLE.org:443")).toBe("https://example.org/");
    expect(normalizeUrl("https://user:pw@example.org/a")).toBe("https://example.org/a");
  });
  it("refuses what is not a web address", () => {
    for (const bad of ["mailto:a@example.org", "javascript:void(0)", "tel:+15555550100", "not a url", "ftp://example.org/x"]) expect(normalizeUrl(bad), bad).toBeNull();
  });
});

describe("inScope", () => {
  it("is the same host, with or without www, under the base path", () => {
    expect(inScope("https://www.example.org/a", "https://example.org/")).toBe(true);
    expect(inScope("http://example.org/a", "https://www.example.org/")).toBe(true);
    expect(inScope("https://other.example.org/a", "https://example.org/")).toBe(false);
    expect(inScope("https://example.org.evil.test/a", "https://example.org/")).toBe(false);
    expect(inScope("https://example.org/docs/a", "https://example.org/docs/")).toBe(true);
    expect(inScope("https://example.org/docs", "https://example.org/docs")).toBe(true);
    expect(inScope("https://example.org/docs-old/a", "https://example.org/docs")).toBe(false);
    expect(inScope("https://example.org/blog/a", "https://example.org/docs/")).toBe(false);
  });
});

const urlset = (locs: string[]) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<url><loc>${l}</loc><lastmod>2026-01-02</lastmod></url>`).join("\n")}</urlset>`;

describe("parseSitemap", () => {
  it("reads a urlset with lastmod, entities and CDATA", () => {
    const xml = `<urlset><url><loc> https://example.org/a?x=1&amp;y=2 </loc><lastmod>2026-03-04</lastmod></url><url><loc><![CDATA[https://example.org/b]]></loc></url><!-- <url><loc>https://example.org/hidden</loc></url> --></urlset>`;
    expect(parseSitemap(xml)).toEqual({ kind: "urlset", entries: [{ loc: "https://example.org/a?x=1&y=2", lastmod: "2026-03-04" }, { loc: "https://example.org/b", lastmod: null }] });
  });
  it("reads a sitemap index", () => {
    expect(parseSitemap(`<sitemapindex><sitemap><loc>https://example.org/s1.xml</loc></sitemap><sitemap><loc>https://example.org/s2.xml</loc></sitemap></sitemapindex>`)).toMatchObject({ kind: "index", entries: [{ loc: "https://example.org/s1.xml" }, { loc: "https://example.org/s2.xml" }] });
  });
  it("takes the page's address, not an image's", () => {
    const xml = `<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><image:image><image:loc>https://cdn.example.org/a.jpg</image:loc></image:image><loc>https://example.org/a</loc></url></urlset>`;
    expect(parseSitemap(xml).entries.map((e) => e.loc)).toEqual(["https://example.org/a"]);
  });
  it("accepts namespaced tags and a plain list", () => {
    expect(parseSitemap(`<sm:urlset xmlns:sm="x"><sm:url><sm:loc>https://example.org/a</sm:loc></sm:url></sm:urlset>`).entries).toHaveLength(1);
    expect(parseSitemap("https://example.org/a\n\nhttps://example.org/b\nnot a url\n").entries.map((e) => e.loc)).toEqual(["https://example.org/a", "https://example.org/b"]);
  });
});

function fakeFetch(files: Record<string, string | Buffer | number>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const body = files[String(input)];
    if (body === undefined) return new Response("no", { status: 404 });
    if (typeof body === "number") return new Response("no", { status: body });
    return new Response(typeof body === "string" ? body : new Uint8Array(body));
  }) as typeof fetch;
}

describe("readSitemap", () => {
  it("follows an index, keeps order, and drops duplicates and other sites", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", {
      fetch: fakeFetch({
        "https://example.org/sitemap.xml": `<sitemapindex><sitemap><loc>https://example.org/a.xml</loc></sitemap><sitemap><loc>https://example.org/b.xml.gz</loc></sitemap><sitemap><loc>https://example.org/missing.xml</loc></sitemap></sitemapindex>`,
        "https://example.org/a.xml": urlset(["https://example.org/", "https://example.org/about?utm_source=x", "https://elsewhere.test/x"]),
        "https://example.org/b.xml.gz": gzipSync(urlset(["https://example.org/about", "https://www.example.org/news#top"])),
      }),
    });
    expect(result.urls.map((u) => u.loc)).toEqual(["https://example.org/", "https://example.org/about", "https://www.example.org/news"]);
    expect(result.urls[0]!.lastmod).toBe("2026-01-02");
    expect(result).toMatchObject({ outOfScope: 1, duplicates: 1, capped: false });
    expect(result.files).toHaveLength(3);
    expect(result.problems).toEqual([{ url: "https://example.org/missing.xml", problem: "HTTP 404" }]);
  });

  it("stops at the page cap and says so", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", { max: 2, fetch: fakeFetch({ "https://example.org/sitemap.xml": urlset(["https://example.org/1", "https://example.org/2", "https://example.org/3"]) }) });
    expect(result.urls).toHaveLength(2);
    expect(result.capped).toBe(true);
  });

  it("does not loop on an index that lists itself", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", { fetch: fakeFetch({ "https://example.org/sitemap.xml": `<sitemapindex><sitemap><loc>https://example.org/sitemap.xml</loc></sitemap></sitemapindex>` }) });
    expect(result.urls).toEqual([]);
    expect(result.files).toHaveLength(1);
  });

  it("reports a sitemap it cannot read instead of throwing", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", { fetch: fakeFetch({ "https://example.org/sitemap.xml": 503 }) });
    expect(result.urls).toEqual([]);
    expect(result.problems).toEqual([{ url: "https://example.org/sitemap.xml", problem: "HTTP 503" }]);
  });
});
