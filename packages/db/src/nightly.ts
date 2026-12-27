import { closeSync, createReadStream, createWriteStream, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import config from "../../../a11yblick.config.ts";
import { backupDb, refuseForeign } from "./open.ts";

// The nightly backup (design §13.3), modelled on the one that has served the
// ICJIA File Accessibility Audit. The web app starts it (nightly-main.ts);
// these are its rules:
//
//   - a missing database fails the run: none is ever made and then "backed up";
//   - a copy is checked, compressed, read back from the disk and checked
//     again, and only then given a backup's name. Until then it is called
//     `.partial`, which nothing here takes for a backup;
//   - the newest few SOUND copies are kept. A damaged one is named and not
//     counted, so it cannot push out a good one, and a run that fails removes
//     nothing;
//   - only files of its own naming are ever removed;
//   - what happened is written beside the copies, so that backups that have
//     quietly stopped are seen (nightlyReport).
//
// Files go through as streams: the memory used does not grow with the
// database. Nothing is written to /tmp, which in the container is memory.

const { hour, minute, kept: KEEP, staleHours, retryMinutes } = config.retention.nightly;

const COPY = /^a11yblick-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.db\.gz$/;
const UNFINISHED = /^a11yblick-(accounts-)?\d{8}T\d{6}Z\.db\S*\.partial(-wal|-shm|-journal)?$/;
/** An unfinished file this old belongs to a run that was killed: one takes a minute at most. */
const ABANDONED_MS = 3_600_000;
const LAST = "last-backup.json";
const FAILURE = "last-failure.json";

export interface NightlyBackup {
  finishedAt: string;
  file: string;
  /** null when there was no accounts database to copy */
  accountsFile: string | null;
  /** both files, compressed */
  bytes: number;
  /** counted in the copy as read back from the disk */
  holds: { sites: number; scans: number; pages: number; ledgerEntries: number; accounts: number };
  removed: string[];
  /** older copies that no longer open; not counted among those kept */
  damaged: string[];
}

export interface NightlyReport {
  /** `late`: the newest is older than `staleHours`. `failing`: the last try failed, and the newest is not late yet. */
  state: "ok" | "failing" | "late" | "none";
  last: NightlyBackup | null;
  failure: { at: string; reason: string } | null;
  kept: number;
  oldestAt: string | null;
  /** tomorrow's, or this night's next try when it has not worked yet */
  nextAt: string;
  schedule: { hour: number; minute: number; keep: number; staleHours: number; retryMinutes: number };
}

/** The nightly copies have a folder of their own, apart from the ones `rebuild.sh` takes before an update. */
export const nightlyFolder = (backups: string): string => join(backups, "nightly");

const removeCopy = (file: string) => {
  for (const end of ["", "-wal", "-shm", "-journal"]) rmSync(`${file}${end}`, { force: true });
};

const COUNTS = {
  scans: { sites: "sites", scans: "scans", pages: "pages", ledgerEntries: "scan_ledger" },
  accounts: { accounts: "users" },
} as const;

/** Whether a database is sound, and how much is in it. Throws when it is damaged or is not the one expected. */
function inspect<K extends keyof typeof COUNTS>(file: string, kind: K): Record<keyof (typeof COUNTS)[K], number> {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    if (kind === "scans") refuseForeign(db);
    const { integrity_check: said } = db.prepare("pragma integrity_check").get() as { integrity_check: string };
    if (said !== "ok") throw new Error(`the copy failed its integrity check: ${said}`);
    return Object.fromEntries(Object.entries(COUNTS[kind]).map(([name, table]) => [name, (db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n])) as Record<keyof (typeof COUNTS)[K], number>;
  } finally {
    db.close();
  }
}

/** Copy, check, compress, read back, check again. Leaves `<name>.gz.partial`, on the disk and sound. */
async function copyOf<K extends keyof typeof COUNTS>(source: string, name: string, kind: K): Promise<ReturnType<typeof inspect<K>>> {
  const raw = `${name}.raw.partial`;
  const packed = `${name}.gz.partial`;
  const again = `${name}.again.partial`;
  // Closed to others before anything is in them, not after.
  for (const file of [raw, packed, again]) writeFileSync(file, "", { mode: 0o600, flag: "wx" });
  try {
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      db.exec("pragma busy_timeout = 5000");
      await backupDb(db, raw);
    } finally {
      db.close();
    }
    const holds = inspect(raw, kind);
    await pipeline(createReadStream(raw), createGzip(), createWriteStream(packed));
    const fd = openSync(packed, "r+");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    removeCopy(raw); // before the next, so that no more than one copy's room is needed
    await pipeline(createReadStream(packed), createGunzip(), createWriteStream(again));
    const reread = inspect(again, kind);
    if (JSON.stringify(reread) !== JSON.stringify(holds)) throw new Error("the copy read back from the disk is not the one that was written");
    return reread;
  } catch (error) {
    rmSync(packed, { force: true });
    throw error;
  } finally {
    removeCopy(raw);
    removeCopy(again);
  }
}

async function opens(file: string): Promise<boolean> {
  try {
    await pipeline(createReadStream(file), createGunzip(), new Writable({ write: (_chunk, _encoding, done) => done() }));
    return true;
  } catch {
    return false;
  }
}

const accountsName = (file: string) => file.replace("a11yblick-", "a11yblick-accounts-");

/** The nightly copies in a folder, newest first. */
export function nightlyFiles(folder: string): { file: string; accountsFile: string | null; at: Date }[] {
  // No folder yet is no backup yet. One that cannot be read is an error, and never "none" (eighth audit).
  let names: Set<string>;
  try {
    names = new Set(readdirSync(folder));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return [...names]
    .filter((name) => COPY.test(name))
    .sort()
    .reverse()
    .map((file) => {
      const [, y, mo, d, h, mi, s] = COPY.exec(file)!;
      return { file, accountsFile: names.has(accountsName(file)) ? accountsName(file) : null, at: new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`) };
    });
}

function writeNote(folder: string, name: string, note: object): void {
  const file = join(folder, name);
  rmSync(`${file}.tmp`, { force: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(note, null, 2) + "\n", { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/** Take one, check it, and let go of the oldest. */
export async function takeNightly(options: { db: string; accounts?: string | undefined; to: string; keep?: number; now?: Date }): Promise<NightlyBackup> {
  if (!existsSync(options.db)) throw new Error(`no database at ${options.db}`);
  const { to } = options;
  mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(to)) {
    if (!UNFINISHED.test(name)) continue;
    const age = Date.now() - (statSync(join(to, name), { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > ABANDONED_MS) rmSync(join(to, name), { force: true });
  }

  let at = options.now ?? new Date();
  const nameAt = () => `a11yblick-${at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}.db`;
  // Two in the same second (one by hand, one by the clock) do not share a name.
  while (existsSync(join(to, `${nameAt()}.gz`)) || existsSync(join(to, `${nameAt()}.gz.partial`))) at = new Date(at.getTime() + 1000);
  const file = `${nameAt()}.gz`;
  const accountsFile = options.accounts && existsSync(options.accounts) ? accountsName(file) : null;
  const path = (name: string) => join(to, name);
  let holds: NightlyBackup["holds"];
  try {
    const scans = await copyOf(options.db, path(nameAt()), "scans");
    const people = accountsFile ? await copyOf(options.accounts!, path(accountsName(nameAt())), "accounts") : { accounts: 0 };
    holds = { ...scans, ...people };
    // The accounts first: a scan copy with its name is one that is whole.
    if (accountsFile) renameSync(path(`${accountsFile}.partial`), path(accountsFile));
    renameSync(path(`${file}.partial`), path(file));
  } catch (error) {
    for (const name of [file, accountsName(file)]) rmSync(path(`${name}.partial`), { force: true });
    throw error;
  }

  // Everything above has to have worked before anything older goes.
  const keep = Math.max(1, Math.floor(options.keep ?? KEEP));
  const removed: string[] = [];
  const damaged: string[] = [];
  let sound = 1;
  for (const old of nightlyFiles(to)) {
    if (old.file === file) continue;
    const both = [old.file, ...(old.accountsFile ? [old.accountsFile] : [])];
    if (sound >= keep) {
      for (const name of both) rmSync(path(name), { force: true });
      removed.push(old.file);
    } else if ((await Promise.all(both.map((name) => opens(path(name))))).every(Boolean)) sound++;
    else damaged.push(old.file);
  }

  const bytes = [file, ...(accountsFile ? [accountsFile] : [])].reduce((sum, name) => sum + statSync(path(name)).size, 0);
  const made: NightlyBackup = { finishedAt: (options.now ?? new Date()).toISOString(), file, accountsFile, bytes, holds, removed, damaged };
  writeNote(to, LAST, made);
  rmSync(path(FAILURE), { force: true });
  return made;
}

/** Keep why the last try failed, for the status page and for when to try again. */
export function noteNightlyFailure(folder: string, reason: string, at: Date = new Date()): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeNote(folder, FAILURE, { at: at.toISOString(), reason });
}

function readNote<T>(folder: string, name: string, time: keyof T): T | null {
  try {
    const note = JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
    return Number.isNaN(new Date(note[time] as string).getTime()) ? null : note;
  } catch {
    return null; // not there, or not whole: either way, no news of a backup
  }
}

/** The last time, up to `now`, that the clock stood at the nightly hour. */
function lastHour(now: Date): Date {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  if (at > now) at.setDate(at.getDate() - 1);
  return at;
}

/** Whether one should be taken now: none since the last nightly hour, and no failure just now. */
export function nightlyDue(folder: string, now: Date = new Date()): boolean {
  const last = readNote<NightlyBackup>(folder, LAST, "finishedAt");
  if (last && new Date(last.finishedAt) >= lastHour(now)) return false;
  const failure = readNote<{ at: string; reason: string }>(folder, FAILURE, "at");
  return !failure || now.getTime() - new Date(failure.at).getTime() >= retryMinutes * 60_000;
}

/** How the nightly backup stands. Names files, never the folder they are in. */
export function nightlyReport(folder: string, now: Date = new Date()): NightlyReport {
  const last = readNote<NightlyBackup>(folder, LAST, "finishedAt");
  const failure = readNote<{ at: string; reason: string }>(folder, FAILURE, "at");
  const files = nightlyFiles(folder).filter((f) => !last?.damaged?.includes(f.file));
  let next = lastHour(now);
  if (last && new Date(last.finishedAt) >= next) next.setDate(next.getDate() + 1);
  else next = new Date(Math.max(now.getTime(), failure ? new Date(failure.at).getTime() + retryMinutes * 60_000 : 0));
  const late = last !== null && now.getTime() - new Date(last.finishedAt).getTime() > staleHours * 3_600_000;
  return {
    state: late ? "late" : failure ? "failing" : last ? "ok" : "none",
    last,
    failure,
    kept: files.length,
    oldestAt: files.at(-1)?.at.toISOString() ?? null,
    nextAt: next.toISOString(),
    schedule: { hour, minute, keep: KEEP, staleHours, retryMinutes },
  };
}
