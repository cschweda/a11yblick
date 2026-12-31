import config from "../../../a11yblick.config.ts";
import { createHash } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import type { FocusEvidence, PageShot, ShotFrame, ShotMark, UnreadPicture } from "@a11yblick/scan-core";
import type { Db } from "./open.ts";
import { PAGE_GONE } from "./store.ts";
import { storedRecord } from "./stored.ts";

// Page pictures (design §5.6). One JPEG for each page, in a folder beside
// the database: <root>/<site id>/<page id>.jpg. The worker writes them; the
// web app reads them, for people who may see the site. They are not in a
// backup: the next scan takes them again.

/** Where the pictures of the database at `dbPath` are kept. */
export function shotRoot(dbPath: string): string {
  return join(dirname(resolve(dbPath)), "screenshots");
}

export interface ShotInfo {
  at: string;
  scanId: number;
  width: number;
  height: number;
  /** the page is taller than the picture */
  cut: boolean;
  marks: ShotMark[];
  /** content from other addresses; none in a picture from before 1.0.39 */
  frames: ShotFrame[];
  /** failing elements that could not be outlined */
  unmarked: number;
}

const fileOf = (root: string, siteId: number, pageId: number) => join(root, String(siteId), `${pageId}.jpg`);

/** Keep this page's picture, in place of the one before. */
export function saveShot(db: Db, root: string, siteId: number, pageId: number, scanId: number, shot: PageShot, now: Date = new Date()): void {
  const file = fileOf(root, siteId, pageId);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  // Written beside and moved into place: nobody is ever served half a file.
  const part = `${file}.part`;
  rmSync(part, { force: true });
  writeFileSync(part, shot.jpeg, { mode: 0o600, flag: "wx" });
  renameSync(part, file);
  const info: ShotInfo = { at: now.toISOString(), scanId, width: shot.width, height: shot.height, cut: shot.cut, marks: shot.marks, frames: shot.frames ?? [], unmarked: shot.unmarked };
  db.prepare("update pages set shot = ? where id = ?").run(JSON.stringify(info), pageId);
}

const whole = (n: unknown, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max;

const HOST = /^[a-z0-9.-]{1,253}(?::\d{1,5})?$/;
const framesOf = (value: unknown): ShotFrame[] =>
  (Array.isArray(value) ? (value.slice(0, 100) as (Record<string, unknown> | null)[]) : []).flatMap((f) =>
    f && typeof f.host === "string" && HOST.test(f.host) && whole(f.x, 100_000) && whole(f.y, 100_000) && whole(f.w, 100_000) && whole(f.h, 100_000) ? [{ host: f.host, x: f.x, y: f.y, w: f.w, h: f.h }] : [],
  );

/** What the database says about a picture, or null if it is not what this code wrote. */
function readInfo(text: string): ShotInfo | null {
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    if (typeof v.at !== "string" || Number.isNaN(Date.parse(v.at)) || !whole(v.scanId, Number.MAX_SAFE_INTEGER) || !whole(v.width, 10_000) || !whole(v.height, 20_000) || !Array.isArray(v.marks) || v.marks.length > 200) return null;
    const marks: ShotMark[] = [];
    for (const m of v.marks as Record<string, unknown>[]) {
      if (!m || typeof m.path !== "string" || m.path.length > 2000 || !whole(m.n, 1000) || !whole(m.x, 100_000) || !whole(m.y, 100_000) || !whole(m.w, 100_000) || !whole(m.h, 100_000)) return null;
      marks.push({ n: m.n, path: m.path, x: m.x, y: m.y, w: m.w, h: m.h });
    }
    return { at: new Date(v.at).toISOString(), scanId: v.scanId, width: v.width, height: v.height, cut: v.cut === true, marks, frames: framesOf(v.frames), unmarked: whole(v.unmarked, 100_000) ? v.unmarked : 0 };
  } catch {
    return null;
  }
}

/** This page's picture: what is known about it and where the file is. Null when there is none. */
export function shotOf(db: Db, root: string, pageId: number): (ShotInfo & { file: string }) | null {
  const row = db.prepare("select site_id, shot from pages where id = ?").get(pageId) as { site_id: number; shot: string | null } | undefined;
  if (!row?.shot || !Number.isInteger(row.site_id)) return null;
  const info = readInfo(row.shot);
  if (!info) return null;
  const file = fileOf(root, row.site_id, pageId);
  return existsSync(file) ? { ...info, file } : null;
}

/** The largest picture that is served. One of 1,920 by 6,000 pixels at this quality is well under it. */
const SHOT_MAX_BYTES: number = config.scanning.picture.maxBytes;

/**
 * The picture's bytes, for sending to a browser. The folder is written by
 * the worker, which runs pages from the internet, so nothing in it is taken
 * on trust: the file must be a plain file inside the folder (no link, at
 * any level, leads out of it), of a sane size, and a JPEG.
 */
export function readShot(db: Db, root: string, pageId: number): Buffer | null {
  const shot = shotOf(db, root, pageId);
  return shot && readPicture(root, shot.file, SHOT_MAX_BYTES, "ffd8ff");
}

function readPicture(root: string, file: string, maxBytes: number, signature: string): Buffer | null {
  let fd: number | null = null;
  try {
    const base = realpathSync(root);
    const real = realpathSync(file);
    if (!real.startsWith(base + sep) || real !== join(base, file.slice(resolve(root).length + 1))) return null;
    // Non-blocking: opening a pipe left there must return at once, to be turned away as not a file.
    fd = openSync(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size < 4 || stat.size > maxBytes) return null;
    const bytes = readFileSync(fd);
    return bytes.toString("hex", 0, signature.length / 2) === signature ? bytes : null;
  } catch {
    return null;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

// The picture of a site's home page, for its card: the top of the page, as a
// visitor sees it: nothing outlined and nothing covered (design §5.6). The only picture the public summary shows (§10.5).
const homeFile = (root: string, siteId: number) => join(root, String(siteId), "home.jpg");

export const saveHomePicture = (root: string, siteId: number, jpeg: Buffer): void => putPicture(homeFile(root, siteId), jpeg);

/** Written beside and moved into place: nobody is ever served half a file. */
function putPicture(file: string, jpeg: Buffer): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const part = `${file}.part`;
  rmSync(part, { force: true });
  writeFileSync(part, jpeg, { mode: 0o600, flag: "wx" });
  renameSync(part, file);
}

/** When the picture was taken, in milliseconds; null when there is none. */
export function homePictureAt(root: string, siteId: number): number | null {
  const stat = lstatSync(homeFile(root, siteId), { throwIfNoEntry: false });
  return stat?.isFile() ? Math.floor(stat.mtimeMs) : null;
}

/** Read with the same care as a page's picture: the worker writes the folder. */
export const readHomePicture = (root: string, siteId: number): Buffer | null => readPicture(root, homeFile(root, siteId), SHOT_MAX_BYTES, "ffd8ff");

// The clean picture of a page chosen for the public Proof page (§10.5): the
// whole page, with nothing outlined on it.
const proofFile = (root: string, siteId: number, pageId: number) => join(root, String(siteId), `${pageId}-proof.jpg`);

export const saveProofPicture = (root: string, siteId: number, pageId: number, jpeg: Buffer): void => putPicture(proofFile(root, siteId, pageId), jpeg);

/** Its bytes, for a page that is marked; read with the same care as a page's picture. */
export function readProofPicture(db: Db, root: string, pageId: number): Buffer | null {
  const page = db.prepare("select site_id from pages where id = ? and proof_picture = 1").get(pageId) as { site_id: number } | undefined;
  return page ? readPicture(root, proofFile(root, page.site_id, pageId), SHOT_MAX_BYTES, "ffd8ff") : null;
}

export const hasProofPicture = (root: string, siteId: number, pageId: number): boolean => lstatSync(proofFile(root, siteId, pageId), { throwIfNoEntry: false })?.isFile() === true;

// The top of an item published on another service (design §10.9), for the report to its author.
const contentFile = (root: string, siteId: number, id: number) => join(root, String(siteId), `content-${id}.jpg`);

/** Kept beside the pictures of the site that leads to it. */
export function saveContentPicture(db: Db, root: string, id: number, jpeg: Buffer): void {
  const item = db.prepare("select site_id from elsewhere where id = ?").get(id) as { site_id: number } | undefined;
  if (item && jpeg.length <= config.elsewhere.picture.maxBytes) putPicture(contentFile(root, item.site_id, id), jpeg);
}

/** Read with the same care as a page's picture, and only for an item of this site. */
export function readContentPicture(db: Db, root: string, siteId: number, id: number): Buffer | null {
  return db.prepare("select 1 from elsewhere where id = ? and site_id = ?").get(id, siteId) ? readPicture(root, contentFile(root, siteId, id), config.elsewhere.picture.maxBytes, "ffd8ff") : null;
}

/** When it was taken; null when there is none. */
export function contentPictureAt(root: string, siteId: number, id: number): string | null {
  const stat = lstatSync(contentFile(root, siteId, id), { throwIfNoEntry: false });
  return stat?.isFile() ? stat.mtime.toISOString() : null;
}

/** Whether this is the address a site begins at, with or without its last slash, on http or https. */
export function isHome(url: string, baseUrl: string): boolean {
  const plain = (address: string) => {
    const u = new URL(address);
    return `${u.host}${u.pathname.endsWith("/") ? u.pathname.slice(0, -1) : u.pathname}${u.search}`;
  };
  try {
    return plain(url) === plain(baseUrl);
  } catch {
    return false;
  }
}

// An element with and without the keyboard's focus (design §5.10): two PNG
// files beside the page's picture, named after the page and the element.
const focusFile = (root: string, siteId: number, pageId: number, nodePath: string, view: "before" | "after" | `${string}-image`) =>
  join(root, String(siteId), `${pageId}-${createHash("sha256").update(nodePath).digest("hex").slice(0, 16)}-${view}.png`);

/** Keep these, in place of all the page had before. */
export function saveFocus(root: string, siteId: number, pageId: number, seen: FocusEvidence[]): void {
  const dir = join(root, String(siteId));
  if (existsSync(dir)) for (const name of readdirSync(dir)) if (name.startsWith(`${pageId}-`)) rmSync(join(dir, name), { force: true });
  if (seen.length === 0) return;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const one of seen) for (const view of ["before", "after"] as const) if (one[view].length <= config.scanning.focus.maxBytes) writeFileSync(focusFile(root, siteId, pageId, one.nodePath, view), one[view], { mode: 0o600, flag: "wx" });
}

/** One of an item's two pictures, for sending to a browser; read with the same care as a page's. */
export function readFocus(db: Db, root: string, itemId: number, view: "before" | "after"): Buffer | null {
  const item = db.prepare("select site_id, page_id, node_path from review_items where id = ? and focus is not null and node_path is not null").get(itemId) as { site_id: number; page_id: number; node_path: string } | undefined;
  return item ? readPicture(root, focusFile(root, item.site_id, item.page_id, item.node_path, view), config.scanning.focus.maxBytes, "89504e470d0a1a0a") : null;
}

// A large image that could not be read, as it looked on the page (design
// §5.12): one PNG file, named the same way and after its own content. The item
// says which content is its own, so a file an earlier scan left, when the new
// one could not be kept, is never taken for it.

/** What a picture is known by. */
export const pictureMark = (png: Buffer): string => createHash("sha256").update(png).digest("hex").slice(0, 32);
const markOf = (picture: string | null): string | null => {
  const { mark } = storedRecord(picture);
  return typeof mark === "string" && /^[0-9a-f]{32}$/.test(mark) ? mark : null;
};

/** Keep these. Called after `saveFocus`, which clears away what the page had before. */
export function saveUnread(root: string, siteId: number, pageId: number, pictures: UnreadPicture[]): void {
  if (pictures.length) mkdirSync(join(root, String(siteId)), { recursive: true, mode: 0o700 });
  for (const p of pictures) {
    if (p.png.length > config.scanning.imageText.picture.maxBytes) continue;
    const file = focusFile(root, siteId, pageId, p.nodePath, `${pictureMark(p.png)}-image`);
    // Written beside and moved into place, so that a full disk leaves no half of one under its name.
    rmSync(`${file}.part`, { force: true });
    writeFileSync(`${file}.part`, p.png, { mode: 0o600, flag: "wx" });
    renameSync(`${file}.part`, file);
  }
}

/** Whether the very picture this item was stored with is there. */
export const hasUnread = (root: string, siteId: number, pageId: number, nodePath: string, picture: string | null): boolean => {
  const mark = markOf(picture);
  return mark !== null && lstatSync(focusFile(root, siteId, pageId, nodePath, `${mark}-image`), { throwIfNoEntry: false })?.isFile() === true;
};

/** Its bytes, for sending to a browser; read with the same care as a page's picture. */
export function readUnread(db: Db, root: string, itemId: number): Buffer | null {
  const item = db.prepare("select site_id, page_id, node_path, picture from review_items where id = ? and picture is not null and node_path is not null").get(itemId) as { site_id: number; page_id: number; node_path: string; picture: string } | undefined;
  const mark = markOf(item?.picture ?? null);
  return item && mark ? readPicture(root, focusFile(root, item.site_id, item.page_id, item.node_path, `${mark}-image`), config.scanning.imageText.picture.maxBytes, "89504e470d0a1a0a") : null;
}

/**
 * Remove pictures nothing refers to any more: of sites that were deleted, of
 * pages that are gone, and files left half-written. Returns how many files
 * went.
 */
export function tidyShots(db: Db, root: string): number {
  if (!existsSync(root)) return 0;
  let removed = 0;
  const sites = new Set((db.prepare("select id from sites").all() as { id: number }[]).map((r) => String(r.id)));
  const there = "select 1 from pages where id = ? and site_id = ? and coalesce(latest_status, '') != 'gone'";
  const keep = db.prepare(`${there} and shot is not null`);
  // The small pictures of a page's elements do not depend on there being one of
  // the whole page: a very long page has none.
  const keepPart = db.prepare(there);
  const chosen = db.prepare(`select 1 from pages where id = ? and site_id = ? and proof_picture = 1 and coalesce(latest_status, '') not in (${[...PAGE_GONE].map((s) => `'${s}'`).join(", ")})`);
  for (const site of readdirSync(root, { withFileTypes: true })) {
    if (!site.isDirectory()) continue;
    const dir = join(root, site.name);
    if (!sites.has(site.name)) {
      removed += readdirSync(dir).length;
      rmSync(dir, { recursive: true, force: true });
      continue;
    }
    for (const name of readdirSync(dir)) {
      if (name === "home.jpg") continue; // the site is there, so its picture is wanted
      const content = /^content-(\d+)\.jpg$/.exec(name);
      if (content && db.prepare("select 1 from elsewhere where id = ? and site_id = ?").get(Number(content[1]), Number(site.name))) continue;
      const proof = /^(\d+)-proof\.jpg$/.exec(name);
      if (proof && chosen.get(Number(proof[1]), Number(site.name))) continue;
      const m = /^(\d+)(\.jpg|-[0-9a-f]{16}-(?:before|after|[0-9a-f]{32}-image)\.png)$/.exec(name);
      if (m && (m[2] === ".jpg" ? keep : keepPart).get(Number(m[1]), Number(site.name))) continue;
      rmSync(join(dir, name), { force: true });
      removed++;
    }
  }
  db.prepare("update pages set shot = null where shot is not null and latest_status = 'gone'").run();
  return removed;
}
