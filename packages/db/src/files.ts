import config from "../../../a11yblick.config.ts";
import { normalizeUrl } from "@a11yblick/scan-core/light";
import type { FileFacts } from "@a11yblick/scan-core/light";
import type { Db } from "./open.ts";
import { PAGE_GONE } from "./store.ts";
import { csv, latestPages } from "./views.ts";
import type { Csv } from "./views.ts";

// The files a site's pages link to (design §17.2): PDF, Word, Excel and
// PowerPoint, known by the ending of the address. A file is on the list for
// as long as a page shows a link to it. One whose every link is in a hidden
// part of a page (a closed section, a menu) is kept apart. None of this is in the score, which is
// about web pages.

export type FileKind = "pdf" | "word" | "excel" | "powerpoint";

const ENDINGS = new Map<string, FileKind>(Object.entries(config.files.endings).flatMap(([kind, endings]) => endings.map((e) => [e, kind as FileKind] as const)));
const DAY = 86_400_000;

/** What kind of file an address points at, by its ending; null when it is not one of those listed. */
export function fileKind(url: string): FileKind | null {
  const ending = /\.([a-z0-9]+)$/i.exec(URL.parse(url)?.pathname ?? "")?.[1];
  return (ending && ENDINGS.get(ending.toLowerCase())) || null;
}

/** The file's name as its address gives it. */
export function fileName(url: string): string {
  const last = URL.parse(url)?.pathname.split("/").pop() || url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** The links on a page, as it was just read: the files among them replace those noted for it before. */
export function recordFiles(db: Db, siteId: number, pageId: number, links: string[], hidden: string[] = [], at: string = new Date().toISOString()): void {
  const files = new Map<string, { kind: FileKind; shown: boolean }>();
  const unseen = new Set(hidden);
  for (const link of links) {
    const url = normalizeUrl(link);
    const kind = url && fileKind(url);
    if (kind) files.set(url, { kind, shown: !unseen.has(link) || files.get(url)?.shown === true });
  }
  // What the page no longer links to goes first: it may be what makes room.
  const before = new Map((db.prepare("select l.file_id, l.shown, f.url from file_links l join files f on f.id = l.file_id where l.page_id = ?").all(pageId) as { file_id: number; shown: number; url: string }[]).map((r) => [r.url, r]));
  for (const [url, { file_id }] of before) if (!files.has(url)) db.prepare("delete from file_links where file_id = ? and page_id = ?").run(file_id, pageId);

  const known = db.prepare("select 1 from files where site_id = ? and url = ?");
  const unknown = () => [...files.keys()].filter((url) => !known.get(siteId, url));
  const room = () => config.files.perSite - (db.prepare("select count(*) as n from files where site_id = ?").get(siteId) as { n: number }).n;
  let fresh = unknown();
  if (fresh.length > 0) {
    let left = room();
    if (left < fresh.length) {
      // Files no page links to any more make room; one this page links to again may be among them.
      db.prepare("delete from files where site_id = ? and not exists (select 1 from file_links l where l.file_id = files.id)").run(siteId);
      left = room();
      fresh = unknown();
    }
    for (const url of fresh.slice(Math.max(left, 0))) files.delete(url);
  }

  const keep = db.prepare("insert into files (site_id, url, kind, first_seen_at, last_seen_at) values (?, ?, ?, ?, ?) on conflict(site_id, url) do update set last_seen_at = excluded.last_seen_at returning id");
  const link = db.prepare("insert into file_links (file_id, page_id, shown) values (?, ?, ?) on conflict(file_id, page_id) do update set shown = excluded.shown");
  for (const [url, { kind, shown }] of files) {
    const { id } = keep.get(siteId, url, kind, at, at) as { id: number };
    if (before.get(url)?.shown !== Number(shown)) link.run(id, pageId, Number(shown));
  }
  db.prepare("update pages set links_read_at = ? where id = ?").run(at, pageId);
}

/** A page that is gone links to nothing. */
export function forgetFiles(db: Db, pageId: number): void {
  db.prepare("delete from file_links where page_id = ?").run(pageId);
  db.prepare("update pages set links_read_at = null where id = ?").run(pageId);
}

// ------------------------------------------------- asking about each file

/** Files whose server is to be asked: new ones first, then those asked longest ago. */
export function dueFiles(db: Db, atMost: number, now: Date = new Date()): { id: number; url: string }[] {
  const before = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  return db
    .prepare(
      // A site's first, then another's: one with many files does not keep the others waiting.
      `select f.id, f.url from files f join sites s on s.id = f.site_id
        where s.deleting_at is null and (f.checked_at is null or f.checked_at < ? or (f.answer = 'unknown' and f.checked_at < ?))
          and exists (select 1 from file_links l where l.file_id = f.id)
        order by f.checked_at is not null, row_number() over (partition by f.site_id, f.checked_at is not null order by f.checked_at, f.id), f.id limit ?`,
    )
    .all(before(config.files.askAgainDays), before(config.files.unclearAgainDays), atMost) as { id: number; url: string }[];
}

/** What is learned about a file. No clear answer teaches nothing: what was known of its size and date stays. */
export function keepFileFacts(db: Db, id: number, facts: FileFacts, now: Date = new Date()): void {
  if (facts.answer === "unknown") {
    db.prepare("update files set checked_at = ?, answer = ?, http_status = ?, problem = ? where id = ?").run(now.toISOString(), facts.answer, facts.httpStatus, facts.problem, id);
    return;
  }
  // Another size or date is another file: its grade is of the one before.
  if (facts.answer === "file") db.prepare("update files set grade_due_at = null, grade_stale = grade is not null where id = ? and (size is not ? or modified_at is not ?)").run(id, facts.size, facts.modifiedAt);
  db.prepare("update files set checked_at = ?, answer = ?, http_status = ?, size = ?, modified_at = ?, problem = ? where id = ?").run(now.toISOString(), facts.answer, facts.httpStatus, facts.size, facts.modifiedAt, facts.problem, id);
}

// ------------------------------------------------- the grade of each

/** What a File Accessibility Audit instance said of a file: its grade, that it cannot be graded, or that it could not be this time. */
export type GradeAnswer = { is: "graded"; grade: string; score: number; reportUrl: string; expiresAt: string } | { is: "refused" | "later"; why: string };

/** The next file to grade: there, visibly linked, and not graded yet or due again. Sites take turns. */
export function gradeDue(db: Db, now: Date = new Date()): { id: number; url: string } | null {
  const row = db
    .prepare(
      `select f.id, f.url from files f join sites s on s.id = f.site_id
        where s.deleting_at is null and f.answer = 'file' and (f.grade_due_at is null or f.grade_due_at <= ?)
          and exists (select 1 from ${LINKS} where l.file_id = f.id and l.shown = 1)
        order by f.grade_due_at is not null, row_number() over (partition by f.site_id, f.grade_due_at is not null order by f.grade_due_at, f.id), f.id limit 1`,
    )
    .get(now.toISOString()) as { id: number; url: string } | undefined;
  return row ? { ...row } : null;
}

export function keepGrade(db: Db, id: number, answer: GradeAnswer, now: Date = new Date()): void {
  const { beforeReportEndsDays, undatedAgainDays, refusedAgainDays, laterAgainDays } = config.fileGrades;
  const after = (days: number) => now.getTime() + days * DAY;
  const due = (at: number) => new Date(at).toISOString();
  if (answer.is === "graded") {
    const file = db.prepare("select size, modified_at from files where id = ?").get(id) as { size: number | null; modified_at: string | null } | undefined;
    const ends = Date.parse(answer.expiresAt) - beforeReportEndsDays * DAY;
    const undated = file?.size === null && file.modified_at === null;
    // Never sooner than tomorrow, whatever end the report gives.
    const at = Math.max(undated ? Math.min(ends, after(undatedAgainDays)) : ends, after(laterAgainDays));
    db.prepare("update files set grade = ?, grade_score = ?, graded_at = ?, report_url = ?, grade_stale = 0, not_graded = null, grade_due_at = ? where id = ?").run(answer.grade, answer.score, now.toISOString(), answer.reportUrl, due(at), id);
  } else if (answer.is === "refused") db.prepare("update files set grade = null, grade_score = null, graded_at = null, report_url = null, grade_stale = 0, not_graded = ?, grade_due_at = ? where id = ?").run(answer.why, due(after(refusedAgainDays)), id);
  else db.prepare("update files set not_graded = ?, grade_due_at = ? where id = ?").run(answer.why, due(after(laterAgainDays)), id);
}

// ------------------------------------------------- the lists

export interface FileGrade {
  grade: string;
  score: number;
  /** the full report of the File Auditor */
  reportUrl: string | null;
  at: string;
  /** the file has changed since: this is of the one before, and it is being graded again */
  changedSince: boolean;
}

export interface FileRow {
  id: number;
  url: string;
  name: string;
  kind: FileKind;
  /** pages of the site that show a link to it */
  pages: number;
  /** pages that have a link to it only in a part they do not show */
  hiddenPages: number;
  firstSeen: string;
  /** what its server said: null, not asked yet */
  answer: FileFacts["answer"] | null;
  httpStatus: number | null;
  size: number | null;
  /** the date its server gives for it */
  modifiedAt: string | null;
  checkedAt: string | null;
  problem: string | null;
  /** a page to find it on: one that shows the link, when there is one */
  page: { id: number; url: string };
  grade: FileGrade | null;
  /** why it has no grade, when that is known */
  notGraded: string | null;
}

export interface FileFilter {
  /** the files no page shows a link to, in place of those one does */
  hidden?: boolean;
  kind?: FileKind;
  /** "broken": the link leads to no file */
  answer?: "broken" | "unknown";
  /** one grade, or "none" */
  grade?: string;
  q?: string;
  sort?: string;
  dir?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

export interface FileList {
  total: number;
  rows: FileRow[];
  all: FileRow[];
  /** files a page shows a link to, whatever the filter */
  files: number;
  /** files linked only from hidden parts of pages: in no other figure here */
  hiddenOnly: number;
  kinds: Record<FileKind, number>;
  /** files not found where the links to them lead */
  broken: number;
  /** as many as are kept for one site: there may be more */
  full: boolean;
  /** files whose server has not been asked yet */
  waiting: number;
  /** files with each grade, and those with none that are not known to be missing */
  grades: Record<string, number>;
  ungraded: number;
  /** files that are there and are in line for a grade now */
  toGrade: number;
  /** how the list is sorted */
  sort: string;
  dir: "asc" | "desc";
  /** pages whose links have been read for files, of the pages in the site's score */
  pagesRead: number;
  pagesInAll: number;
}

const isBroken = (f: Pick<FileRow, "answer">) => f.answer === "missing" || f.answer === "page";

/** Pages that link to files, but for those an admin set aside. */
const LINKS = "file_links l join pages p on p.id = l.page_id and p.set_aside_at is null";

const SORTS = new Map<string, (f: FileRow) => string | number | null>([
  ["pages", (f) => f.pages],
  ["name", (f) => f.name.toLowerCase()],
  ["kind", (f) => f.kind],
  ["size", (f) => f.size],
  ["date", (f) => f.modifiedAt],
  ["grade", (f) => f.grade?.score ?? null],
]);

function allFiles(db: Db, siteId: number): FileRow[] {
  const rows = db
    .prepare(`select f.*, sum(l.shown) as pages, sum(1 - l.shown) as hidden_pages, min((1 - l.shown) || p.url) as page_url, p.id as page_id from ${LINKS} join files f on f.id = l.file_id where f.site_id = ? group by f.id`)
    .all(siteId) as { id: number; url: string; kind: FileKind; pages: number; hidden_pages: number; first_seen_at: string; answer: FileRow["answer"]; http_status: number | null; size: number | null; modified_at: string | null; checked_at: string | null; problem: string | null; page_url: string; page_id: number; grade: string | null; grade_score: number; graded_at: string; report_url: string | null; grade_stale: number; not_graded: string | null }[];
  // One minimum in a query: SQLite then gives the other columns of the row it is from, so the id is that page's.
  return rows.map((f) => ({ id: f.id, url: f.url, name: fileName(f.url), kind: f.kind, pages: f.pages, hiddenPages: f.hidden_pages, firstSeen: f.first_seen_at, answer: f.answer, httpStatus: f.http_status, size: f.size, modifiedAt: f.modified_at, checkedAt: f.checked_at, problem: f.problem, page: { id: f.page_id, url: f.page_url.slice(1) }, grade: f.grade === null || isBroken(f) ? null : { grade: f.grade, score: f.grade_score, reportUrl: f.report_url, at: f.graded_at, changedSince: f.grade_stale === 1 }, notGraded: f.not_graded }));
}

export function fileList(db: Db, siteId: number, filter: FileFilter = {}): FileList {
  const met = allFiles(db, siteId);
  const every = met.filter((f) => f.pages > 0);
  const q = filter.q?.trim().toLowerCase();
  const rows = (filter.hidden ? met.filter((f) => f.pages === 0) : every).filter((f) => (!filter.kind || f.kind === filter.kind) && (!filter.answer || (filter.answer === "broken" ? isBroken(f) : f.answer === "unknown")) && (!filter.grade || (f.grade?.grade ?? "none") === filter.grade) && (!q || f.url.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)));
  // The worst grade first, once there are grades.
  const sort = filter.sort && SORTS.has(filter.sort) ? filter.sort : every.some((f) => f.grade) ? "grade" : "pages";
  const dir = filter.dir ?? (sort === "pages" || sort === "size" ? "desc" : "asc");
  const key = SORTS.get(sort)!;
  const way = dir === "desc" ? -1 : 1;
  rows.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    // What is not known comes last, whichever way the list runs.
    if (x === null || y === null) return Number(x === null) - Number(y === null) || a.url.localeCompare(b.url);
    return (x < y ? -way : x > y ? way : 0) || a.url.localeCompare(b.url);
  });
  const read = new Set((db.prepare("select id from pages where site_id = ? and links_read_at is not null").all(siteId) as { id: number }[]).map((r) => r.id));
  const pages = latestPages(db, siteId).filter((p) => p.included && !p.setAside);
  const kinds: Record<FileKind, number> = { pdf: 0, word: 0, excel: 0, powerpoint: 0 };
  const grades: Record<string, number> = {};
  for (const f of every) {
    kinds[f.kind]++;
    if (f.grade) grades[f.grade.grade] = (grades[f.grade.grade] ?? 0) + 1;
  }
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 500);
  const offset = Math.max(filter.offset ?? 0, 0);
  return {
    total: rows.length,
    rows: rows.slice(offset, offset + limit),
    all: rows,
    files: every.length,
    hiddenOnly: met.length - every.length,
    full: met.length >= config.files.perSite,
    kinds,
    broken: every.filter(isBroken).length,
    waiting: every.filter((f) => f.answer === null).length,
    grades,
    toGrade: (db.prepare(`select count(*) as n from files f where f.site_id = ? and f.answer = 'file' and f.grade_due_at is null and exists (select 1 from ${LINKS} where l.file_id = f.id and l.shown = 1)`).get(siteId) as { n: number }).n,
    ungraded: every.filter((f) => !f.grade && !isBroken(f)).length,
    sort,
    dir,
    pagesRead: pages.filter((p) => read.has(p.pageId)).length,
    pagesInAll: pages.length,
  };
}

/** How many files a site's pages visibly link to; `complete` when every page in its score has been read for them. Null before any has. */
export function filesLinked(db: Db, siteId: number): { count: number; complete: boolean } | null {
  const read = db.prepare("select 1 from pages where site_id = ? and links_read_at is not null limit 1").get(siteId);
  if (!read) return null;
  const { count } = db.prepare(`select count(distinct l.file_id) as count from ${LINKS} where p.site_id = ? and l.shown = 1`).get(siteId) as { count: number };
  const gone = [...PAGE_GONE].map((status) => `'${status}'`).join(", ");
  const unread = db.prepare(`select 1 from pages where site_id = ? and links_read_at is null and set_aside_at is null and latest_scanned_result_id is not null and latest_status not in (${gone}) limit 1`).get(siteId);
  return { count, complete: !unread };
}

/** One file, with every page that links to it; null when it is not one of the site's. */
export function fileDetail(db: Db, siteId: number, fileId: number): { file: FileRow; pages: { id: number; url: string; readAt: string; shown: boolean }[] } | null {
  const file = allFiles(db, siteId).find((f) => f.id === fileId);
  if (!file) return null;
  const pages = db.prepare(`select p.id, p.url, p.links_read_at as readAt, l.shown from ${LINKS} where l.file_id = ? order by p.url`).all(fileId) as { id: number; url: string; readAt: string; shown: number }[];
  return { file, pages: pages.map((p) => ({ ...p, shown: p.shown === 1 })) };
}

const KIND_WORD: Record<FileKind, string> = { pdf: "PDF", word: "Word", excel: "Excel", powerpoint: "PowerPoint" };
const ANSWER_WORD = { file: "the file is there", missing: "not found", page: "opens a web page, not a file", unknown: "no clear answer" } as const;

/** One row for each page that links to each file, so that every link is in it. */
export function exportFiles(db: Db, siteId: number, filter: FileFilter = {}, now: Date = new Date(), own: (report: string) => string | null = (report) => report): Csv {
  const { all } = fileList(db, siteId, filter);
  const linking = new Map<number, { url: string; shown: number }[]>();
  for (const { file_id, ...page } of db.prepare(`select l.file_id, p.url, l.shown from ${LINKS} where p.site_id = ? order by p.url`).all(siteId) as { file_id: number; url: string; shown: number }[]) linking.set(file_id, [...(linking.get(file_id) ?? []), page]);
  function* rows() {
    for (const f of all) for (const page of linking.get(f.id) ?? []) yield [f.name, KIND_WORD[f.kind], f.url, page.url, page.shown ? "yes" : "no", f.pages, f.modifiedAt ?? "", f.size ?? "", f.answer ? ANSWER_WORD[f.answer] : "not asked yet", f.grade?.grade ?? "", f.grade?.score ?? "", f.grade?.at ?? "", (f.grade?.reportUrl && own(f.grade.reportUrl)) ?? "", f.grade?.changedSince ? "the file has changed since it was graded" : (f.grade ? "" : (f.notGraded ?? "")), f.checkedAt ?? "", f.firstSeen];
  }
  return csv(db, siteId, "files", ["file", "kind", "file address", "linked from", "link visible on that page", "pages that show a link to it", "date its server gives", "size in bytes", "what its server answered", "File Auditor grade", "File Auditor score", "graded at", "File Auditor report", "about the grade", "asked at", "first seen by a scan"], rows(), now);
}
