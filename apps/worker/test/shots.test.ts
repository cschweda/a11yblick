import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { deleteSite, requestScan, shotOf, shotRoot, siteScore, tidyShots } from "@a11yblick/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// Page pictures (design §5.6), end to end: the worker takes one for each
// scanned page and keeps it beside the database; one for each page, however
// often it is scanned.

let r: Rig;
let root = "";
beforeAll(async () => {
  r = await rig();
  root = shotRoot(r.dbPath);
}, 60_000);
afterAll(async () => {
  await r.close();
});

const files = () => (existsSync(join(root, String(r.siteId))) ? readdirSync(join(root, String(r.siteId))) : []);

describe("page pictures", () => {
  let score: number | null = null;

  it("none are taken unless the worker is given somewhere to keep them", async () => {
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    score = siteScore(r.db, r.siteId).score;
    expect(score).not.toBeNull();
    expect(files()).toEqual([]);
  }, 240_000);

  it("one for each scanned page, its outlines on the elements the issues name; the score is the same", async () => {
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker({ shots: root }).drain();
    expect(siteScore(r.db, r.siteId).score).toBe(score);
    const scanned = r.db.prepare("select id from pages where site_id = ? and latest_status = 'scanned'").all(r.siteId) as { id: number }[];
    const others = r.db.prepare("select id from pages where site_id = ? and coalesce(latest_status, '') != 'scanned'").all(r.siteId) as { id: number }[];
    expect(scanned.length).toBeGreaterThan(5);
    expect(files().sort()).toEqual(scanned.map((p) => `${p.id}.jpg`).sort());
    for (const page of others) expect(shotOf(r.db, root, page.id)).toBeNull();

    // Every outline is on an element that an open, failing occurrence on that page names.
    let marks = 0;
    for (const page of scanned) {
      const shot = shotOf(r.db, root, page.id)!;
      expect(statSync(shot.file).size).toBeGreaterThan(2000);
      const paths = new Set((r.db.prepare("select node_path from occurrences where page_id = ? and state = 'open'").all(page.id) as { node_path: string | null }[]).map((o) => o.node_path));
      for (const mark of shot.marks) {
        expect(paths.has(mark.path)).toBe(true);
        marks++;
      }
    }
    expect(marks).toBeGreaterThan(10);
  }, 240_000);

  it("scanning again replaces them: still one for each page", async () => {
    const before = files().length;
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker({ shots: root }).drain();
    expect(files().length).toBe(before);
    expect(files().every((name) => name.endsWith(".jpg"))).toBe(true);
  }, 240_000);

  it("a deleted site's pictures go with it", () => {
    expect(tidyShots(r.db, root)).toBe(0);
    const count = files().length;
    deleteSite(r.db, r.siteId);
    expect(tidyShots(r.db, root)).toBe(count);
    expect(existsSync(join(root, String(r.siteId)))).toBe(false);
  });
});
