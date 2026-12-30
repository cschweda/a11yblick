import type * as Library from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// Grades for the files a site's pages link to, from a File Accessibility
// Audit instance (design §17.2). The web app sees to it and never the worker,
// because of the token. The file's address is all that is sent. What comes
// back is data: read field by field, and shown as text.

type Env = Record<string, string | undefined>;
type Lib = typeof Library;
export type Asked = Library.GradeAnswer | { is: "wait"; ms: number };

const { fileGrades } = config;

/** The File Auditor this instance was given: https and nothing else; null when there is none. */
export function fileAuditHome(env: Env = process.env): URL | null {
  const url = URL.parse(env.A11YBLICK_FILE_AUDIT_URL?.trim() ?? "");
  return url?.protocol === "https:" && !url.username && !url.password ? new URL("/", url) : null;
}

/** A report's address, if it is on that File Auditor; else null, and no link is shown. The worker can write to the database it comes from. */
export function ownFileReport(address: string | null, env: Env = process.env): string | null {
  const url = URL.parse(address ?? "");
  return url && url.origin === fileAuditHome(env)?.origin && !url.username && !url.password && /^\/report\/[\w-]+$/.test(url.pathname) ? url.href : null;
}

/** A row as it is shown: its report only where it is the File Auditor's own. */
export const withOwnReport = <T extends { grade: Library.FileGrade | null; before: Library.EarlierGrade | null }>(file: T): T => (file.grade ? { ...file, before: file.before && { ...file.before, reportUrl: ownFileReport(file.before.reportUrl) }, grade: { ...file.grade, reportUrl: ownFileReport(file.grade.reportUrl) } } : file);

/**
 * May this address be sent, with the token that lets the File Auditor open
 * any host? The worker reads strangers' pages and can write to the database
 * the address comes from: only what a scan could have found is sent, a file
 * at a web address with a name, and no address of a private network.
 */
export function mayAsk(address: string): boolean {
  const url = URL.parse(address);
  if (!url || address.length > fileGrades.longestAddress || !/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return false;
  const host = url.hostname.replace(/\.$/, "").toLowerCase();
  const ending = /\.([a-z0-9]+)$/i.exec(url.pathname)?.[1]?.toLowerCase();
  // Numbers, in any spelling, have become one of these two forms by now.
  if (host.startsWith("[") || /^[\d.]+$/.test(host) || !host.includes(".") || /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)$/.test(host)) return false;
  return ending !== undefined && Object.values(config.files.endings).some((endings) => (endings as readonly string[]).includes(ending));
}

async function read(response: Response): Promise<Record<string, unknown> | null> {
  if (!response.body) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > fileGrades.maxBytes) throw new Error("its answer is too large");
    parts.push(part);
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Ask for one file's grade. `wait`: nothing was learned about the file, because the File Auditor is busy or away. */
export async function askGrade(address: string, options: { env?: Env; fetch?: typeof fetch; signal?: AbortSignal } = {}): Promise<Asked> {
  const env = options.env ?? process.env;
  const home = fileAuditHome(env);
  if (!home) return { is: "wait", ms: fileGrades.awayMs };
  const token = env.A11YBLICK_FILE_AUDIT_TOKEN?.trim();
  const limit = AbortSignal.timeout(fileGrades.timeoutMs);
  let response: Response;
  let said: Record<string, unknown> | null;
  try {
    response = await (options.fetch ?? fetch)(new URL("/api/audit-url", home), {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json", accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ url: address }),
      signal: options.signal ? AbortSignal.any([limit, options.signal]) : limit,
    });
  } catch {
    return limit.aborted ? { is: "later", why: "The File Auditor took too long over it." } : { is: "wait", ms: fileGrades.awayMs };
  }
  try {
    said = await read(response);
  } catch {
    return { is: "later", why: "The File Auditor’s answer could not be read." };
  }
  if (response.status === 429 || response.status === 503) {
    const seconds = Number(response.headers.get("retry-after"));
    return { is: "wait", ms: Math.min(seconds > 0 ? seconds * 1000 : fileGrades.busyMs, fileGrades.longestWaitMs) };
  }
  // An answer that is not the File Auditor's own comes from what stands before it: it is away.
  if (!response.ok && typeof said?.error !== "string") return { is: "wait", ms: fileGrades.awayMs };
  // The token was refused: that is no fault of the file.
  if (response.status === 401 || response.status === 403) return { is: "wait", ms: fileGrades.awayMs };
  if (!response.ok) {
    const why = (said!.error as string).slice(0, 200);
    if (said!.code === "URL_NOT_ALLOWED") return { is: "later", why: "The File Auditor may not open files at this address." };
    return [400, 413, 415, 422].includes(response.status) ? { is: "refused", why } : { is: "later", why };
  }
  const { score, grade } = (said?.strict ?? {}) as { score?: unknown; grade?: unknown };
  const reportUrl = typeof said?.reportUrl === "string" ? ownFileReport(said.reportUrl, env) : null;
  const ends = typeof said?.reportExpiresAt === "string" ? Date.parse(said.reportExpiresAt) : NaN;
  if (typeof score !== "number" || !(score >= 0 && score <= 100) || typeof grade !== "string" || !/^[A-F]$/.test(grade) || !reportUrl || Number.isNaN(ends)) return { is: "later", why: "The File Auditor gave no grade for it." };
  return { is: "graded", grade, score: Math.round(score), reportUrl, expiresAt: new Date(ends).toISOString() };
}

/** Keep grades coming, one file at a time, for as long as the app runs. Returns what ends it. */
export function keepGrades(options: { db: () => Library.Db; lib: Lib; say: (event: Record<string, unknown>) => void; ask?: typeof askGrade }): () => void {
  const { db, lib, say, ask = askGrade } = options;
  const end = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let quiet = false;
  // How often a file ended in a wait: it may be the file that brings the File Auditor down, and the rest must not wait for it.
  const stuck = new Map<number, number>();
  let lastSite = 0;
  const next = (ms: number) => {
    if (end.signal.aborted) return;
    timer = setTimeout(() => void look(), ms);
    timer.unref();
  };
  const behindPassword = (file: { siteId: number; url: string }) => lib.passNeeded(db(), file.siteId) && URL.parse(file.url)?.origin === URL.parse(lib.getSite(db(), file.siteId)?.base_url ?? "")?.origin;
  const look = async () => {
    try {
      const file = lib.gradeDue(db(), new Date(), lastSite);
      if (!file) return next(fileGrades.idleMs);
      lastSite = file.siteId;
      const got: Asked = behindPassword(file) ? { is: "refused", why: "It is behind the site’s password, so the File Auditor cannot open it." } : mayAsk(file.url) ? await ask(file.url, { signal: end.signal }) : { is: "refused", why: "Its address is not one that is sent to the File Auditor." };
      if (end.signal.aborted) return;
      if (got.is === "wait") {
        // Said once, until it answers again.
        if (!quiet) say({ event: "file-grades-wait", forSeconds: Math.round(got.ms / 1000) });
        quiet = true;
        const times = (stuck.get(file.id) ?? 0) + 1;
        stuck.set(file.id, times);
        if (times >= fileGrades.triesOfOne) {
          stuck.delete(file.id);
          lib.keepGrade(db(), file, { is: "later", why: "The File Auditor gave no answer about it." });
        }
        return next(got.ms);
      }
      quiet = false;
      stuck.delete(file.id);
      lib.keepGrade(db(), file, got);
      next(process.env.A11YBLICK_FILE_AUDIT_TOKEN?.trim() ? fileGrades.everyMs : fileGrades.everyMsNoToken);
    } catch (error) {
      say({ event: "file-not-graded", reason: error instanceof Error ? error.message : String(error) });
      next(fileGrades.awayMs);
    }
  };
  next(fileGrades.firstAfterMs);
  return () => {
    end.abort();
    clearTimeout(timer);
  };
}
