import type { EarlierGrade, FileKind, FileRow } from "@a11yblick/db";
import { fmtInt, plural } from "./format.ts";

export const FILE_KIND: Record<FileKind, string> = { pdf: "PDF", word: "Word", excel: "Excel", powerpoint: "PowerPoint" };

/** A file's size in the units people use for it. */
export function fmtSize(bytes: number | null): string {
  if (bytes === null) return "Not known";
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** The grade before this one, and whether it was of another file. */
export const gradeBefore = (was: Pick<EarlierGrade, "grade" | "score" | "replaced">): string => `Before: ${was.grade}, ${was.score} of 100. ${was.replaced === null ? "Its server does not say whether the file is another one." : was.replaced ? "The file has been replaced since." : "The file is the same: it was graded again."}`;

/** What is wrong with the link to a file, in words; empty when the file is there or has not been asked about. */
export function fileTrouble(file: Pick<FileRow, "answer" | "httpStatus">): string {
  if (file.answer === "missing") return `Not found: the link leads nowhere (HTTP ${file.httpStatus}).`;
  if (file.answer === "page") return "The link opens a web page, not a file. The file has probably been moved or removed.";
  if (file.answer === "unknown") return `The server gave no clear answer${file.httpStatus ? ` (HTTP ${file.httpStatus})` : ""}. It is asked again tomorrow.`;
  return "";
}

/** The Files page's heading. That there is none is said only when every page was read for all its links. */
export function filesHeading(list: { files: number; pagesRead: number; pagesInAll: number; full: boolean }): string {
  if (list.files > 0) return `${plural(list.files, "file")} linked from this site’s pages`;
  if (list.pagesRead === 0) return "Files not counted yet";
  if (list.full) return "0 files found so far";
  return list.pagesRead < list.pagesInAll ? `0 files found so far, on ${fmtInt(list.pagesRead)} of ${plural(list.pagesInAll, "page")}` : `0 files linked from the ${plural(list.pagesInAll, "page")} read`;
}

/** What stands under a site's number of files. */
export function filesNote(files: { count: number; complete: boolean }, external: number | null = null): string {
  const others = external ? `${fmtInt(external)} external. ` : "";
  if (!files.complete) return `${others}So far: not every page has been read for files. Not in the score.`;
  return files.count === 0 ? "No page visibly links to a file." : others ? `${others}Not in the score.` : "Not in the score";
}

/** What "Archived" means: where the file is, and no more. */
export const fileArchived = (owner = ""): string => `This file is on the archive server of this organization${owner ? ` (${owner})` : ""}. The mark says where the file is, not whether it is accessible.`;

/** The server an address is on. */
export const serverOf = (url: string): string => URL.parse(url)?.host ?? "";

/** Instead of a number, for a site none of whose pages has been read for files. */
export const FILES_NOT_COUNTED = "Not counted yet. The next full scan counts them.";
