import { storedRecord } from "./stored.ts";
import type { Db } from "./open.ts";
import { transaction } from "./open.ts";
import { requestScan } from "./queue.ts";

// Schedules (design §6.2). A site may have one for full scans and one for
// incremental scans. Times are in the instance's time zone (the TZ the
// process runs with), because "Sunday at 2 a.m." means the organization's
// Sunday.

export interface Schedule {
  every: "day" | "week" | "month";
  /** hour of the day, 0–23 */
  hour: number;
  /** for `week`: 0 Sunday … 6 Saturday */
  weekday?: number;
  /** for `month`: 1–28 */
  day?: number;
}

export interface Schedules {
  full?: Schedule;
  incremental?: Schedule;
}

export function validSchedule(value: unknown): value is Schedule {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  const int = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
  if (!int(s.hour, 0, 23)) return false;
  if (s.every === "day") return true;
  if (s.every === "week") return int(s.weekday, 0, 6);
  if (s.every === "month") return int(s.day, 1, 28);
  return false;
}

/** The first time the schedule falls strictly after `after`. */
export function nextOccurrence(schedule: Schedule, after: Date): Date {
  const at = new Date(after.getFullYear(), after.getMonth(), after.getDate(), schedule.hour, 0, 0, 0);
  const step = () => at.setDate(at.getDate() + 1);
  for (let i = 0; i < 400; i++) {
    const fits = schedule.every === "day" || (schedule.every === "week" && at.getDay() === schedule.weekday) || (schedule.every === "month" && at.getDate() === schedule.day);
    // A clock change can move the hour; hold it to the hour asked for.
    if (at.getHours() !== schedule.hour) at.setHours(schedule.hour, 0, 0, 0);
    if (fits && at.getTime() > after.getTime()) return at;
    step();
  }
  throw new Error("schedule never falls");
}

interface SiteScheduleRow {
  id: number;
  schedules: string;
  scheduled_through: string;
  created_at: string;
}

function parse(row: SiteScheduleRow): { schedules: Schedules; through: Partial<Record<"full" | "incremental", string>> } {
  const raw = storedRecord(row.schedules);
  const schedules: Schedules = {};
  if (validSchedule(raw.full)) schedules.full = raw.full;
  if (validSchedule(raw.incremental)) schedules.incremental = raw.incremental;
  return { schedules, through: Object.fromEntries(Object.entries(storedRecord(row.scheduled_through)).filter((e) => typeof e[1] === "string")) as Partial<Record<"full" | "incremental", string>> };
}

export interface NextScheduled {
  type: "full" | "incremental";
  at: string;
}

/** When the site's next scheduled scan starts, or null when it has no schedule. */
export function nextScheduled(db: Db, siteId: number): NextScheduled | null {
  const row = db.prepare("select id, schedules, scheduled_through, created_at from sites where id = ?").get(siteId) as SiteScheduleRow | undefined;
  if (!row) return null;
  const { schedules, through } = parse(row);
  let best: NextScheduled | null = null;
  for (const type of ["full", "incremental"] as const) {
    const schedule = schedules[type];
    if (!schedule) continue;
    const at = nextOccurrence(schedule, new Date(through[type] ?? row.created_at)).toISOString();
    // At the same moment the full scan is the one that runs.
    if (!best || at < best.at) best = { type, at };
  }
  return best;
}

export function setSchedules(db: Db, siteId: number, schedules: Schedules): void {
  for (const [type, schedule] of Object.entries(schedules)) if (schedule !== undefined && !validSchedule(schedule)) throw new Error(`not a schedule for ${type} scans`);
  // A new schedule counts from now: it does not fire for times already past.
  const through = { full: new Date().toISOString(), incremental: new Date().toISOString() };
  db.prepare("update sites set schedules = ?, scheduled_through = ? where id = ?").run(JSON.stringify(schedules), JSON.stringify(through), siteId);
}

/**
 * Put every scheduled scan that has come due into the queue (rule 5: by the
 * same rules as any request). A schedule missed several times while the
 * worker was off runs once, not once per miss. Returns what was queued.
 */
export function enqueueDue(db: Db, at: Date = new Date()): { siteId: number; type: "full" | "incremental" }[] {
  const queued: { siteId: number; type: "full" | "incremental" }[] = [];
  const rows = db.prepare("select id, schedules, scheduled_through, created_at from sites where schedules != '{}' and deleting_at is null").all() as unknown as SiteScheduleRow[];
  for (const row of rows) {
    transaction(db, () => {
      const { schedules, through } = parse(row);
      let changed = false;
      // Full first: when both are due, the incremental one merges into it.
      for (const type of ["full", "incremental"] as const) {
        const schedule = schedules[type];
        if (!schedule) continue;
        if (nextOccurrence(schedule, new Date(through[type] ?? row.created_at)).getTime() > at.getTime()) continue;
        requestScan(db, row.id, { type, trigger: "schedule", by: "schedule" });
        through[type] = at.toISOString();
        queued.push({ siteId: row.id, type });
        changed = true;
      }
      if (changed) db.prepare("update sites set scheduled_through = ? where id = ?").run(JSON.stringify(through), row.id);
    });
  }
  return queued;
}
