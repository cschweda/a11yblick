import type { Db } from "./open.ts";
import { transaction } from "./open.ts";

// A site behind one password (design §17.4): how the worker gets in without
// the password. It asks here, the web app signs in to the site and leaves the
// cookie a visitor would get, and it is gone from here once it is read.

export interface PassCookie { name: string; value: string }
export type PassAnswer = { cookies: PassCookie[] } | { problem: string };

/** Does the site stand behind a password that was entered here? */
export const passNeeded = (db: Db, siteId: number): boolean => db.prepare("select 1 from site_passes where site_id = ?").get(siteId) !== undefined;

/** Which sites do, as the accounts database has it: it decides, and this table follows. */
export function syncPasses(db: Db, siteIds: number[]): void {
  transaction(db, () => {
    const now = new Set(siteIds);
    for (const { site_id } of db.prepare("select site_id from site_passes").all() as { site_id: number }[]) if (!now.has(site_id)) db.prepare("delete from site_passes where site_id = ?").run(site_id);
    for (const id of now) db.prepare("insert into site_passes (site_id) select id from sites where id = ? on conflict do nothing").run(id);
  });
}

/** The worker asks. */
export const wantPass = (db: Db, siteId: number, now: Date = new Date()): void => void db.prepare("update site_passes set wanted_at = ?, cookies = null, problem = null where site_id = ?").run(now.toISOString(), siteId);
/** The worker no longer waits. */
export const leavePass = (db: Db, siteId: number): void => void db.prepare("update site_passes set wanted_at = null, cookies = null, problem = null where site_id = ?").run(siteId);

/** What the web app left, taken away as it is read; null while there is nothing. */
export function takePass(db: Db, siteId: number): PassAnswer | null {
  const row = db.prepare("select cookies, problem from site_passes where site_id = ? and wanted_at is null and (cookies is not null or problem is not null)").get(siteId) as { cookies: string | null; problem: string | null } | undefined;
  if (!row) return null;
  leavePass(db, siteId);
  return row.cookies ? { cookies: JSON.parse(row.cookies) as PassCookie[] } : { problem: row.problem! };
}

/** The sites the worker waits for. */
export const passesWanted = (db: Db): number[] => (db.prepare("select p.site_id from site_passes p join sites s on s.id = p.site_id where p.wanted_at is not null and s.deleting_at is null order by p.wanted_at").all() as { site_id: number }[]).map((r) => r.site_id);
/** The web app answers; not when nobody waits any more. */
export const givePass = (db: Db, siteId: number, answer: PassAnswer): boolean =>
  db.prepare("update site_passes set wanted_at = null, cookies = ?, problem = ? where site_id = ? and wanted_at is not null").run("cookies" in answer ? JSON.stringify(answer.cookies) : null, "problem" in answer ? answer.problem : null, siteId).changes > 0;
