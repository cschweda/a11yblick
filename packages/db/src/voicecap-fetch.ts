import config from "../../../a11yblick.config.ts";
import { parseReading } from "./voicecap.ts";
import type { Reading } from "./voicecap.ts";

// Fetching the reports Voicecap publishes. Only the address an instance was
// given is asked, no redirect is followed, and what comes back is data: it is
// read field by field and shown as text.
//
// It is done in a process of its own (voicecap-main.ts), held to an amount of
// memory: an answer within the limit on its size can take many times that
// once it is read, and the web app has people to answer.

type Env = Record<string, string | undefined>;

/** The Voicecap site this instance was given: https and nothing else; null when there is none. */
export function voicecapHome(env: Env): URL | null {
  const url = URL.parse(env.A11YBLICK_VOICECAP_URL?.trim() ?? "");
  if (url?.protocol !== "https:" || url.username || url.password) return null;
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  url.search = url.hash = "";
  return url;
}

/** A report's address, if it is on that site; else null. */
export function ownReport(address: string, env: Env): string | null {
  const url = URL.parse(address);
  return url && url.origin === voicecapHome(env)?.origin && !url.username && !url.password ? url.href : null;
}

/** What became of one report on the list. */
export type Report = { is: "unchanged" } | { is: "failed"; why: string } | { is: "read"; reading: Reading; url: string; shared: string };

export interface ReportsOptions {
  env: Env;
  /** the reports held, and the stamp each had */
  held: { address: string; shared: string }[];
  fetch?: typeof fetch;
  maxBytes?: number;
}

/** Each report on the list, one at a time. Throws when the list itself cannot be read. */
export async function* reports(options: ReportsOptions): AsyncGenerator<Report> {
  const { env, maxBytes = config.voicecap.maxBytes } = options;
  const base = voicecapHome(env);
  if (!base) return;
  const token = env.A11YBLICK_VOICECAP_TOKEN?.trim();

  const json = async (url: URL, most: number): Promise<unknown> => {
    const response = await (options.fetch ?? fetch)(url, { redirect: "error", headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(config.voicecap.timeoutMs) });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > most) throw new Error("the answer is too large");
      parts.push(part);
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  };

  const list = (await json(new URL("sites.json", base), Math.min(maxBytes, config.voicecap.maxListBytes))) as { format?: unknown; sites?: unknown } | null;
  if (list?.format !== 1 || !Array.isArray(list.sites)) throw new Error("the list of sites is not one this version can read");
  const held = new Map(options.held.map((r) => [r.address, r.shared]));
  for (const site of (list.sites as { address?: unknown; current?: { shared?: unknown; page?: unknown } | null }[]).slice(0, config.voicecap.maxSites)) {
    const { shared, page } = site?.current ?? {};
    const address = typeof site?.address === "string" && site.address.length <= 2_000 ? (URL.parse(site.address)?.href ?? null) : null;
    if (!address || typeof shared !== "string" || typeof page !== "string") continue;
    if (held.get(address) === shared.slice(0, 100)) {
      yield { is: "unchanged" };
      continue;
    }
    const report = URL.parse(page, base);
    let got: Report;
    try {
      if (!report || ownReport(report.href, env) === null || !report.pathname.endsWith(".html")) throw new Error("its report is not on Voicecap's own address");
      const data = new URL(report);
      data.pathname = data.pathname.replace(/\.html$/, ".json");
      const reading = parseReading(await json(data, maxBytes));
      if (reading?.address !== address) throw new Error("its report is not one this version can read");
      got = { is: "read", reading, url: report.href, shared: shared.slice(0, 100) };
    } catch (error) {
      got = { is: "failed", why: `${address}: ${error instanceof Error ? error.message.slice(0, 200) : "not read"}` };
    }
    yield got;
  }
}
