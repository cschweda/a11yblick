import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { PageShot, ShotMark } from "@a11yblick/scan-core";
import type { Db } from "./open.ts";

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
  writeFileSync(part, shot.jpeg, { mode: 0o600 });
  renameSync(part, file);
  const info: ShotInfo = { at: now.toISOString(), scanId, width: shot.width, height: shot.height, cut: shot.cut, marks: shot.marks, unmarked: shot.unmarked };
  db.prepare("update pages set shot = ? where id = ?").run(JSON.stringify(info), pageId);
}

/** This page's picture: what is known about it and where the file is. Null when there is none. */
export function shotOf(db: Db, root: string, pageId: number): (ShotInfo & { file: string }) | null {
  const row = db.prepare("select site_id, shot from pages where id = ?").get(pageId) as { site_id: number; shot: string | null } | undefined;
  if (!row?.shot) return null;
  const file = fileOf(root, row.site_id, pageId);
  if (!existsSync(file)) return null;
  try {
    return { ...(JSON.parse(row.shot) as ShotInfo), file };
  } catch {
    return null;
  }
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
  const keep = db.prepare("select 1 from pages where id = ? and site_id = ? and shot is not null and coalesce(latest_status, '') != 'gone'");
  for (const site of readdirSync(root, { withFileTypes: true })) {
    if (!site.isDirectory()) continue;
    const dir = join(root, site.name);
    if (!sites.has(site.name)) {
      removed += readdirSync(dir).length;
      rmSync(dir, { recursive: true, force: true });
      continue;
    }
    for (const name of readdirSync(dir)) {
      const m = /^(\d+)\.jpg$/.exec(name);
      if (m && keep.get(Number(m[1]), Number(site.name))) continue;
      rmSync(join(dir, name), { force: true });
      removed++;
    }
  }
  db.prepare("update pages set shot = null where shot is not null and latest_status = 'gone'").run();
  return removed;
}
