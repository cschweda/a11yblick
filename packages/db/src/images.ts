import { shotOf } from "./shots.ts";
import { storedNumbers } from "./stored.ts";
import { checkHelp } from "./help.ts";
import type { Db } from "./open.ts";
import { csv, latestPages } from "./views.ts";
import type { Csv } from "./views.ts";

// Pages with an image a screen reader may not be able to read (design §5.12):
// one described only by its file name, which fails 1.1.1 and is in the score,
// or one full of text the page does not have, which is a question for a
// person and never is. Counted by page, because a page is what gets fixed.

export type ImageKind = "file-name" | "text";

export interface ImageRow {
  kind: ImageKind;
  pageId: number;
  url: string;
  nodePath: string | null;
  snippet: string | null;
  /** the issue, for a file name; the page's place in Needs review is for the rest */
  issueId: number | null;
  words: number | null;
  missing: number | null;
  pdf: boolean;
  verdict: string | null;
  /** where it is in the picture that `seenIn` took */
  place: Place | null;
  seenIn: number;
}

interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImagePages {
  /** false until a scan has looked: then there is no count to show */
  looked: boolean;
  pages: number;
  /** pages in the score */
  of: number;
  fileName: number;
  text: number;
  /** large images that could not be read, and that no person has judged a pass */
  unread: number;
  /** of those, how many are named in Needs review */
  toAnswer: number;
  history: { at: string; pages: number }[];
}

const ALL = `
  select 'file-name' as kind, p.id as page_id, p.url, o.node_path, o.snippet, i.id as issue_id, null as image_text, null as verdict, null as place, o.last_seen_scan as seen_in
    from occurrences o join issues i on i.id = o.issue_id join pages p on p.id = o.page_id
   where i.site_id = ? and i.check_id = 'image-alt-file-name' and i.state <> 'false-positive' and o.state = 'open'
  union all
  select 'text', p.id, p.url, r.node_path, r.snippet, null, r.image_text, r.verdict, r.place, r.last_seen_scan
    from review_items r join pages p on p.id = r.page_id
   where r.site_id = ? and r.check_id = 'image-of-text' and r.present = 1 and r.verdict <> 'pass'
  order by url, kind, node_path`;

function all(db: Db, siteId: number): ImageRow[] {
  const counted = new Set(latestPages(db, siteId).filter((p) => p.included).map((p) => p.pageId));
  const rows = db.prepare(ALL).all(siteId, siteId) as { kind: ImageKind; page_id: number; url: string; node_path: string | null; snippet: string | null; issue_id: number | null; image_text: string | null; verdict: string | null; place: string | null; seen_in: number }[];
  return rows
    .filter((r) => counted.has(r.page_id))
    .map((r) => {
      const text = storedNumbers<{ words: number; missing: number; pdf?: boolean }>(r.image_text, "words", "missing");
      return { kind: r.kind, pageId: r.page_id, url: r.url, nodePath: r.node_path, snippet: r.snippet, issueId: r.issue_id, words: text?.words ?? null, missing: text?.missing ?? null, pdf: text?.pdf === true, verdict: r.verdict, place: storedNumbers<Place>(r.place, "x", "y", "w", "h"), seenIn: r.seen_in };
    });
}

export function imagePages(db: Db, siteId: number): ImagePages {
  const rows = all(db, siteId);
  const pages = (kind?: ImageKind) => new Set(rows.filter((r) => !kind || r.kind === kind).map((r) => r.pageId)).size;
  const seen = db
    .prepare("select count(r.images_unread) as looked, coalesce(sum(r.images_unread), 0) as unread from pages p join page_results r on r.id = p.latest_scanned_result_id where p.site_id = ?")
    .get(siteId) as { looked: number; unread: number };
  const toAnswer = (db.prepare("select count(*) as n from review_items where site_id = ? and check_id = 'image-not-read' and present = 1 and verdict <> 'pass'").get(siteId) as { n: number }).n;
  const history = db.prepare("select at, image_pages as pages from score_history where site_id = ? and image_pages is not null order by id").all(siteId) as { at: string; pages: number }[];
  return { looked: seen.looked > 0, pages: pages(), of: latestPages(db, siteId).filter((p) => p.included).length, fileName: pages("file-name"), text: pages("text"), unread: seen.unread + toAnswer, toAnswer, history: history.map((h) => ({ ...h })) };
}

/**
 * Only the two figures the score's history keeps (§7.6): `looked` and `pages`
 * of imagePages(), for a caller that has just read the site's pages.
 * `counted` is those in the score whose results could be read.
 */
export function imageCount(db: Db, siteId: number, counted: ReadonlySet<number>): Pick<ImagePages, "looked" | "pages"> {
  const { looked } = db.prepare("select exists (select 1 from pages p join page_results r on r.id = p.latest_scanned_result_id where p.site_id = ? and r.images_unread is not null) as looked").get(siteId) as { looked: number };
  const rows = db.prepare(`select distinct page_id from (${ALL})`).all(siteId, siteId) as { page_id: number }[];
  return { looked: looked === 1, pages: rows.filter((r) => counted.has(r.page_id)).length };
}

export function imageRows(db: Db, siteId: number, part: { limit?: number; offset?: number } = {}): { total: number; rows: ImageRow[] } {
  const rows = all(db, siteId);
  const from = part.offset ?? 0;
  return { total: rows.length, rows: rows.slice(from, from + Math.min(part.limit ?? 50, 500)) };
}

const KIND: Record<ImageKind, { check: string; word: string }> = {
  "file-name": { check: "image-alt-file-name", word: "Described only by its file name" },
  text: { check: "image-of-text", word: "A lot of text that is not on the page" },
};
export const PDF_NOTE = "This page links to a PDF. If it holds the same text and is accessible, this may be fine.";

/** The list, to send to the people who can change the pages. */
export function exportImages(db: Db, siteId: number, now: Date = new Date()): Csv {
  const rows = all(db, siteId).map((r) => {
    const help = checkHelp(KIND[r.kind].check, KIND[r.kind].word);
    return [r.url, KIND[r.kind].word, help.wrong, help.fix, r.pdf ? PDF_NOTE : "", r.kind === "file-name" ? "yes" : "no", r.words ?? "", r.missing ?? "", r.nodePath ?? "", r.snippet ?? ""];
  });
  return csv(db, siteId, "images-to-fix", ["page URL", "problem", "what's wrong", "what to do", "note", "counts in the score", "words read in the image", "of those, not on the page", "element path", "HTML (redacted)"], rows, now);
}

// ------------------------------------------------- the report to hand on

export type ImageDescription = { is: "text"; text: string } | { is: "none" } | { is: "empty" } | { is: "unknown" };

export interface ReportPicture extends Place {
  pageId: number;
  at: string;
  width: number;
  height: number;
}

export interface ReportImage {
  kind: ImageKind;
  /** the image's own address, when all of it is known */
  src: string | null;
  description: ImageDescription;
  words: number | null;
  missing: number | null;
  picture: ReportPicture | null;
  pages: { id: number; url: string; pdf: boolean }[];
}

export interface ImageReport {
  pages: number;
  images: ReportImage[];
}

const ENTITY: Record<string, string> = { quot: '"', lt: "<", gt: ">", amp: "&" };
const decoded = (text: string) => text.replace(/&(quot|lt|gt|amp);/g, (_, name: string) => ENTITY[name]!);

/** The attributes of the element a snippet begins with; `whole` is false when the snippet stops, or stops making sense, before the tag ends. */
function attributesOf(snippet: string): { whole: boolean; values: Map<string, string> } {
  const values = new Map<string, string>();
  const start = /^<[a-z][^\s>]*/i.exec(snippet);
  if (!start) return { whole: false, values };
  const one = /\s+([^\s=>"]+)(?:="([^"]*)")?(?=[\s>])/y;
  let at = start[0].length;
  while (snippet[at] !== ">") {
    one.lastIndex = at;
    const m = one.exec(snippet);
    if (!m) return { whole: false, values };
    const name = m[1]!.toLowerCase();
    if (!values.has(name)) values.set(name, decoded(m[2] ?? ""));
    at = one.lastIndex;
  }
  return { whole: true, values };
}

/** What someone who cannot see the image is given in its place, as far as the stored code says. */
function descriptionOf({ whole, values }: ReturnType<typeof attributesOf>): ImageDescription {
  if (!whole || values.has("aria-labelledby")) return { is: "unknown" };
  // An empty alt hides the image, whatever its title says.
  const text = values.get("aria-label")?.trim() || (values.get("alt") ?? values.get("title"))?.trim();
  if (text) return { is: "text", text };
  return values.has("alt") ? { is: "empty" } : { is: "none" };
}

/** An address that can be opened: http or https, and not one that was shortened when it was stored. */
function addressOf(src: string | undefined, page: string): string | null {
  if (!src || src.includes("…") || /\[(?:email|phone)\]/.test(src)) return null;
  try {
    const url = new URL(src, page);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The images still to fix, for the people who write the pages (design
 * §10.6): each image once, with every page it is on. An image whose address
 * is not known is not taken for another one. `root` is the folder of page
 * pictures; a place is given only in the picture of the scan that found it.
 */
export function imageReport(db: Db, siteId: number, root: string, pageId?: number): ImageReport {
  const rows = all(db, siteId).filter((r) => pageId === undefined || r.pageId === pageId);
  const shots = new Map<number, ReturnType<typeof shotOf>>();
  const images = new Map<string, ReportImage>();
  for (const [i, r] of rows.entries()) {
    const tag = attributesOf(r.snippet ?? "");
    const src = addressOf(tag.values.get("src"), r.url);
    const key = src === null ? `#${i}` : `${r.kind} ${src}`;
    if (!shots.has(r.pageId)) shots.set(r.pageId, shotOf(db, root, r.pageId));
    const shot = shots.get(r.pageId) ?? null;
    const place = shot && shot.scanId === r.seenIn ? (r.place ?? shot.marks.find((m) => m.path === r.nodePath) ?? null) : null;
    const picture = shot && place && place.w > 0 && place.h > 0 && place.y < shot.height && place.x < shot.width ? { pageId: r.pageId, at: shot.at, width: shot.width, height: shot.height, x: place.x, y: place.y, w: place.w, h: place.h } : null;
    const page = { id: r.pageId, url: r.url, pdf: r.pdf };
    const known = images.get(key);
    if (!known) images.set(key, { kind: r.kind, src, description: descriptionOf(tag), words: r.words, missing: r.missing, picture, pages: [page] });
    else {
      if (!known.pages.some((p) => p.id === page.id)) known.pages.push(page);
      known.picture ??= picture;
    }
  }
  return { pages: new Set(rows.map((r) => r.pageId)).size, images: [...images.values()] };
}
