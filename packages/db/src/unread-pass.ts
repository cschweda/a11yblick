import { NOT_FRAMED } from "./embeds.ts";
import type { Db } from "./open.ts";
import { sameAsShown, shownKey } from "./shown.ts";
import { hasUnread } from "./shots.ts";
import { judged } from "./store.ts";
import { storedNumbers } from "./stored.ts";

// Large images the scanner could not read, seen side by side (design §5.12).
//
// Each is a question for a person: does it hold words that are nowhere on the
// page? Most are photographs, and whether one is takes a glance. One person
// may pass at once those shown together, each with its picture. It is still a
// person's verdict. One without a picture is never passed this way.

const CHECK = "image-not-read";
/** How many are shown, and so passed, at a time: what a person can look through. */
const AT_ONCE = 60;

/** Whether a pass given to all that were shown still holds: the same question, about the same image. */
export const pictureStands = (label: string, was: string | null, now: string | null): boolean => label === "own-review" && was !== null && was === now;

export interface UnreadImage {
  id: number;
  pageId: number;
  url: string;
  nodePath: string;
  snippet: string | null;
  width: number;
  height: number;
  /** the scan that took the picture */
  scan: number;
}
export interface UnreadImages {
  /** those shown now, each with its picture */
  images: UnreadImage[];
  /** names exactly those shown */
  shown: string;
  /** all that wait and have a picture */
  waiting: number;
  /** those that wait and have none: judged one at a time */
  unseen: number;
  /** passed this way, and standing */
  passed: number;
}

export function unreadImages(db: Db, siteId: number, root: string): UnreadImages {
  const rows = db
    .prepare(
      `select r.id, r.page_id, p.url, r.node_path, r.snippet, r.picture, r.last_seen_scan
         from review_items r join pages p on p.id = r.page_id
        where r.site_id = ? and r.present = 1 and r.check_id = ? and r.agreement = 'own-review' and r.verdict = 'unreviewed' and ${NOT_FRAMED}
        order by p.url, r.id`,
    )
    .all(siteId, CHECK) as { id: number; page_id: number; url: string; node_path: string | null; snippet: string | null; picture: string | null; last_seen_scan: number }[];
  const seen = rows.flatMap((r): UnreadImage[] => {
    const size = storedNumbers<{ width: number; height: number }>(r.picture, "width", "height");
    return size && r.node_path && hasUnread(root, siteId, r.page_id, r.node_path, r.picture) ? [{ id: r.id, pageId: r.page_id, url: r.url, nodePath: r.node_path, snippet: r.snippet, width: size.width, height: size.height, scan: r.last_seen_scan }] : [];
  });
  const images = seen.slice(0, AT_ONCE);
  const { n } = db.prepare("select count(*) as n from review_items where site_id = ? and present = 1 and basis = 'picture'").get(siteId) as { n: number };
  return { images, shown: shownKey(images.map((i) => `${i.id} ${i.scan} ${i.snippet ?? ""}`)), waiting: seen.length, unseen: rows.length - seen.length, passed: n };
}

/** One person's pass for those shown. Never writes over a verdict. */
export function passUnread(db: Db, siteId: number, root: string, reviewer: string, shown: string): number {
  return judged(db, siteId, "images the scanner could not read were looked at together and passed", () => {
    const now = unreadImages(db, siteId, root);
    sameAsShown(now.shown, shown);
    const at = new Date().toISOString();
    const pass = db.prepare("update review_items set verdict = 'pass', reviewer = ?, note = null, reviewed_at = ?, basis = 'picture', passed_snippet = snippet, reopen_scan = null where id = ? and verdict = 'unreviewed'");
    return now.images.reduce((n, i) => n + Number(pass.run(reviewer, at, i.id).changes), 0);
  });
}

/** Take back every pass given that way. */
export function withdrawUnread(db: Db, siteId: number): number {
  return judged(db, siteId, "the passes given to images the scanner could not read were taken back", () => Number(db.prepare("update review_items set verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null where site_id = ? and basis = 'picture'").run(siteId).changes));
}
