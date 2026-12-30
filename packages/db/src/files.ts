import config from "../../../a11yblick.config.ts";
import { normalizeUrl } from "@a11yblick/scan-core/light";
import type { FileFacts } from "@a11yblick/scan-core/light";
import type { Db } from "./open.ts";
import type { IsArchived, IsExternal } from "./file-servers.ts";
import { PAGE_GONE } from "./store.ts";
import { csv, latestPages, scoreShown } from "./views.ts";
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
  let cut = links.length >= config.files.linksPerPage;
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
    for (const url of fresh.slice(Math.max(left, 0))) files.delete(url), (cut = true);
  }
  // A page's links are few beside what a site may hold, but every page can have as many.
  const added = [...files.keys()].filter((url) => !before.has(url));
  if (added.length > 0) {
    const kept = (db.prepare("select count(*) as n from file_links l join pages p on p.id = l.page_id where p.site_id = ?").get(siteId) as { n: number }).n;
    for (const url of added.slice(Math.max(config.files.linksPerSite - kept, 0))) files.delete(url), (cut = true);
  }

  const keep = db.prepare("insert into files (site_id, url, kind, first_seen_at, last_seen_at) values (?, ?, ?, ?, ?) on conflict(site_id, url) do update set last_seen_at = excluded.last_seen_at returning id");
  const link = db.prepare("insert into file_links (file_id, page_id, shown) values (?, ?, ?) on conflict(file_id, page_id) do update set shown = excluded.shown");
  for (const [url, { kind, shown }] of files) {
    const { id } = keep.get(siteId, url, kind, at, at) as { id: number };
    if (before.get(url)?.shown !== Number(shown)) link.run(id, pageId, Number(shown));
  }
  db.prepare("update pages set links_read_at = ?, links_cut = ? where id = ?").run(at, Number(cut), pageId);
}

/** A page that is gone links to nothing. */
export function forgetFiles(db: Db, pageId: number): void {
  db.prepare("delete from file_links where page_id = ?").run(pageId);
  db.prepare("update pages set links_read_at = null, links_cut = 0 where id = ?").run(pageId);
}

// ------------------------------------------------- asking about each file

/** Files whose server is to be asked: new ones first, then those asked longest ago. */
export function dueFiles(db: Db, atMost: number, now: Date = new Date()): { id: number; url: string; siteId: number; baseUrl: string }[] {
  const before = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  return db
    .prepare(
      // A site's first, then another's: one with many files does not keep the others waiting.
      `select f.id, f.url, f.site_id as siteId, s.base_url as baseUrl from files f join sites s on s.id = f.site_id
        where s.deleting_at is null and (f.checked_at is null or f.checked_at < ? or (f.answer = 'unknown' and f.checked_at < ?))
          and exists (select 1 from file_links l where l.file_id = f.id)
        order by f.checked_at is not null, row_number() over (partition by f.site_id, f.checked_at is not null order by f.checked_at, f.id), f.id limit ?`,
    )
    .all(before(config.files.askAgainDays), before(config.files.unclearAgainDays), atMost) as { id: number; url: string; siteId: number; baseUrl: string }[];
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

/** A file as it stood when its grade was asked for. */
export interface FileToGrade {
  id: number;
  siteId: number;
  url: string;
  size: number | null;
  modifiedAt: string | null;
}

/**
 * The next file to grade: there, visibly linked, and not graded yet or due
 * again. Sites take turns: the next is of the site after `lastSite`, so that
 * one with thousands of files, or with one that takes long, holds up no other.
 */
export function gradeDue(db: Db, now: Date = new Date(), lastSite = 0): FileToGrade | null {
  const row = db
    .prepare(
      `select f.id, f.site_id as siteId, f.url, f.size, f.modified_at as modifiedAt from files f join sites s on s.id = f.site_id
        where s.deleting_at is null and f.answer = 'file' and f.checked_at is not null and (f.grade_due_at is null or f.grade_due_at <= ?)
          and exists (select 1 from ${LINKS} where l.file_id = f.id and l.shown = 1)
        order by f.site_id <= ?, f.site_id, f.grade_due_at is not null, f.grade_due_at, f.id limit 1`,
    )
    .get(now.toISOString(), lastSite) as FileToGrade | undefined;
  return row ? { ...row } : null;
}

/**
 * Keep what was said of a file. Grading takes minutes: when the file is
 * another by then (it changed, or its number was given to another), what was
 * said is not about it, nothing is kept, and it is asked about again.
 */
export function keepGrade(db: Db, asked: Pick<FileToGrade, "id" | "url" | "size" | "modifiedAt">, answer: GradeAnswer, now: Date = new Date()): boolean {
  const { id, url, size, modifiedAt } = asked;
  if (!db.prepare("select 1 from files where id = ? and url = ? and size is ? and modified_at is ?").get(id, url, size, modifiedAt)) return false;
  const { beforeReportEndsDays, undatedAgainDays, longestDays, refusedAgainDays, laterAgainDays } = config.fileGrades;
  const after = (days: number) => now.getTime() + days * DAY;
  const due = (at: number) => new Date(at).toISOString();
  if (answer.is === "graded") {
    const ends = Date.parse(answer.expiresAt) - beforeReportEndsDays * DAY;
    const undated = size === null && modifiedAt === null;
    // Never sooner than tomorrow, nor later than the time a file can go ungraded, whatever end the report gives.
    const at = Math.max(Math.min(ends, after(undated ? undatedAgainDays : longestDays)), after(laterAgainDays));
    db.prepare("update files set grade = ?, grade_score = ?, graded_at = ?, report_url = ?, grade_stale = 0, not_graded = null, grade_due_at = ? where id = ?").run(answer.grade, answer.score, now.toISOString(), answer.reportUrl, due(at), id);
    const last = db.prepare("select id from file_grades where id = (select max(id) from file_grades where file_id = ?) and grade = ? and score = ? and size is ? and modified_at is ?").get(id, answer.grade, answer.score, size, modifiedAt) as { id: number } | undefined;
    if (last) db.prepare("update file_grades set report_url = ? where id = ?").run(answer.reportUrl, last.id);
    else db.prepare("insert into file_grades (file_id, grade, score, graded_at, report_url, size, modified_at) values (?, ?, ?, ?, ?, ?, ?)").run(id, answer.grade, answer.score, now.toISOString(), answer.reportUrl, size, modifiedAt);
  } else if (answer.is === "refused") db.prepare("update files set grade = null, grade_score = null, graded_at = null, report_url = null, grade_stale = 0, not_graded = ?, grade_due_at = ? where id = ?").run(answer.why, due(after(refusedAgainDays)), id);
  else db.prepare("update files set not_graded = ?, grade_due_at = ? where id = ?").run(answer.why, due(after(laterAgainDays)), id);
  return true;
}

/**
 * Ask about a file again now: its server first, then the File Auditor. For
 * one that has just been replaced. False when no page of the site shows a
 * link to it. Asked twice it is still in line once.
 */
export function checkFileAgain(db: Db, siteId: number, fileId: number): boolean {
  return db.prepare(`update files set checked_at = null, grade_due_at = null where id = ? and site_id = ? and exists (select 1 from ${LINKS} where l.file_id = files.id and l.shown = 1)`).run(fileId, siteId).changes > 0;
}

// ------------------------------------------------- the lists

/** A grade a file had before the one it has. */
export interface EarlierGrade {
  grade: string;
  score: number;
  at: string;
  reportUrl: string | null;
  /** the file is another than it was then; false: the same file, so the tests changed; null: its server says neither size nor date */
  replaced: boolean | null;
}

interface GradeRow { file_id: number; grade: string; score: number; graded_at: string; report_url: string | null; size: number | null; modified_at: string | null }
const earlier = (was: GradeRow, now: GradeRow): EarlierGrade => ({ grade: was.grade, score: was.score, at: was.graded_at, reportUrl: was.report_url, replaced: was.size !== now.size || was.modified_at !== now.modified_at ? true : now.size === null && now.modified_at === null ? null : false });

/** For each file of a site, the last grade that had another score than the newest. */
function gradesBefore(db: Db, siteId: number): Map<number, EarlierGrade> {
  const byFile = new Map<number, GradeRow[]>();
  for (const row of db.prepare("select g.* from file_grades g join files f on f.id = g.file_id where f.site_id = ? order by g.id desc").all(siteId) as unknown as GradeRow[]) byFile.set(row.file_id, [...(byFile.get(row.file_id) ?? []), row]);
  return new Map([...byFile].flatMap(([id, [now, ...rest]]) => {
    const was = rest.find((r) => r.score !== now!.score);
    return was ? [[id, earlier(was, now!)] as const] : [];
  }));
}

/** The file was replaced, and its score is higher, or lower, than that of the one before. */
export const fileMoved = (f: Pick<FileRow, "grade" | "before">): "better" | "worse" | null => (f.grade && !f.grade.changedSince && f.before?.replaced ? (f.grade.score > f.before.score ? "better" : "worse") : null);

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
  /** the last grade with another score, if it has had one */
  before: EarlierGrade | null;
  /** why it has no grade, when that is known */
  notGraded: string | null;
  /** on a server that is not the organization's; null while nobody has said which are (file-servers.ts) */
  external: boolean | null;
  /** on a server named as the organization's archive; null while none is named */
  archived: boolean | null;
}

export interface FileFilter {
  /** the files no page shows a link to, in place of those one does */
  hidden?: boolean;
  kind?: FileKind;
  /** "broken": the link leads to no file */
  answer?: "broken" | "unknown";
  /** one grade, or "none" */
  grade?: string;
  /** replaced by one with a higher score, or with a lower one */
  moved?: "better" | "worse";
  /** on the organization's own servers, or on others */
  whose?: "own" | "external";
  /** on a server named as the archive, or not */
  archive?: "yes" | "no";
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
  /** files on servers that are not the organization's; null while nobody has said which are */
  external: number | null;
  /** files on a server named as the archive; null while none is named */
  archived: number | null;
  /** files not found where the links to them lead */
  broken: number;
  /** as many as are kept for one site or read on one page: there may be more */
  full: boolean;
  /** files whose server has not been asked yet */
  waiting: number;
  /** files with each grade, and those with none that are not known to be missing */
  grades: Record<string, number>;
  ungraded: number;
  /** files that were replaced, by how the new one's score compares */
  better: number;
  worse: number;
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

function allFiles(db: Db, siteId: number, isExternal: IsExternal | null, isArchived: IsArchived | null): FileRow[] {
  const was = gradesBefore(db, siteId);
  const rows = db
    .prepare(`select f.*, sum(l.shown) as pages, sum(1 - l.shown) as hidden_pages, min((1 - l.shown) || p.url) as page_url, p.id as page_id from ${LINKS} join files f on f.id = l.file_id where f.site_id = ? group by f.id`)
    .all(siteId) as { id: number; url: string; kind: FileKind; pages: number; hidden_pages: number; first_seen_at: string; answer: FileRow["answer"]; http_status: number | null; size: number | null; modified_at: string | null; checked_at: string | null; problem: string | null; page_url: string; page_id: number; grade: string | null; grade_score: number; graded_at: string; report_url: string | null; grade_stale: number; not_graded: string | null }[];
  // One minimum in a query: SQLite then gives the other columns of the row it is from, so the id is that page's.
  return rows.map((f) => ({ id: f.id, url: f.url, name: fileName(f.url), kind: f.kind, pages: f.pages, hiddenPages: f.hidden_pages, firstSeen: f.first_seen_at, answer: f.answer, httpStatus: f.http_status, size: f.size, modifiedAt: f.modified_at, checkedAt: f.checked_at, problem: f.problem, page: { id: f.page_id, url: f.page_url.slice(1) }, grade: f.grade === null || isBroken(f) ? null : { grade: f.grade, score: f.grade_score, reportUrl: f.report_url, at: f.graded_at, changedSince: f.grade_stale === 1 }, before: f.grade === null || isBroken(f) ? null : (was.get(f.id) ?? null), notGraded: f.not_graded, external: isExternal && isExternal(f.url), archived: isArchived && isArchived(f.url) }));
}

export function fileList(db: Db, siteId: number, filter: FileFilter = {}, isExternal: IsExternal | null = null, isArchived: IsArchived | null = null): FileList {
  const met = allFiles(db, siteId, isExternal, isArchived);
  const every = met.filter((f) => f.pages > 0);
  const q = filter.q?.trim().toLowerCase();
  const rows = (filter.hidden ? met.filter((f) => f.pages === 0) : every).filter((f) => (!filter.kind || f.kind === filter.kind) && (!filter.moved || fileMoved(f) === filter.moved) && (!filter.whose || !isExternal || f.external === (filter.whose === "external")) && (!filter.archive || !isArchived || f.archived === (filter.archive === "yes")) && (!filter.answer || (filter.answer === "broken" ? isBroken(f) : f.answer === "unknown")) && (!filter.grade || (filter.grade === "none" ? !f.grade && !isBroken(f) : f.grade?.grade === filter.grade)) && (!q || f.url.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)));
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
    full: met.length >= config.files.perSite || db.prepare("select 1 from pages where site_id = ? and links_cut = 1 limit 1").get(siteId) !== undefined,
    kinds,
    external: isExternal && every.filter((f) => f.external).length,
    archived: isArchived && every.filter((f) => f.archived).length,
    broken: every.filter(isBroken).length,
    waiting: every.filter((f) => f.answer === null).length,
    grades,
    toGrade: (db.prepare(`select count(*) as n from files f where f.site_id = ? and f.answer = 'file' and f.grade_due_at is null and exists (select 1 from ${LINKS} where l.file_id = f.id and l.shown = 1)`).get(siteId) as { n: number }).n,
    ungraded: every.filter((f) => !f.grade && !isBroken(f)).length,
    better: every.filter((f) => fileMoved(f) === "better").length,
    worse: every.filter((f) => fileMoved(f) === "worse").length,
    sort,
    dir,
    pagesRead: pages.filter((p) => read.has(p.pageId)).length,
    pagesInAll: pages.length,
  };
}

/**
 * How many files the pages in a site's score visibly link to; `complete` when
 * each of them has been read for all its links and no page of the site is
 * known to be missing from the score. Null before any has.
 */
export function filesLinked(db: Db, siteId: number): { count: number; complete: boolean } | null {
  const pages = JSON.stringify(latestPages(db, siteId).filter((p) => p.included && !p.setAside).map((p) => p.pageId));
  const { read, unread } = db.prepare("select count(*) filter (where links_read_at is not null) as read, count(*) filter (where links_read_at is null or links_cut = 1) as unread from pages where id in (select value from json_each(?))").get(pages) as { read: number; unread: number };
  if (!read) return null;
  const { count } = db.prepare("select count(distinct file_id) as count from file_links where shown = 1 and page_id in (select value from json_each(?))").get(pages) as { count: number };
  const { pagesNotRead, pagesBeyond, wholeSite } = scoreShown(db, siteId);
  return { count, complete: !unread && !pagesNotRead && !pagesBeyond && wholeSite };
}

/** The files filesLinked() counts. */
function linkedAddresses(db: Db, siteId: number): string[] {
  const pages = JSON.stringify(latestPages(db, siteId).filter((p) => p.included && !p.setAside).map((p) => p.pageId));
  return (db.prepare("select distinct f.id, f.url from file_links l join files f on f.id = l.file_id where l.shown = 1 and l.page_id in (select value from json_each(?))").all(pages) as { url: string }[]).map((f) => f.url);
}

/** Of the files filesLinked() counts, those on servers that are not the organization's. */
export const externalLinked = (db: Db, siteId: number, isExternal: IsExternal): number => linkedAddresses(db, siteId).filter(isExternal).length;

/** A file as anyone may see it on the public summary (design §10.5): its name, its address, whose server it is on, and whether that is the archive. No grade, and no page. */
export interface PublicFile {
  name: string;
  url: string;
  /** null while nobody has said which servers are the organization's */
  external: boolean | null;
  /** on a server named as the organization's archive; null while none is named */
  archived: boolean | null;
}

/** The files filesLinked() counts, by name, `most` at most; and how many of them all are external. */
export function publicFiles(db: Db, siteId: number, isExternal: IsExternal | null, most: number, isArchived: IsArchived | null = null): { files: PublicFile[]; external: number | null } {
  const files = linkedAddresses(db, siteId).map((url) => ({ name: fileName(url), url, external: isExternal && isExternal(url), archived: isArchived && isArchived(url) }));
  const order = new Intl.Collator("en", { numeric: true });
  files.sort((a, b) => order.compare(a.name, b.name) || (a.url < b.url ? -1 : 1));
  return { files: files.slice(0, Math.max(0, most)), external: isExternal && files.filter((f) => f.external).length };
}

/** One file, with every page that links to it; null when it is not one of the site's. */
export function fileDetail(db: Db, siteId: number, fileId: number, isExternal: IsExternal | null = null, isArchived: IsArchived | null = null): { file: FileRow; pages: { id: number; url: string; readAt: string; shown: boolean }[]; /** every grade it has had, the newest first; `replaced`: another file than the one graded before it */ history: EarlierGrade[] } | null {
  const file = allFiles(db, siteId, isExternal, isArchived).find((f) => f.id === fileId);
  if (!file) return null;
  const pages = db.prepare(`select p.id, p.url, p.links_read_at as readAt, l.shown from ${LINKS} where l.file_id = ? order by p.url`).all(fileId) as { id: number; url: string; readAt: string; shown: number }[];
  const grades = db.prepare("select * from file_grades where file_id = ? order by id desc").all(fileId) as unknown as GradeRow[];
  const history = grades.map((g, i) => ({ ...earlier(g, grades[i + 1] ?? g), ...(grades[i + 1] ? {} : { replaced: null }) }));
  return { file, history, pages: pages.map((p) => ({ ...p, shown: p.shown === 1 })) };
}

const KIND_WORD: Record<FileKind, string> = { pdf: "PDF", word: "Word", excel: "Excel", powerpoint: "PowerPoint" };
const ANSWER_WORD = { file: "the file is there", missing: "not found", page: "opens a web page, not a file", unknown: "no clear answer" } as const;

/** One row for each page that links to each file, so that every link is in it. */
export function exportFiles(db: Db, siteId: number, filter: FileFilter = {}, now: Date = new Date(), own: (report: string) => string | null = (report) => report, isExternal: IsExternal | null = null, /** one file alone, by its number */ only?: number, isArchived: IsArchived | null = null): Csv {
  const all = only === undefined ? fileList(db, siteId, filter, isExternal, isArchived).all : allFiles(db, siteId, isExternal, isArchived).filter((f) => f.id === only);
  // Read a file at a time, as the download goes out: all the links of a large site at once would fill the memory.
  const linking = db.prepare(`select p.url, l.shown from ${LINKS} where l.file_id = ? order by p.url`);
  function* rows() {
    for (const f of all) for (const page of linking.all(f.id) as { url: string; shown: number }[]) yield [f.name, KIND_WORD[f.kind], f.url, page.url, page.shown ? "yes" : "no", f.pages, f.modifiedAt ?? "", f.size ?? "", f.answer ? ANSWER_WORD[f.answer] : "not asked yet", f.grade?.grade ?? "", f.grade?.score ?? "", f.grade?.at ?? "", (f.grade?.reportUrl && own(f.grade.reportUrl)) ?? "", f.grade?.changedSince ? "the file has changed since it was graded" : (f.grade ? "" : (f.notGraded ?? "")), f.checkedAt ?? "", f.firstSeen, f.before?.grade ?? "", f.before?.score ?? "", f.before?.at ?? "", f.before ? (f.before.replaced === null ? "not known" : f.before.replaced ? "yes" : "no: the same file was graded again") : "", f.archived === null ? "" : f.archived ? "yes" : "no", f.external === null ? "" : f.external ? "external" : "local"];
  }
  return csv(db, siteId, "files", ["file", "kind", "file address", "linked from", "link visible on that page", "pages that show a link to it", "date its server gives", "size in bytes", "what its server answered", "File Auditor grade", "File Auditor score", "graded at", "File Auditor report", "about the grade", "asked at", "first seen by a scan", "earlier grade", "earlier score", "earlier graded at", "file replaced since the earlier grade", "on the archive server", "local or external"], rows(), now);
}
