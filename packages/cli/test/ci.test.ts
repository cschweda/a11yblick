import { createServer } from "node:http";
import type { Server } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { loadRuleMap } from "@a11yblick/scan-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { choose, ci, markdown } from "../src/ci.ts";
import type { CiResult } from "../src/ci.ts";

// `a11yblick ci` (design §17.1): a preview beside the live site, with
// problems planted on both. Only what the live site does not have is new.

const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><header><p>Harbor County</p>`.concat(`</header><main><h1>${title}</h1>${body}</main></body></html>`);
const noAlt = (name: string) => `<img src="${PIXEL}" class="${name}" width="40" height="40">`;
const shared = noAlt("shared-banner");

// What Netlify puts on every preview: a script that adds its toolbar to the page.
const TOOLBAR = `<script async src="/.netlify/scripts/cdp"></script>`;
const LIVE: Record<string, string> = {
  "/": page("Home", `<p>Welcome.</p>${shared}`),
  "/same": page("Same", "<p>Nothing wrong here.</p>"),
  "/moved": page("Moved", noAlt("old-one")),
  "/address": page("Address", `<a href="LIVE/contact"><img src="${PIXEL}" width="20" height="20"></a>`),
  "/copy": page("Copy", noAlt("twice")),
  "/fixed": page("Fixed", noAlt("mended")),
};
const PREVIEW: Record<string, string> = {
  "/": page("Home", `<p>Welcome, and more words.</p>${shared}`),
  "/same": page("Same", `<p>Now with a picture.</p>${noAlt("brand-new @someone")}`),
  "/moved": page("Moved", `<div><p>Put in front.</p></div><section>${noAlt("old-one")}</section>`),
  "/address": page("Address", `<a href="PREVIEW/contact"><img src="${PIXEL}" width="20" height="20"></a>`),
  "/copy": page("Copy", noAlt("twice") + noAlt("twice")),
  "/fixed": page("Fixed", "<p>No picture now.</p>"),
  "/added": page("Added", `${shared}${noAlt("only-here")}`),
  "/broken": "",
};

let live: Server;
let preview: Server;
let liveAt = "";
let previewAt = "";
let browser: Browser;
let result: CiResult;
const serve = async (pages: Record<string, string>, isPreview: boolean) => {
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    if (path === "/.netlify/scripts/cdp") {
      response.writeHead(200, { "content-type": "text/javascript" });
      return response.end(`document.body.insertAdjacentHTML("beforeend", '<div>${noAlt("toolbar")}</div>')`);
    }
    if (path === "/sitemap.xml") {
      response.writeHead(200, { "content-type": "application/xml" });
      // As sites build it: the live address, on the preview too.
      return response.end(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Object.keys(pages).map((p) => `<url><loc>${liveAt}${p}</loc></url>`).join("")}</urlset>`);
    }
    const html = pages[path];
    response.writeHead(html === undefined ? 404 : html ? 200 : 500, { "content-type": "text/html; charset=utf-8" });
    response.end((html ?? page("Not found", "<p>No such page.</p>")).replaceAll("LIVE", liveAt).replaceAll("PREVIEW", previewAt).replace("</body>", `${isPreview ? TOOLBAR : ""}</body>`));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
};
const at = (server: Server) => `http://127.0.0.1:${(server.address() as { port: number }).port}`;
beforeAll(async () => {
  live = await serve(LIVE, false);
  liveAt = at(live);
  preview = await serve(PREVIEW, true);
  previewAt = at(preview);
  browser = await chromium.launch();
  result = await ci(browser, { preview: previewAt, live: liveAt, local: true });
}, 100_000);
afterAll(async () => {
  await browser?.close();
  live?.close();
  preview?.close();
});

const state = (path: string) => result.comparison.pages.find((p) => p.path === path);

describe("a preview compared with the live site", () => {
  it("finds the pages in the preview's own sitemap, a new one too", () => {
    expect(result.comparison.pages.map((p) => p.path).sort()).toEqual(Object.keys(PREVIEW).sort());
  });

  it("holds against the change only what the live site does not have", () => {
    expect(result.verdict).toBe("new-failures");
    const fresh = result.comparison.fresh.map((f) => `${f.path} ${/class="([^"@]*)/.exec(f.finding.snippet ?? "")?.[1]?.trim()}`);
    expect(new Set(fresh)).toEqual(new Set(["/same brand-new", "/copy twice", "/added only-here"]));
    // An old problem that moved in the page, or whose link names the preview's address, is still an old one.
    for (const path of ["/", "/moved", "/address"]) expect(state(path)).toMatchObject({ state: "compared", fresh: 0 });
    expect(state("/added")).toMatchObject({ state: "new" });
    expect(result.comparison.gone).toBeGreaterThan(0);
  });

  it("does not see what the hosting service adds to a preview", () => {
    expect(JSON.stringify(result.comparison)).not.toContain("toolbar");
  });

  it("says so when a page could not be tested, and never calls that clear", async () => {
    expect(state("/broken")).toMatchObject({ state: "unread" });
    const only = await ci(browser, { preview: previewAt, live: liveAt, local: true, paths: ["/broken", "/"] });
    expect(only.verdict).toBe("undecided");
    const well = await ci(browser, { preview: previewAt, live: liveAt, local: true, paths: ["/"] });
    expect(well.verdict).toBe("clear");
  }, 60_000);

  it("writes a report that names each new failure and how to fix it, and mentions nobody", () => {
    const text = markdown(result, loadRuleMap());
    expect(text).toMatch(/^### Accessibility: \d+ new failures/);
    expect(text).toContain("How to fix it:");
    expect(text).toContain("/broken");
    expect(text).not.toMatch(/compliant/i);
    // What a page says is only ever inside a fence, where GitHub notifies no one.
    expect(text.replace(/^(`{3,})[^\n]*\n[\s\S]*?\n\1$/gm, "")).not.toContain("@someone");
  });
});

it("chooses a page of each section before a second of any", () => {
  const paths = ["/", "/news/a", "/news/b", "/news/c", "/about", "/grants/a", "/grants/b"];
  expect(choose(paths, 3)).toEqual(["/", "/news/a", "/grants/a"]);
  expect(choose(paths, 50)).toEqual(paths);
});
