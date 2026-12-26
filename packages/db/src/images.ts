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
  select 'file-name' as kind, p.id as page_id, p.url, o.node_path, o.snippet, i.id as issue_id, null as image_text, null as verdict
    from occurrences o join issues i on i.id = o.issue_id join pages p on p.id = o.page_id
   where i.site_id = ? and i.check_id = 'image-alt-file-name' and i.state <> 'false-positive' and o.state = 'open'
  union all
  select 'text', p.id, p.url, r.node_path, r.snippet, null, r.image_text, r.verdict
    from review_items r join pages p on p.id = r.page_id
   where r.site_id = ? and r.check_id = 'image-of-text' and r.present = 1 and r.verdict <> 'pass'
  order by url, kind, node_path`;

function all(db: Db, siteId: number): ImageRow[] {
  const counted = new Set(latestPages(db, siteId).filter((p) => p.included).map((p) => p.pageId));
  const rows = db.prepare(ALL).all(siteId, siteId) as { kind: ImageKind; page_id: number; url: string; node_path: string | null; snippet: string | null; issue_id: number | null; image_text: string | null; verdict: string | null }[];
  return rows
    .filter((r) => counted.has(r.page_id))
    .map((r) => {
      const text = storedNumbers<{ words: number; missing: number; pdf?: boolean }>(r.image_text, "words", "missing");
      return { kind: r.kind, pageId: r.page_id, url: r.url, nodePath: r.node_path, snippet: r.snippet, issueId: r.issue_id, words: text?.words ?? null, missing: text?.missing ?? null, pdf: text?.pdf === true, verdict: r.verdict };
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
