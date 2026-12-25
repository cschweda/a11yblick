import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type * as Library from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// What NVDA said on the pages scanned here, from the reports Voicecap
// publishes. The web app sees to it and never the worker, because of the
// token; the fetching and reading are done by a process of its own, which can
// run out of memory without taking the app with it (voicecap-fetch.ts).

type Lib = typeof Library;
type Env = NodeJS.ProcessEnv;
type Held = { address: string; shared: string }[];
type Line = Library.VoicecapReport;

/** As `voicecapHome`, which is not at hand before the library is loaded. */
export function voicecapOn(env: Env = process.env): boolean {
  const url = URL.parse(env.A11YBLICK_VOICECAP_URL?.trim() ?? "");
  return url?.protocol === "https:" && !url.username && !url.password;
}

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
  return url && voicecapOn(env) && url.origin === URL.parse(env.A11YBLICK_VOICECAP_URL!.trim())!.origin && !url.username && !url.password ? url.href : null;
}

/** A site's readings, with links only to Voicecap's own address. */
export const readingsOf = (readings: Library.SiteReadings | null): Library.SiteReadings | null => readings && { ...readings, reports: readings.reports.map((url) => ownReport(url)).filter((url) => url !== null) };

/** Characters in one line from the process: a report at its largest, and room to spare. */
const LINE_MAX = 32 * 1024 * 1024;

/** The reports, read by a process of its own. `library` is where @a11yblick/db was found. */
export async function* readElsewhere(library: string, held: Held, env: Env = process.env): AsyncGenerator<Line> {
  // Only what it needs: no key of the web app's goes with it, but the one for Voicecap.
  const child = spawn(process.execPath, [`--max-old-space-size=${config.voicecap.childMemoryMb}`, join(dirname(library), "voicecap-main.ts")], {
    env: { PATH: env.PATH ?? "", A11YBLICK_VOICECAP_URL: env.A11YBLICK_VOICECAP_URL ?? "", A11YBLICK_VOICECAP_TOKEN: env.A11YBLICK_VOICECAP_TOKEN ?? "", ...(env.NODE_EXTRA_CA_CERTS ? { NODE_EXTRA_CA_CERTS: env.NODE_EXTRA_CA_CERTS } : {}) },
    // What Node says when it runs out of memory is long, and says no more than the status does.
    stdio: ["pipe", "pipe", "ignore"],
    timeout: config.voicecap.childMinutes * 60_000,
    killSignal: "SIGKILL",
  });
  const ended = new Promise<string>((resolve) => {
    child.on("error", (error) => resolve(`it could not be started: ${error.message}`));
    child.on("close", (code, signal) => resolve(signal ? `the reading was stopped before it was done (${signal})` : `the reading ended with status ${code}`));
  });
  child.stdin.on("error", () => {}); // it may be gone before it has read this
  child.stdin.end(JSON.stringify(held));
  try {
    let size = 0;
    child.stdout.on("data", (part: Buffer) => {
      const end = part.lastIndexOf(10);
      size = end < 0 ? size + part.length : part.length - end - 1;
      if (size > LINE_MAX) child.kill("SIGKILL");
    });
    for await (const text of createInterface({ input: child.stdout })) {
      const line = JSON.parse(text) as Line | { is: "done" } | { is: "stopped"; why: string };
      if (line.is === "done") return;
      if (line.is === "stopped") throw new Error(line.why);
      yield line;
    }
    throw new Error(await ended);
  } finally {
    child.kill("SIGKILL");
  }
}

/** `db` is asked for before each use, never held while an answer is awaited: it refuses a database that is no longer ours. */
export async function fetchReadings(options: { db: () => Library.Db; lib: Lib; read: (held: Held) => AsyncIterable<Line> }): Promise<Fetched> {
  const { db, lib } = options;
  const got: Fetched = { kept: 0, unchanged: 0, failed: [] };
  for await (const line of options.read(lib.readingsKept(db()))) {
    if (line.is === "unchanged") got.unchanged++;
    else if (line.is === "failed") got.failed.push(line.why);
    else {
      lib.keepReading(db(), line.reading, { url: line.url, shared: line.shared });
      got.kept++;
    }
  }
  return got;
}
