import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { isPrivateAddress } from "@a11yblick/net-policy";
import { inScope, normalizeUrl, parseSitemap, readSitemap, slashTwin } from "../src/sitemap.ts";

describe("slashTwin", () => {
  it("gives the other spelling of a page address, and none where there is none", () => {
    expect(slashTwin("https://example.org/about")).toBe("https://example.org/about/");
    expect(slashTwin("https://example.org/about/")).toBe("https://example.org/about");
    expect(slashTwin("https://example.org/news/?page=2")).toBe("https://example.org/news?page=2");
    expect(slashTwin("https://example.org/")).toBeNull();
    expect(slashTwin("https://example.org/report.html")).toBeNull();
    expect(slashTwin("not a url")).toBeNull();
  });
});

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
    expect(inScope("https://example.org/docs", "https://example.org/docs/")).toBe(true);
    expect(inScope("https://example.org/doc", "https://example.org/docs/")).toBe(false);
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

const publicLookup = async () => ["93.184.216.34"];

function fakeFetch(files: Record<string, string | Buffer | number | { redirect: string }>, asked: string[] = []): typeof fetch {
  return (async (input: string | URL | Request) => {
    asked.push(String(input));
    const body = files[String(input)];
    if (body && typeof body === "object" && "redirect" in body) return new Response(null, { status: 302, headers: { location: body.redirect } });
    if (body === undefined) return new Response("no", { status: 404 });
    if (typeof body === "number") return new Response("no", { status: body });
    return new Response(typeof body === "string" ? body : new Uint8Array(body as Buffer));
  }) as typeof fetch;
}

describe("readSitemap", () => {
  it("follows an index, keeps order, and drops duplicates and other sites", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", {
      lookup: publicLookup,
      fetch: fakeFetch({
        "https://example.org/sitemap.xml": `<sitemapindex><sitemap><loc>https://example.org/a.xml</loc></sitemap><sitemap><loc>https://example.org/b.xml.gz</loc></sitemap><sitemap><loc>https://example.org/missing.xml</loc></sitemap></sitemapindex>`,
        "https://example.org/a.xml": urlset(["https://example.org/", "https://example.org/about?utm_source=x", "https://elsewhere.test/x"]),
        "https://example.org/b.xml.gz": gzipSync(urlset(["https://example.org/about", "https://www.example.org/news#top"])),
      }),
    });
    expect(result.urls.map((u) => u.loc)).toEqual(["https://example.org/", "https://example.org/about", "https://www.example.org/news"]);
    expect(result.urls[0]!.lastmod).toBe("2026-01-02");
    expect(result).toMatchObject({ outOfScope: 1, duplicates: 1, capped: false, partial: true });
    expect(result.files).toHaveLength(3);
    expect(result.problems).toEqual([{ url: "https://example.org/missing.xml", problem: "HTTP 404" }]);
  });

  it("stops at the page cap and says so", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", { max: 2, lookup: publicLookup, fetch: fakeFetch({ "https://example.org/sitemap.xml": urlset(["https://example.org/1", "https://example.org/2", "https://example.org/3"]) }) });
    expect(result.urls).toHaveLength(2);
    expect(result.capped).toBe(true);
  });

  it("says when a part of an index was left out, and not when all of it was read", async () => {
    const read = async (maxFiles: number) => {
      const parts = Object.fromEntries([1, 2, 3].map((n) => [`https://example.org/${n}.xml`, urlset([`https://example.org/${n}`])]));
      return readSitemap("https://example.org/sitemap.xml", { maxFiles, lookup: publicLookup, fetch: fakeFetch({ "https://example.org/sitemap.xml": `<sitemapindex>${Object.keys(parts).map((p) => `<sitemap><loc>${p}</loc></sitemap>`).join("")}</sitemapindex>`, ...parts }) });
    };
    expect(await read(4)).toMatchObject({ partial: false, problems: [] });
    expect(await read(3)).toMatchObject({ partial: true });
  });

  it("reads no more of a file than the protocol allows, notes no more files than it can read, and says so", async () => {
    const many = "<sitemap><loc>https://example.org/part.xml</loc></sitemap>".repeat(50_001);
    const asked: string[] = [];
    const answers = fakeFetch({ "https://example.org/sitemap.xml": `<sitemapindex>${many}</sitemapindex>`, "https://example.org/part.xml": `<sitemapindex>${Array.from({ length: 200 }, (_, n) => `<sitemap><loc>https://example.org/${n}.xml</loc></sitemap>`).join("")}</sitemapindex>` });
    const result = await readSitemap("https://example.org/sitemap.xml", { maxFiles: 5, lookup: publicLookup, fetch: ((url: string, init: RequestInit) => (asked.push(String(url)), answers(url, init))) as typeof fetch });
    expect(result.partial).toBe(true);
    expect(result.problems[0]!.problem).toMatch(/more than 50000 entries/);
    expect(result.problems.at(-1)!.problem).toMatch(/more than 5 sitemap files/);
    expect(new Set(asked).size).toBe(5);
    expect(parseSitemap("https://example.org/a\n".repeat(4), 3)).toMatchObject({ cut: true, entries: { length: 3 } });
  });

  it("does not loop on an index that lists itself", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", { lookup: publicLookup, fetch: fakeFetch({ "https://example.org/sitemap.xml": `<sitemapindex><sitemap><loc>https://example.org/sitemap.xml</loc></sitemap></sitemapindex>` }) });
    expect(result.urls).toEqual([]);
    expect(result.files).toHaveLength(1);
  });

  it("reports a sitemap it cannot read instead of throwing", async () => {
    const result = await readSitemap("https://example.org/sitemap.xml", { lookup: publicLookup, fetch: fakeFetch({ "https://example.org/sitemap.xml": 503 }) });
    expect(result.urls).toEqual([]);
    expect(result.problems).toEqual([{ url: "https://example.org/sitemap.xml", problem: "HTTP 503" }]);
  });

  it("never reads a sitemap file from another host, however it is reached", async () => {
    const asked: string[] = [];
    const result = await readSitemap("https://example.org/sitemap.xml", {
      lookup: publicLookup,
      fetch: fakeFetch(
        {
          "https://example.org/sitemap.xml": `<sitemapindex><sitemap><loc>http://169.254.169.254/latest/meta-data/</loc></sitemap><sitemap><loc>https://internal.corp.test/s.xml</loc></sitemap><sitemap><loc>https://example.org/hop.xml</loc></sitemap><sitemap><loc>file:///etc/passwd</loc></sitemap></sitemapindex>`,
          "https://example.org/hop.xml": { redirect: "http://127.0.0.1:8080/admin" },
        },
        asked,
      ),
    });
    expect(asked).toEqual(["https://example.org/sitemap.xml", "https://example.org/hop.xml"]);
    expect(result.urls).toEqual([]);
    expect(result.problems.map((p) => p.problem)).toEqual([expect.stringMatching(/another host/), expect.stringMatching(/another host/), expect.stringMatching(/another host/)]);
  });

  it("refuses a host that resolves to a private address, unless the site is declared local", async () => {
    const files = { "https://example.org/sitemap.xml": urlset(["https://example.org/a"]) };
    for (const address of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "fd00::1", "::ffff:192.168.1.1"]) {
      const asked: string[] = [];
      const result = await readSitemap("https://example.org/sitemap.xml", { lookup: async () => ["93.184.216.34", address], fetch: fakeFetch(files, asked) });
      expect(asked, address).toEqual([]);
      expect(result.problems[0]!.problem, address).toMatch(/private or local/);
    }
    const local = await readSitemap("https://example.org/sitemap.xml", { allowPrivateHosts: true, lookup: async () => ["127.0.0.1"], fetch: fakeFetch(files) });
    expect(local.urls).toHaveLength(1);
  });

  it("follows a redirect that stays on the site, and gives up on a loop", async () => {
    const ok = await readSitemap("https://example.org/sitemap.xml", {
      lookup: publicLookup,
      fetch: fakeFetch({ "https://example.org/sitemap.xml": { redirect: "https://www.example.org/sitemap_index.xml" }, "https://www.example.org/sitemap_index.xml": urlset(["https://example.org/a"]) }),
    });
    expect(ok.urls).toHaveLength(1);
    const loop = await readSitemap("https://example.org/sitemap.xml", { lookup: publicLookup, fetch: fakeFetch({ "https://example.org/sitemap.xml": { redirect: "https://example.org/sitemap.xml" } }) });
    expect(loop.problems[0]!.problem).toMatch(/too many redirects/);
  });

  it("stops reading a response at the size limit instead of buffering it", async () => {
    let sent = 0;
    const endless = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            sent += 1024 * 1024;
            controller.enqueue(new Uint8Array(1024 * 1024));
          },
        }),
      )) as unknown as typeof fetch;
    const result = await readSitemap("https://example.org/sitemap.xml", { lookup: publicLookup, fetch: endless });
    expect(result.problems[0]!.problem).toMatch(/larger than 50 MB/);
    expect(sent).toBeLessThan(60 * 1024 * 1024);
  });
});

describe("isPrivateAddress", () => {
  it("knows which addresses are not public websites", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fc00::1", "::ffff:10.0.0.1", "not-an-ip"]) expect(isPrivateAddress(a), a).toBe(true);
    // IPv6: only global unicast is public; tunnels and translations of IPv4 are not.
    for (const a of ["64:ff9b:1::a00:5", "64:ff9b::7f00:1", "2002:7f00:1::", "::7f00:1", "fec0::1", "::ffff:7f00:1", "2001::1", "2001:db8::1", "3fff::1", "ff02::1", "100::1"]) expect(isPrivateAddress(a), a).toBe(true);
    for (const a of ["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700:4700::1111", "2a00:1450:4001::64", "::ffff:8.8.8.8"]) expect(isPrivateAddress(a), a).toBe(false);
  });
});

describe("parseSitemap on hostile input", () => {
  it("takes time in proportion to the size of the file", () => {
    // Shapes that make a backtracking parser crawl: openings that never close.
    const n = 200_000;
    for (const hostile of ["<urlset>" + "<url>".repeat(n), "<urlset>" + "<url><loc>".repeat(n), "<!--".repeat(n), "<urlset>" + "<".repeat(n), "<urlset><url><loc>" + "<![CDATA[".repeat(n)]) {
      const started = performance.now();
      expect(parseSitemap(hostile).entries.length).toBeLessThanOrEqual(1);
      expect(performance.now() - started).toBeLessThan(1500);
    }
  });

  it("ignores an unclosed entry and keeps the complete ones", () => {
    expect(parseSitemap("<urlset><url><loc>https://example.org/a</loc></url><url><loc>https://example.org/b").entries.map((e) => e.loc)).toEqual(["https://example.org/a"]);
  });
});

describe("readSitemap over a real connection", () => {
  it("connects only to an address it has checked: a name that resolves privately is refused at the socket", async () => {
    const { createServer } = await import("node:http");
    let hits = 0;
    const server = createServer((_, response) => {
      hits++;
      response.end(urlset(["http://sitemap.test/a"]));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      // The name resolves to this machine. Without the local declaration the
      // socket's own lookup refuses it, so nothing is ever sent.
      const refused = await readSitemap(`http://sitemap.test:${port}/sitemap.xml`, { lookup: async () => ["127.0.0.1"] });
      expect(refused.problems[0]!.problem).toMatch(/private or local/);
      expect(hits).toBe(0);
      // A rebinding name: public on a first look, private when the connection
      // is made. There is only one look, at connect time, so it is refused.
      let asked = 0;
      const rebinding = await readSitemap(`http://sitemap.test:${port}/sitemap.xml`, { lookup: async () => (asked++ === 0 ? ["127.0.0.1"] : ["93.184.216.34"]) });
      expect(rebinding.problems[0]!.problem).toMatch(/private or local/);
      expect(asked).toBe(1);
      expect(hits).toBe(0);
      const local = await readSitemap(`http://sitemap.test:${port}/sitemap.xml`, { allowPrivateHosts: true, lookup: async () => ["127.0.0.1"] });
      expect(local.urls.map((u) => u.loc)).toEqual(["http://sitemap.test/a"]);
      expect(hits).toBe(1);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe("readSitemap within the caller's limits", () => {
  const index = (n: number) => `<sitemapindex>${Array.from({ length: n }, (_, i) => `<sitemap><loc>https://example.org/part-${i}.xml</loc></sitemap>`).join("")}</sitemapindex>`;
  const serve = (onPart: () => void) =>
    (async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      if (path === "/sitemap.xml") return new Response(index(10));
      onPart();
      return new Response(`<urlset><url><loc>https://example.org${path.replace(".xml", "")}</loc></url></urlset>`);
    }) as typeof fetch;
  const lookup = async () => ["93.184.216.34"];

  it("stops inside an index when asked to, keeping what was read", async () => {
    let parts = 0;
    const result = await readSitemap("https://example.org/sitemap.xml", { fetch: serve(() => parts++), lookup, stop: () => parts >= 3 });
    expect(parts).toBe(3);
    expect(result.urls).toHaveLength(3);
    expect(result.problems.at(-1)!.problem).toBe("not read: the scan was stopped");
    expect(result.partial).toBe(true);
  });

  it("stops inside an index when its time runs out", async () => {
    let parts = 0;
    const controller = new AbortController();
    const result = await readSitemap("https://example.org/sitemap.xml", { fetch: serve(() => (++parts === 2 ? controller.abort() : undefined)), lookup, signal: controller.signal });
    expect(parts).toBe(2);
    expect(result.problems.at(-1)!.problem).toBe("not read: the time allowed for reading sitemaps ran out");
    expect(result.partial).toBe(true);
  });
});

