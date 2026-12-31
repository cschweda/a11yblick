import { needPerson } from "./elsewhere.ts";
import type { Db } from "./open.ts";
import { ACTIVE_STATES } from "./queue.ts";
import { isLeftToDo } from "./standard.ts";

// What scans found that is new (design §6.4), for the email to the
// superadmins. Numbers, and the name of the site: what a scanned page says is
// in the app, never in a message.

export interface SiteNews {
  siteId: number;
  name: string;
  /** elements that fail WCAG 2.1 A or AA and did not, or came back after they were fixed */
  failures: number;
  /** the pages those are on */
  failurePages: number;
  /** new questions about A or AA for a person, and passes that a scan spoke against */
  questions: number;
  /** pieces of third-party content seen for the first time, that a person has to fix or pass */
  content: number;
}

/** What the scans that ended after `after` and up to `upTo` found, for each site where that is something and is still so. */
export function newsBetween(db: Db, after: string, upTo: string): SiteNews[] {
  const ended = "select id from scans where finished_at > ?1 and finished_at <= ?2";
  const rows = db
    .prepare(
      `with ended as (${ended}),
       failing as (
         select i.site_id, o.id, o.page_id from occurrences o join issues i on i.id = o.issue_id join pages p on p.id = o.page_id
         where o.opened_scan in ended and o.state = 'open' and i.state in ('open', 'acknowledged') and i.scored = 1 and p.set_aside_at is null),
       asked as (
         select r.site_id, r.id from review_items r join pages p on p.id = r.page_id
         where (r.first_seen_scan in ended or case when json_valid(reopened) then json_extract(reopened, '$.scan') end in ended) and ${isLeftToDo()} and p.set_aside_at is null)
       select s.id as siteId, substr(s.name, 1, 200) as name,
         (select count(*) from failing where site_id = s.id) as failures,
         (select count(distinct page_id) from failing where site_id = s.id) as failurePages,
         (select count(*) from asked where site_id = s.id) as questions,
         0 as content
       from sites s where s.deleting_at is null order by s.name collate nocase, s.id`,
    )
    .all(after, upTo) as unknown as SiteNews[];
  const seen = db.prepare("select id from elsewhere e where found_at > ? and found_at <= ? and exists (select 1 from elsewhere_links l where l.content_id = e.id)").all(after, upTo) as { id: number }[];
  const content = needPerson(db, seen.map((e) => e.id));
  for (const row of rows) row.content = content.get(row.siteId) ?? 0;
  return rows.filter((r) => r.failures || r.questions || r.content);
}

/** When the first scan that ended after `after` did; null when none has. */
export const firstEndedAfter = (db: Db, after: string): string | null => (db.prepare("select min(finished_at) as at from scans where finished_at > ?").get(after) as { at: string | null }).at;

/** Whether a scan is at work or waits its turn. One that is paused or stalled may stay so for days, and is not waited for. */
export const scansGoOn = (db: Db): boolean => {
  const working = ACTIVE_STATES.filter((s) => s !== "paused" && s !== "stalled").map((s) => `'${s}'`).join(", ");
  return (db.prepare(`select exists (select 1 from scans where state in (${working})) or exists (select 1 from scan_requests where state = 'queued') as n`).get() as { n: number }).n === 1;
};
