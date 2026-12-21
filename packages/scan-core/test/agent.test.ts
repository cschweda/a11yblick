import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import { normalize } from "../src/normalize.ts";
import type { Resolution } from "../src/normalize.ts";
import { maskText, renderSnippet } from "../src/redact.ts";
import { agent, installAgent } from "../src/render.ts";
import type { SnippetNode, TargetRef } from "../src/types.ts";
import { map } from "./helpers.ts";

// These run the real page agent in Chromium: redaction happens in the page,
// so that is where it has to be tested.

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});

async function load(body: string): Promise<void> {
  if (page) await page.close();
  page = await browser.newPage();
  await page.setContent(`<!doctype html><html lang="en"><head><title>t</title></head><body>${body}</body></html>`);
  await installAgent(page);
  await agent(page, "snapshot");
}

async function resolve(ref: TargetRef, contentSelector = ""): Promise<Resolution> {
  const [answer] = await agent<Resolution[]>(page, "resolve", [{ ref, detail: true }], contentSelector);
  return answer!;
}

const css = (selector: string): TargetRef => ({ kind: "axe", selector: [selector] });
const snippet = async (selector: string) => renderSnippet((await resolve(css(selector))).snippet as SnippetNode);

describe("redaction at capture", () => {
  it("removes value attributes", async () => {
    await load('<input id="a" type="text" name="email" value="jane@example.org">');
    const text = await snippet("#a");
    expect(text).toBe('<input id="a" type="text" name="email">');
  });

  it("removes what was typed into a field after load", async () => {
    await load('<input id="a" type="text"><textarea id="b"></textarea>');
    await page.fill("#a", "typed secret");
    await page.fill("#b", "more secret");
    expect(await snippet("#a")).not.toContain("secret");
    expect(await snippet("#b")).not.toContain("secret");
  });

  it("removes textarea and contenteditable contents", async () => {
    await load('<textarea id="a">Dear sir, my SSN is 078-05-1120</textarea><div id="b" contenteditable="true">private <b>notes</b></div>');
    expect(await snippet("#a")).toBe('<textarea id="a"></textarea>');
    expect(await snippet("#b")).toBe('<div id="b" contenteditable="true"></div>');
  });

  it("removes option values but keeps the structure", async () => {
    await load('<select id="a"><option value="secret-1">One</option><option value="secret-2" selected>Two</option></select>');
    const text = await snippet("#a");
    expect(text).not.toContain("secret");
    expect(text).toContain("<option>One</option>");
  });

  it("masks email addresses in text and in attributes", async () => {
    await load('<p id="a">Write to jane.doe+news@example.co.uk today</p><a id="b" href="mailto:jane@example.org" title="jane@example.org">Mail</a>');
    expect(await snippet("#a")).toBe('<p id="a">Write to [email] today</p>');
    expect(await snippet("#b")).toBe('<a id="b" href="mailto:[email]" title="[email]">Mail</a>');
  });

  it("masks phone numbers in text and in attributes", async () => {
    await load('<p id="a">Call (312) 555-0142 or 312.555.0143 or +1 312-555-0144</p><a id="b" href="tel:+13125550145">Call</a>');
    const text = await snippet("#a");
    expect(text).toBe('<p id="a">Call [phone] or [phone] or [phone]</p>');
    expect(await snippet("#b")).not.toMatch(/\d{7,}/);
  });

  it("leaves ordinary numbers alone", async () => {
    await load('<p id="a">In 2026, 1,204 pages and 37 sites; room 4.1.2</p>');
    expect(await snippet("#a")).toBe('<p id="a">In 2026, 1,204 pages and 37 sites; room 4.1.2</p>');
  });

  it("shortens text longer than 80 characters and keeps the structure", async () => {
    await load(`<p id="a">${"word ".repeat(40)}<a href="/x">link</a></p>`);
    const text = await snippet("#a");
    expect(text).toContain('<a href="/x">link</a>');
    const first = /^<p id="a">([^<]*)</.exec(text)![1]!;
    expect(first.length).toBe(81); // 80 characters and an ellipsis
    expect(first.endsWith("…")).toBe(true);
  });

  it("caps depth and breadth instead of copying a whole page", async () => {
    await load(`<ul id="a">${"<li><span><b><i>deep</i></b></span></li>".repeat(30)}</ul>`);
    const text = await snippet("#a");
    expect(text).toContain("<!-- 22 more -->");
    expect(text).not.toContain("<i>");
    expect(text.length).toBeLessThan(1500);
  });

  it("copies the page's outermost elements without their contents, which are the page itself", async () => {
    await load(`<main><p>text</p></main>`);
    expect(await snippet("html")).toBe(`<html lang="en"></html>`);
    expect(await snippet("head")).toBe(`<head></head>`);
    expect(await snippet("body")).toBe(`<body></body>`);
  });

  it("counts the same elements whether or not a script added a stylesheet to the head", async () => {
    await load(`<main><p>text</p></main>`);
    const before = (await agent<{ elements: number }>(page, "pageInfo", [], "")).elements;
    await page.evaluate(() => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "data:text/css,";
      document.head.appendChild(link);
    });
    expect((await agent<{ elements: number }>(page, "pageInfo", [], "")).elements).toBe(before);
    expect(before).toBe(5); // html, head, body, main, p
  });

  it("the content area's markup does not depend on how generated ids happen to be numbered", async () => {
    const table = (n: number, second = "h1") =>
      `<main><table><tr><th id="tbl${n}-h0">Task</th><th id="tbl${n}-h1">Date</th></tr><tr><td headers="tbl${n}-h0">Post</td><td headers="tbl${n}-${second}">May</td></tr></table><label for="tbl${n}-q">Q</label><input id="tbl${n}-q" aria-describedby="tbl${n}-h0 nowhere"><a href="#tbl${n}-h1">Dates</a></main>`;
    const content = async (body: string) => {
      await load(body);
      return (await agent<{ content: string }>(page, "pageInfo", [], "")).content;
    };
    const one = await content(table(1));
    expect(await content(table(2))).toBe(one);
    // A reference moved to another element is a change, and is still seen.
    expect(await content(table(1, "h0"))).not.toBe(one);
    expect(one).toContain("nowhere");
    // The page itself is left as it was.
    expect(await page.locator("th").first().getAttribute("id")).toBe("tbl1-h0");
  });

  it("the Node-side masker for engine messages uses the same patterns", async () => {
    await load("<p>x</p>");
    const sample = 'Invalid value: aria-label="call 312-555-0142 or jane@example.org"';
    expect(maskText(sample)).toBe(await agent<string>(page, "mask", sample));
    expect(maskText(sample)).toBe('Invalid value: aria-label="call [phone] or [email]"');
  });
});

describe("node identity", () => {
  it("gives the same canonical path for an axe selector and an Alfa path to the same element", async () => {
    await load('<main><p>one</p><p id="x" class="css-1a2b3c">two <b>bold</b></p></main>');
    const viaAxe = await resolve(css("#x"));
    const viaAlfa = await resolve({ kind: "alfa", path: "/html[1]/body[1]/main[1]/p[2]" });
    expect(viaAxe.path).toBe("/html[1]/body[1]/main[1]/p[2]");
    expect(viaAlfa.path).toBe(viaAxe.path);
  });

  it("resolves Alfa text, attribute and document targets to the owning element", async () => {
    await load('<main><p>one <b>two</b> three</p><span role="buton">x</span></main>');
    expect((await resolve({ kind: "alfa", path: "/html[1]/body[1]/main[1]/p[1]/text()[2]" })).path).toBe("/html[1]/body[1]/main[1]/p[1]");
    expect((await resolve({ kind: "alfa", path: "/html[1]/body[1]/main[1]/p[1]/b[1]/text()[1]" })).path).toBe("/html[1]/body[1]/main[1]/p[1]/b[1]");
    expect((await resolve({ kind: "alfa", path: "/html[1]/body[1]/main[1]/span[1]/@role" })).path).toBe("/html[1]/body[1]/main[1]/span[1]");
    expect((await resolve({ kind: "alfa", path: "/" })).path).toBe("/html[1]");
  });

  it("does not depend on ids or classes", async () => {
    await load('<div id="app-123" class="x"><input id="input-123"></div>');
    const first = (await resolve(css("#input-123"))).path;
    await load('<div id="app-456" class="y z"><input id="input-456"></div>');
    expect((await resolve(css("#input-456"))).path).toBe(first);
  });

  it("follows shadow roots and same-origin frames for both engines", async () => {
    await load('<x-host></x-host><iframe srcdoc="<p><img src=a.png></p>"></iframe><script>document.querySelector("x-host").attachShadow({mode:"open"}).innerHTML="<div><button></button></div>"</script>');
    await page.waitForFunction(() => document.querySelector("iframe")?.contentDocument?.querySelector("img"));
    await agent(page, "snapshot");
    const shadowAxe = await resolve({ kind: "axe", selector: [["x-host", "button"]] });
    const shadowAlfa = await resolve({ kind: "alfa", path: "/html[1]/body[1]/x-host[1]/shadow-root()/div[1]/button[1]" });
    expect(shadowAxe.path).toBe("/html[1]/body[1]/x-host[1]/shadow-root()/div[1]/button[1]");
    expect(shadowAlfa.path).toBe(shadowAxe.path);
    const frameAxe = await resolve({ kind: "axe", selector: ["iframe", "img"] });
    const frameAlfa = await resolve({ kind: "alfa", path: "/html[1]/body[1]/iframe[1]/document-node()/html[1]/body[1]/p[1]/img[1]" });
    expect(frameAxe.path).toBe("/html[1]/body[1]/iframe[1]/document-node()/html[1]/body[1]/p[1]/img[1]");
    expect(frameAlfa.path).toBe(frameAxe.path);
  });

  it("reports a target it cannot find, or one added after the snapshot, as unresolved", async () => {
    await load("<main><p>one</p></main>");
    expect((await resolve(css("#nope"))).path).toBeNull();
    expect((await resolve({ kind: "alfa", path: "/html[1]/body[1]/main[1]/p[7]" })).path).toBeNull();
    await page.evaluate(() => document.querySelector("main")!.insertAdjacentHTML("beforeend", '<p id="late">late</p>'));
    expect((await resolve(css("#late"))).path).toBeNull();
  });

  it("writes nothing into the page", async () => {
    await load('<main><p id="x">one</p></main>');
    const before = await page.content();
    await resolve(css("#x"));
    expect(await page.content()).toBe(before);
  });
});

describe("landmark context and content area", () => {
  it("names the nearest landmark, by element or by role", async () => {
    await load('<header><a id="a" href="/">Home</a></header><nav><a id="b" href="/x">X</a></nav><main><article><header><h2 id="c">T</h2></header></article></main><div role="contentinfo"><span id="d">f</span></div><p id="e">loose</p>');
    const landmark = async (selector: string) => (await resolve(css(selector))).landmark;
    expect(await landmark("#a")).toBe("banner");
    expect(await landmark("#b")).toBe("navigation");
    expect(await landmark("#c")).toBe("main"); // a header inside an article is not a banner
    expect(await landmark("#d")).toBe("contentinfo");
    expect(await landmark("#e")).toBe("none");
  });

  it("says whether an element is inside the content-area selector", async () => {
    await load('<header><img id="a" src="l.png"></header><main><div class="article-body"><img id="b" src="p.png"></div></main>');
    expect((await resolve(css("#a"), "main .article-body")).inContent).toBe(false);
    expect((await resolve(css("#b"), "main .article-body")).inContent).toBe(true);
    expect((await resolve(css("#b"))).inContent).toBeNull();
  });
});

describe("normalize", () => {
  it("produces the design §5.5 shape from an engine result and its resolution", async () => {
    await load('<main><img id="x" src="a.png" title="jane@example.org"></main>');
    const resolution = await resolve(css("#x"));
    const out = normalize(
      { engine: "axe", ruleId: "image-alt", outcome: "failed", target: css("#x"), message: "Fix: jane@example.org", impact: "critical" },
      resolution,
      map,
    );
    expect(out).toMatchObject({
      engine: "axe",
      ruleId: "image-alt",
      check: "image-alt",
      outcome: "failed",
      criteria: ["1.1.1"],
      level: "A",
      nodePath: "/html[1]/body[1]/main[1]/img[1]",
      snippet: '<img id="x" src="a.png" title="[email]">',
      landmark: "main",
      message: "Fix: [email]",
      impact: "critical",
    });
  });

  it("keeps an unmapped rule with no check and no criteria", () => {
    const out = normalize({ engine: "axe", ruleId: "brand-new-rule", outcome: "failed", target: null, message: "" }, null, map);
    expect(out).toMatchObject({ check: null, criteria: [], level: null, nodePath: null, hasTarget: false });
  });

  it("takes the level from the easiest criterion to meet", () => {
    const out = normalize({ engine: "alfa", ruleId: "sia-r69", outcome: "passed", target: null, message: "" }, null, map);
    expect(out.criteria).toEqual(["1.4.3", "1.4.6"]);
    expect(out.level).toBe("AA");
  });
});
