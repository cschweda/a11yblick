import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { beforeAll, expect, test } from "vitest";

const root = new URL("../", import.meta.url).pathname;
const read = (file: string) => readFileSync(`${root}dist/${file}`, "utf8");
const plain = (s: string) => s.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const paths = () => [...read("sitemap.xml").matchAll(/<loc>https:\/\/a11yblick\.com\/(.*?)<\/loc>/g)].map((m) => m[1]!);

beforeAll(() => {
  execFileSync("node", ["src/build.ts"], { cwd: root });
}, 60_000);

test("each page in the sitemap has a title and a description that search results show whole", () => {
  expect(paths().length).toBeGreaterThan(8);
  expect(read("sitemap.xml").match(/<lastmod>\d{4}-\d\d-\d\dT/g)).toHaveLength(paths().length);
  for (const path of paths()) {
    const html = read(`${path}index.html`);
    const title = plain(/<title>(.*?)<\/title>/.exec(html)![1]!);
    const description = plain(/<meta name="description" content="(.*?)">/.exec(html)![1]!);
    expect(title.length, title).toBeLessThanOrEqual(60);
    expect(description.length, description).toBeLessThanOrEqual(160);
  }
});

test("each page says what it is, who made it and when it changed, and names no person", () => {
  for (const path of paths()) {
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(read(`${path}index.html`))![1]!);
    const page = data["@graph"].find((x: { "@type": string }) => x["@type"] === "WebPage");
    expect(page.url).toBe(`https://a11yblick.com/${path}`);
    expect(Number.isNaN(Date.parse(page.dateModified))).toBe(false);
    expect(page.author["@id"]).toBe(data["@graph"][0]["@id"]);
    expect(JSON.stringify(data)).not.toContain('"Person"');
  }
});

test("llms.txt lists the pages, each of which exists, with what a score does not show", () => {
  const text = read("llms.txt");
  expect(text).toMatch(/^# a11yblick\n\n> /);
  expect(text).toContain("it does not show that a site is accessible");
  const listed = [...text.matchAll(/\]\(https:\/\/a11yblick\.com\/(.*?)\)/g)].map((m) => m[1]!);
  expect(listed).toEqual(paths());
  for (const path of listed) expect(existsSync(`${root}dist/${path}index.html`)).toBe(true);
});
