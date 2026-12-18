import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface RecordedPage {
  id: string;
  url: string;
  /** pages built from the same template share this value */
  template?: string;
  note?: string;
}

export interface Verdict {
  expected: "passed" | "failed" | "needsReview" | "notApplicable" | null;
  notes: string;
}

export interface VerdictFile {
  id: string;
  url: string;
  criteria: Record<string, Verdict>;
}

export interface RecordedSet {
  dir: string;
  pages: RecordedPage[];
  har(id: string): string;
  verdict(id: string): string;
}

const DEFAULT_DIR = fileURLToPath(new URL("./", import.meta.url));

/** The corpus, or with `--dir <path>` another folder with the same layout. */
export function recordedSet(argv: string[] = process.argv): RecordedSet {
  const at = argv.indexOf("--dir");
  const dir = at >= 0 && argv[at + 1] ? resolve(argv[at + 1]!) : DEFAULT_DIR.replace(/\/$/, "");
  const file = `${dir}/pages.json`;
  const pages = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { pages: RecordedPage[] }).pages : [];
  const ids = new Set<string>();
  for (const page of pages) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(page.id)) throw new Error(`${file}: id "${page.id}" must be lowercase letters, digits and hyphens`);
    if (ids.has(page.id)) throw new Error(`${file}: id "${page.id}" is listed twice`);
    ids.add(page.id);
    new URL(page.url);
  }
  return { dir, pages, har: (id) => `${dir}/hars/${id}.har`, verdict: (id) => `${dir}/verdicts/${id}.json` };
}
