import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cancelScan, deleteSite, homePictureAt, markProofPages, readProofPicture, isHome, readFocus, readUnread, readHomePicture, readShot, requestScan, saveHomePicture, shotOf, shotRoot, siteScore, tidyShots } from "@a11yblick/db";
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

const all = () => (existsSync(join(root, String(r.siteId))) ? readdirSync(join(root, String(r.siteId))) : []);
// The pages' own pictures; those of keyboard focus (design §5.10) are PNGs beside them.
const files = () => all().filter((name) => !name.endsWith(".png") && name !== "home.jpg");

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
    // An old picture of the home page: every full scan takes a new one in its place.
    saveHomePicture(root, r.siteId, Buffer.from("ffd8ff00", "hex"));
    utimesSync(join(root, String(r.siteId), "home.jpg"), 1, 1);
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker({ shots: root }).drain();
    expect(siteScore(r.db, r.siteId).score).toBe(score);
    const scanned = r.db.prepare("select id from pages where site_id = ? and latest_status = 'scanned'").all(r.siteId) as { id: number }[];
    const others = r.db.prepare("select id from pages where site_id = ? and coalesce(latest_status, '') != 'scanned'").all(r.siteId) as { id: number }[];
    expect(scanned.length).toBeGreaterThan(5);
    expect(files().sort()).toEqual(scanned.map((p) => `${p.id}.jpg`).sort());
    for (const page of others) expect(shotOf(r.db, root, page.id)).toBeNull();

    // And one small one of the home page, for the site's card.
    expect(homePictureAt(root, r.siteId)).toBeGreaterThan(Date.now() - 300_000);
    expect(readHomePicture(root, r.siteId)!.length).toBeGreaterThan(2000);
    expect(readHomePicture(root, r.siteId)!.length).toBeLessThan(400_000);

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

  it("only a real picture inside the folder is ever read out: no link, nothing that is not a JPEG", () => {
    const [first, second, third] = r.db.prepare("select id from pages where site_id = ? and latest_status = 'scanned' order by id").all(r.siteId) as { id: number }[];
    const dir = join(root, String(r.siteId));
    expect(readShot(r.db, root, first!.id)!.subarray(0, 3).toString("hex")).toBe("ffd8ff");
    // A link to a file elsewhere, where a picture should be.
    const secret = join(r.dir, "secret.jpg");
    writeFileSync(secret, Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.from("not for anyone")]));
    rmSync(join(dir, `${first!.id}.jpg`));
    symlinkSync(secret, join(dir, `${first!.id}.jpg`));
    expect(readShot(r.db, root, first!.id)).toBeNull();
    // A file that is not a JPEG.
    writeFileSync(join(dir, `${second!.id}.jpg`), "<html>");
    expect(readShot(r.db, root, second!.id)).toBeNull();
    // A pipe: reading it would wait for ever for something to write to it.
    rmSync(join(dir, `${second!.id}.jpg`));
    execFileSync("mkfifo", [join(dir, `${second!.id}.jpg`)]);
    expect(readShot(r.db, root, second!.id)).toBeNull();
    // A record that is not what the worker writes.
    r.db.prepare("update pages set shot = ? where id = ?").run(JSON.stringify({ at: "now", width: "1280 / 1; background: red", height: 1, marks: [] }), third!.id);
    expect(shotOf(r.db, root, third!.id)).toBeNull();
    expect(readShot(r.db, root, third!.id)).toBeNull();
  });

  it("an element seen with and without focus: two PNG files for each such item, and no others", () => {
    const items = r.db.prepare("select id, page_id, node_path, focus_seen from review_items where site_id = ? and focus is not null").all(r.siteId) as { id: number; page_id: number; node_path: string; focus_seen: string }[];
    expect(all().filter((name) => name.endsWith(".png") && !name.endsWith("-image.png")).length).toBe(new Set(items.map((i) => `${i.page_id} ${i.node_path}`)).size * 2);
    for (const item of items) for (const view of ["before", "after"] as const) expect(readFocus(r.db, root, item.id, view)!.subarray(1, 4).toString()).toBe("PNG");
    const other = r.db.prepare("select id from review_items where site_id = ? and focus is null limit 1").get(r.siteId) as { id: number };
    expect(readFocus(r.db, root, other.id, "after")).toBeNull();
    console.log("focus items on the demo site:", items.length);
  });

  it("an element too wide for a narrow window: one PNG file for each such item, as it looks there", () => {
    const items = r.db.prepare("select id, picture from review_items where site_id = ? and check_id = 'too-wide'").all(r.siteId) as { id: number; picture: string | null }[];
    expect(items.length).toBeGreaterThan(0);
    expect(all().filter((name) => name.endsWith("-image.png")).length).toBe(items.length);
    for (const item of items) {
      expect((JSON.parse(item.picture!) as { width: number }).width).toBeLessThanOrEqual(320);
      expect(readUnread(r.db, root, item.id)!.subarray(1, 4).toString()).toBe("PNG");
    }
  });

  it("scanning again replaces them: still one for each page", async () => {
    const before = files().length;
    requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
    await r.worker({ shots: root }).drain();
    expect(files().length).toBe(before);
    expect(files().every((name) => name.endsWith(".jpg"))).toBe(true);
  }, 240_000);

  // The owner's decision, December 27, 2026: every scan, full or partial, takes a new picture of the home page.
  const aged = () => utimesSync(join(root, String(r.siteId), "home.jpg"), 1, 1);
  const fresh = (since: number) => (homePictureAt(root, r.siteId) ?? 0) >= since && readHomePicture(root, r.siteId)!.length > 2000;
  const last = () => r.db.prepare("select state, pages_done from scans order by id desc limit 1").get() as { state: string; pages_done: number };

  it("a night when nothing changed takes a new picture of the home page, and reads no page more for it", async () => {
    const night = async () => {
      const since = Date.now();
      requestScan(r.db, r.siteId, { type: "incremental", trigger: "schedule", by: "schedule" });
      await r.worker({ shots: root }).drain();
      expect(fresh(since)).toBe(true);
      return last().pages_done;
    };
    aged();
    const first = await night();
    rmSync(join(root, String(r.siteId), "home.jpg"));
    expect(await night()).toBe(first);
  }, 240_000);

  it("scanning one other page again takes a new picture of the home page, and leaves the home page's result alone", async () => {
    const home = () => r.db.prepare("select p.id, p.latest_scanned_result_id as result, p.shot from pages p join sites s on s.id = p.site_id where p.site_id = ? and p.url = s.base_url").get(r.siteId);
    const before = home();
    const score = siteScore(r.db, r.siteId).score;
    aged();
    const since = Date.now();
    requestScan(r.db, r.siteId, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
    await r.worker({ shots: root, concurrency: 1 }).drain();
    expect(last()).toMatchObject({ state: "completed", pages_done: 1 });
    expect(fresh(since)).toBe(true);
    expect(home()).toEqual(before);
    expect(siteScore(r.db, r.siteId).score).toBe(score);
  }, 240_000);

  it("a home page the site's settings leave out is not opened for a picture; the scan ends as it would", async () => {
    aged();
    r.db.prepare("update sites set scope = ? where id = ?").run(JSON.stringify({ include: ["/hours/"] }), r.siteId);
    try {
      requestScan(r.db, r.siteId, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
      await r.worker({ shots: root }).drain();
      expect(last().state).toBe("completed");
      expect(homePictureAt(root, r.siteId)).toBe(1000);
    } finally {
      r.db.prepare("update sites set scope = '{}' where id = ?").run(r.siteId);
    }
  }, 240_000);

  it("the picture is taken after the scan has ended, so nobody waits for it, and it cannot undo a cancelled scan", async () => {
    aged();
    r.events.length = 0;
    const opened: { path: string; state: string }[] = [];
    r.db.prepare("update sites set crawl_delay_ms = 1000 where id = ?").run(r.siteId);
    const worker = r.worker({ shots: root, log: (event: Record<string, unknown>) => { if (event.event === "page") opened.push({ path: new URL(String(event.url)).pathname, state: last().state }); } });
    try {
      requestScan(r.db, r.siteId, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
      const running = worker.drain();
      const before = homePictureAt(root, r.siteId);
      while (last().state !== "completed") await new Promise((resolve) => setTimeout(resolve, 5));
      expect(homePictureAt(root, r.siteId)).toBe(before);
      const id = (r.db.prepare("select max(id) as id from scans").get() as { id: number }).id;
      expect(cancelScan(r.db, id)).toBe(false);
      await running;
      expect(homePictureAt(root, r.siteId)).toBeGreaterThan(before!);
      expect(opened.map((o) => o.path)).toEqual(["/hours/"]);
      expect(last().state).toBe("completed");
      // Cancelled as its last page is being stored: cancelled it is.
      const other = r.worker({ shots: root, log: (event: Record<string, unknown>) => { if (event.event === "page") cancelScan(r.db, (r.db.prepare("select max(id) as id from scans").get() as { id: number }).id); } });
      requestScan(r.db, r.siteId, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
      await other.drain();
      expect(last().state).toBe("cancelled");
    } finally {
      r.db.prepare("update sites set crawl_delay_ms = 0 where id = ?").run(r.siteId);
    }
  }, 240_000);

  it("a home page an admin set aside is not opened for a picture", async () => {
    aged();
    const home = r.db.prepare("select p.id from pages p join sites s on s.id = p.site_id where p.site_id = ? and p.url = s.base_url").get(r.siteId) as { id: number };
    r.db.prepare("update pages set set_aside_at = '2026-12-27T00:00:00.000Z', set_aside_by = 'test', set_aside_reason = 'test' where id = ?").run(home.id);
    try {
      requestScan(r.db, r.siteId, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
      await r.worker({ shots: root }).drain();
      expect(last().state).toBe("completed");
      expect(homePictureAt(root, r.siteId)).toBe(1000);
    } finally {
      r.db.prepare("update pages set set_aside_at = null, set_aside_by = null, set_aside_reason = null where id = ?").run(home.id);
    }
  }, 240_000);

  it("a home page that does not load is tried once, and the scan ends without its picture", async () => {
    aged();
    r.events.length = 0;
    r.db.prepare("update sites set base_url = ? where id = ?").run(`${r.demo.origin}/no-such-home/`, r.siteId);
    try {
      requestScan(r.db, r.siteId, { type: "urls", urls: [`${r.demo.origin}/hours/`], trigger: "user", by: "test" });
      await r.worker({ shots: root }).drain();
      expect(last().state).toBe("completed");
      expect(r.events.filter((e) => e.event === "home-picture-not-taken")).toHaveLength(1);
      expect(homePictureAt(root, r.siteId)).toBe(1000);
    } finally {
      r.db.prepare("update sites set base_url = ? where id = ?").run(`${r.demo.origin}/`, r.siteId);
    }
  }, 240_000);

  it("a page chosen for Proof is read again on a night when nothing changed, once, for a clean picture of it", async () => {
    const night = async () => {
      requestScan(r.db, r.siteId, { type: "incremental", trigger: "schedule", by: "schedule" });
      await r.worker({ shots: root }).drain();
      return (r.db.prepare("select pages_done from scans order by id desc limit 1").get() as { pages_done: number }).pages_done;
    };
    const before = await night();
    const page = r.db.prepare("select p.id, p.url from pages p join sites s on s.id = p.site_id where p.site_id = ? and p.latest_status = 'scanned' and p.content_hash is not null and p.url != s.base_url order by p.id limit 1").get(r.siteId) as { id: number; url: string };
    expect(readProofPicture(r.db, root, page.id)).toBeNull();
    markProofPages(r.db, [{ siteId: r.siteId, url: page.url }]);
    expect(await night()).toBe(before + 1);
    expect(readProofPicture(r.db, root, page.id)!.length).toBeGreaterThan(2000);
    expect(await night()).toBe(before);
    expect(tidyShots(r.db, root)).toBe(0);
    // No longer chosen: not read any more, and cleared away.
    markProofPages(r.db, []);
    expect(readProofPicture(r.db, root, page.id)).toBeNull();
    expect(tidyShots(r.db, root)).toBe(1);
  }, 240_000);

  it("the home page is where the site begins, however its address is written", () => {
    expect(isHome("https://x.test/", "https://x.test")).toBe(true);
    expect(isHome("https://x.test/docs/", "http://x.test/docs")).toBe(true);
    expect(isHome("https://x.test/docs/a", "https://x.test/docs")).toBe(false);
    expect(isHome("not an address", "https://x.test")).toBe(false);
  });

  it("a link in place of the home picture is not followed", () => {
    const file = join(root, String(r.siteId), "home.jpg");
    rmSync(file);
    symlinkSync(shotOf(r.db, root, (r.db.prepare("select id from pages where shot is not null limit 1").get() as { id: number }).id)!.file, file);
    expect(homePictureAt(root, r.siteId)).toBeNull();
    expect(readHomePicture(root, r.siteId)).toBeNull();
  });

  it("a deleted site's pictures go with it", () => {
    expect(tidyShots(r.db, root)).toBe(0);
    const count = all().length;
    deleteSite(r.db, r.siteId);
    expect(tidyShots(r.db, root)).toBe(count);
    expect(existsSync(join(root, String(r.siteId)))).toBe(false);
  });
});
