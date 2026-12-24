import type * as Library from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// What NVDA said on the pages scanned here, fetched from the reports Voicecap
// publishes. The web app fetches it and never the worker, because of the
// token. Only the address an instance was given is asked, no redirect is
// followed, and what comes back is data: it is read field by field and shown
// as text.

type Lib = typeof Library;
type Env = NodeJS.ProcessEnv;

function home(env: Env): URL | null {
  const url = URL.parse(env.A11YBLICK_VOICECAP_URL?.trim() ?? "");
  if (url?.protocol !== "https:" || url.username || url.password) return null;
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  url.search = url.hash = "";
  return url;
}

export const voicecapOn = (env: Env = process.env): boolean => home(env) !== null;

export interface Fetched {
  kept: number;
  unchanged: number;
  /** what could not be had, in words for the log; the last reading of it stays */
  failed: string[];
}

/**
 * A report's address, if it is on the Voicecap site this instance was given;
 * else null, and no link is shown. The worker can write to the database it
 * comes from.
 */
export function ownReport(address: string, env: Env = process.env): string | null {
  const url = URL.parse(address);
  return url && url.origin === home(env)?.origin && !url.username && !url.password ? url.href : null;
}

/** A site's readings, with links only to Voicecap's own address. */
export const readingsOf = (readings: Library.SiteReadings | null): Library.SiteReadings | null => readings && { ...readings, reports: readings.reports.map((url) => ownReport(url)).filter((url) => url !== null) };

/** `db` is asked for before each use, never held while an answer is awaited: it refuses a database that is no longer ours. */
export async function fetchReadings(options: { db: () => Library.Db; lib: Lib; env?: Env; fetch?: typeof fetch; maxBytes?: number }): Promise<Fetched> {
  const { db, lib, env = process.env, maxBytes = config.voicecap.maxBytes } = options;
  const base = home(env);
  const got: Fetched = { kept: 0, unchanged: 0, failed: [] };
  if (!base) return got;
  const token = env.A11YBLICK_VOICECAP_TOKEN?.trim();

  const json = async (url: URL): Promise<unknown> => {
    const response = await (options.fetch ?? fetch)(url, { redirect: "error", headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(config.voicecap.timeoutMs) });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > maxBytes) throw new Error("the answer is too large");
      parts.push(part);
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  };

  const list = (await json(new URL("sites.json", base))) as { format?: unknown; sites?: unknown } | null;
  if (list?.format !== 1 || !Array.isArray(list.sites)) throw new Error("the list of sites is not one this version can read");
  const held = new Map(lib.readingsKept(db()).map((r) => [r.address, r.shared]));
  for (const site of (list.sites as { address?: unknown; current?: { shared?: unknown; page?: unknown } | null }[]).slice(0, config.voicecap.maxSites)) {
    const { shared, page } = site?.current ?? {};
    const address = typeof site?.address === "string" ? (URL.parse(site.address)?.href ?? null) : null;
    if (!address || typeof shared !== "string" || typeof page !== "string") continue;
    if (held.get(address) === shared) {
      got.unchanged++;
      continue;
    }
    let reading: Library.Reading | null;
    const report = URL.parse(page, base);
    try {
      if (!report || ownReport(report.href, env) === null || !report.pathname.endsWith(".html")) throw new Error("its report is not on Voicecap's own address");
      const data = new URL(report);
      data.pathname = data.pathname.replace(/\.html$/, ".json");
      reading = lib.parseReading(await json(data));
      if (reading?.address !== address) throw new Error("its report is not one this version can read");
    } catch (error) {
      got.failed.push(`${address}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    lib.keepReading(db(), reading, { url: report.href, shared: shared.slice(0, 100) });
    got.kept++;
  }
  return got;
}
