import { readFileSync } from "node:fs";
import config from "../../../../a11yblick.config.ts";

// The server's memory, for admins (design §13): how much is available, how
// much swap is used, and whether it is getting low. Linux says so in
// /proc/meminfo, which inside a container is the whole server's. "Available"
// is what can be had without swapping, the figure that matters; swap that is
// nearly full means little while there is memory to spare.

export type MemoryLevel = "ok" | "low" | "very-low";
export interface MemoryNow { totalBytes: number; availableBytes: number; swapTotalBytes: number; swapFreeBytes: number }
export interface MemoryReport extends MemoryNow { level: MemoryLevel; lowest: { at: string; availableBytes: number } | null; lowBelowBytes: number; since: string }

const { lowPercent, veryLowPercent, lookEverySeconds, samplesBeforeAlert, recoverPercent } = config.instance.memory;

export function parseMeminfo(text: string): MemoryNow | null {
  const of = (key: string) => {
    const found = new RegExp(`^${key}:\\s+(\\d+) kB`, "m").exec(text);
    return found ? Number(found[1]) * 1024 : null;
  };
  const totalBytes = of("MemTotal");
  const availableBytes = of("MemAvailable");
  if (!totalBytes || availableBytes === null) return null;
  return { totalBytes, availableBytes, swapTotalBytes: of("SwapTotal") ?? 0, swapFreeBytes: of("SwapFree") ?? 0 };
}

const percent = (m: MemoryNow) => (m.availableBytes / m.totalBytes) * 100;
export const levelOf = (m: MemoryNow): MemoryLevel => (percent(m) < veryLowPercent ? "very-low" : percent(m) < lowPercent ? "low" : "ok");

/**
 * Follows the figures and says when to raise an alert: once memory has been
 * low for a few looks in a row, and not again until it has recovered or got
 * much worse, so that a scan's brief peak is no alarm and a long squeeze is one.
 */
export class MemoryWatch {
  private readonly seen: { at: number; availableBytes: number }[] = [];
  private lowInARow = 0;
  private told: MemoryLevel = "ok";

  look(now: MemoryNow, at: number = Date.now()): MemoryLevel | null {
    this.seen.push({ at, availableBytes: now.availableBytes });
    while (this.seen.length && this.seen[0]!.at < at - 86_400_000) this.seen.shift();
    const level = levelOf(now);
    this.lowInARow = level === "ok" ? 0 : this.lowInARow + 1;
    if (percent(now) >= recoverPercent) this.told = "ok";
    if (this.lowInARow < samplesBeforeAlert || level === this.told || (level === "low" && this.told === "very-low")) return null;
    this.told = level;
    return level;
  }

  /** The least available in the last 24 hours, or since the web app started. */
  lowest(): { at: string; availableBytes: number } | null {
    const least = this.seen.reduce<{ at: number; availableBytes: number } | null>((low, s) => (low && low.availableBytes <= s.availableBytes ? low : s), null);
    return least && { at: new Date(least.at).toISOString(), availableBytes: least.availableBytes };
  }
}

function read(): MemoryNow | null {
  try {
    return parseMeminfo(readFileSync("/proc/meminfo", "utf8"));
  } catch {
    return null; // not Linux
  }
}

const watch = new MemoryWatch();
const since = new Date().toISOString();
const mb = (bytes: number) => `${Math.round(bytes / 1048576).toLocaleString("en-US")} MB`;

/** For an admin's status page; null where the system does not say. */
export function memoryReport(): MemoryReport | null {
  const now = read();
  return now && { ...now, level: levelOf(now), lowest: watch.lowest(), lowBelowBytes: Math.round((now.totalBytes * lowPercent) / 100), since };
}

/** Look now and then for as long as the web app runs; `raise` is told of a squeeze. */
export function watchMemory(raise: (alert: { kind: string; message: string }) => void): void {
  const look = () => {
    const now = read();
    if (!now) return;
    const level = watch.look(now);
    if (!level) return;
    raise({ kind: level === "low" ? "memory-low" : "memory-very-low", message: `The server is ${level === "low" ? "low" : "very low"} on memory: ${mb(now.availableBytes)} available of ${mb(now.totalBytes)}, and ${mb(now.swapTotalBytes - now.swapFreeBytes)} of ${mb(now.swapTotalBytes)} swap used.` });
  };
  look();
  setInterval(look, lookEverySeconds * 1000).unref();
}
