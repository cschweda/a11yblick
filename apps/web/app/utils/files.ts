import type { FileKind, FileRow } from "@a11yblick/db";

export const FILE_KIND: Record<FileKind, string> = { pdf: "PDF", word: "Word", excel: "Excel", powerpoint: "PowerPoint" };

/** A file's size in the units people use for it. */
export function fmtSize(bytes: number | null): string {
  if (bytes === null) return "Not known";
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** What is wrong with the link to a file, in words; empty when the file is there or has not been asked about. */
export function fileTrouble(file: Pick<FileRow, "answer" | "httpStatus">): string {
  if (file.answer === "missing") return `Not found: the link leads nowhere (HTTP ${file.httpStatus}).`;
  if (file.answer === "page") return "The link opens a web page, not a file. The file has probably been moved or removed.";
  if (file.answer === "unknown") return `The server gave no clear answer${file.httpStatus ? ` (HTTP ${file.httpStatus})` : ""}. It is asked again tomorrow.`;
  return "";
}
