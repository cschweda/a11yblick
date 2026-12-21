import { describe, expect, it } from "vitest";
import { matches, parseRobots } from "../src/robots.ts";

describe("robots.txt", () => {
  it("allows everything when the file says nothing for this scanner", () => {
    const robots = parseRobots("User-agent: otherbot\nDisallow: /\n");
    expect(robots.allowed("https://x.test/anything")).toBe(true);
    expect(robots.group).toBeNull();
  });

  it("uses the group for everyone, with the longest matching rule deciding and Allow winning a tie", () => {
    const robots = parseRobots(`# a comment
User-agent: *
Disallow: /private/
Allow: /private/annual-report/
Disallow: /search
Disallow: /*.json$
Disallow: /tie
Allow: /tie
Crawl-delay: 2
Sitemap: https://x.test/sitemap.xml
`);
    expect(robots.group).toBe("*");
    expect(robots.allowed("https://x.test/")).toBe(true);
    expect(robots.allowed("https://x.test/private/")).toBe(false);
    expect(robots.allowed("https://x.test/private/board/minutes")).toBe(false);
    expect(robots.allowed("https://x.test/private/annual-report/2026")).toBe(true);
    expect(robots.allowed("https://x.test/search?q=a")).toBe(false);
    expect(robots.allowed("https://x.test/data/feed.json")).toBe(false);
    expect(robots.allowed("https://x.test/data/feed.json?x=1")).toBe(true); // $ anchors the end
    expect(robots.allowed("https://x.test/tie")).toBe(true);
    expect(robots.crawlDelayMs).toBe(2000);
    expect(robots.sitemaps).toEqual(["https://x.test/sitemap.xml"]);
  });

  it("prefers the group that names this scanner", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nUser-agent: A11yBlick\nDisallow: /drafts/\n");
    expect(robots.group).toBe("a11yblick");
    expect(robots.allowed("https://x.test/page")).toBe(true);
    expect(robots.allowed("https://x.test/drafts/one")).toBe(false);
  });

  it("an empty Disallow disallows nothing; robots.txt itself is always allowed", () => {
    expect(parseRobots("User-agent: *\nDisallow:\n").allowed("https://x.test/a")).toBe(true);
    expect(parseRobots("User-agent: *\nDisallow: /\n").allowed("https://x.test/robots.txt")).toBe(true);
    expect(parseRobots("User-agent: *\nDisallow: /\n").allowed("https://x.test/a")).toBe(false);
  });

  it("matches percent-encoded and plain spellings of the same path", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /caf%C3%A9/\n");
    expect(robots.allowed("https://x.test/café/menu")).toBe(false);
  });

  it("matches wildcards in time linear in the path", () => {
    expect(matches("/a*b*c", "/a-b-c")).toBe(true);
    expect(matches("/a*b*c$", "/a-b-c-d")).toBe(false);
    expect(matches("/*.php$", "/index.php")).toBe(true);
    expect(matches("/*.php$", "/index.php5")).toBe(false);
    expect(matches("*", "/anything")).toBe(true);
    const started = performance.now();
    expect(matches(`/${"*a".repeat(5000)}$`, `/${"a".repeat(20000)}b`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
