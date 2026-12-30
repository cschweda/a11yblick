import { contentPictureAt, readContentPicture, recordElsewhere, requestScan, elsewhereList } from "@a11yblick/db";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jpegSize } from "../../../packages/db/src/docx.ts";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { loadRuleMap, loadTrust } from "@a11yblick/scan-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testElsewhere } from "../src/elsewhere.ts";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// The worker's part of design §10.9, with the service answered by the test:
// nothing here leaves this machine.
const STORY = "https://storymaps.arcgis.com/stories/8607e513363e49f5b02a6e7d8a82432a";
let r: Rig;
let browser: Browser;
let robots = "";
let opened: string[] = [];
beforeAll(async () => {
  r = await rig();
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  await r.close();
  rmSync(root, { recursive: true });
});
const answered = () =>
  new Proxy(browser, {
    get(target, key) {
      if (key !== "newContext") return typeof (target as never)[key] === "function" ? ((target as never)[key] as (...a: unknown[]) => unknown).bind(target) : (target as never)[key];
      return async (options: never) => {
        const context = await target.newContext(options);
        await context.route("**/*", (route) => {
          opened.push(route.request().url());
          return route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="en"><title>A story</title><main><h1>A story</h1><input></main></html>' });
        });
        return context;
      };
    },
  });
const root = mkdtempSync(join(tmpdir(), "elsewhere-"));
const options = () => ({ db: r.db, shots: root, browsers: { use: (work: (b: Browser) => unknown) => work(answered()) } as never, map: loadRuleMap(), trust: loadTrust(), log: () => {}, net: { allowPrivateHosts: true, fetch: (async () => new Response(robots, { headers: { "content-type": "text/plain" } })) as typeof fetch } });

describe("content on another service", () => {
  it("is what a scan noted, and is opened at its own address", { timeout: 60_000 }, async () => {
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    expect(elsewhereList(r.db, r.siteId)).toEqual([]);
    expect(await testElsewhere(options())).toBeNull();
    const page = (r.db.prepare("select id from pages where site_id = ? order by id limit 1").get(r.siteId) as { id: number }).id;
    recordElsewhere(r.db, r.siteId, page, [], [], [STORY]);
    const issues = () => (r.db.prepare("select count(*) as n from issues").get() as { n: number }).n;
    const before = issues();
    expect(await testElsewhere(options())).toBe(STORY);
    expect(elsewhereList(r.db, r.siteId)[0]).toMatchObject({ title: "A story", problem: null, failures: [{ check: "form-label", elements: 1 }] });
    expect(opened).toContain(STORY);
    const id = elsewhereList(r.db, r.siteId)[0]!.id;
    expect(contentPictureAt(root, r.siteId, id)).not.toBeNull();
    expect(jpegSize(readContentPicture(r.db, root, r.siteId, id)!)).toMatchObject({ width: 1280 });
    expect(issues()).toBe(before);
  });

  it("is opened for its title and picture alone when it is a video, or only linked", { timeout: 60_000 }, async () => {
    const page = (r.db.prepare("select id from pages where site_id = ? order by id limit 1").get(r.siteId) as { id: number }).id;
    const video = "https://www.youtube.com/watch?v=abcdefghijk";
    recordElsewhere(r.db, r.siteId, page, [video]);
    expect(await testElsewhere(options())).toBe(video);
    const kept = elsewhereList(r.db, r.siteId)[0]!;
    expect(kept).toMatchObject({ url: video, title: "A story", elements: 0, testedAt: null });
    expect(contentPictureAt(root, r.siteId, kept.id)).not.toBeNull();
    // Nothing was tested: the page answered has a field without a name.
    expect((r.db.prepare("select failures from elsewhere where id = ?").get(kept.id) as { failures: string | null }).failures).toBeNull();
    recordElsewhere(r.db, r.siteId, page, [], [], [STORY]);
  });

  it("is not opened where the service's robots.txt says no", { timeout: 60_000 }, async () => {
    r.db.exec("update elsewhere set asked_at = null");
    opened = [];
    robots = "User-agent: *\nDisallow: /";
    await testElsewhere(options());
    expect(opened).toEqual([]);
    expect(elsewhereList(r.db, r.siteId)[0]!.problem).toMatch(/robots\.txt/);
  });

  it("is tested by the scanner itself once no scan runs", { timeout: 30_000 }, async () => {
    r.db.exec("update elsewhere set asked_at = null, problem = null");
    const worker = r.worker({ askFiles: true, net: { allowPrivateHosts: true, fetch: (async () => new Response("User-agent: *\nDisallow: /")) as typeof fetch } });
    for (let i = 0; i < 40 && !elsewhereList(r.db, r.siteId)[0]!.problem; i++) {
      await worker.tick();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(elsewhereList(r.db, r.siteId)[0]!.problem).toMatch(/robots\.txt/);
  });
});
