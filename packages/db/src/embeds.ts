import { counting } from "./count.ts";
import type { Db } from "./open.ts";
import type { Pair } from "./store.ts";
import { storedNotes } from "./stored.ts";

// Content shown inside a site's pages in a frame from another address: a
// chart, a map, a video or a form (design §10.6). Its failures count, because
// visitors meet it on the page, but its code comes from its supplier. Known
// by the frame's host, the one thing a scan keeps of it. Read from what was
// found: nothing here changes a result or a score.

/** Names people know, for the hosts they come from. A host that is not here is shown as it is. */
const NAMES: [suffix: string, name: string][] = [
  ["youtube.com", "YouTube"],
  ["youtube-nocookie.com", "YouTube"],
  ["vimeo.com", "Vimeo"],
  ["arcgis.com", "ArcGIS"],
  ["public.tableau.com", "Tableau Public"],
  // The State of Illinois' own Tableau server: it says so in its answers.
  ["public.data.illinois.gov", "Tableau"],
  ["constantcontact.com", "Constant Contact"],
  ["constantcontactpages.com", "Constant Contact"],
  ["list-manage.com", "Mailchimp"],
  ["app.powerbi.com", "Power BI"],
  ["app.powerbigov.us", "Power BI"],
  ["docs.google.com", "Google Docs"],
  ["calendar.google.com", "Google Calendar"],
  ["facebook.com", "Facebook"],
  ["issuu.com", "Issuu"],
];
export const supplierName = (host: string): string | null => NAMES.find(([suffix]) => host === suffix || host.endsWith(`.${suffix}`))?.[1] ?? null;

/** The host of the frame a result is inside, or null when it is in the page itself. */
export const frameOf = (notes: string | null | undefined): string | null => storedNotes(notes).find((n) => n.frame)?.frame ?? null;

export interface EmbeddedTests {
  /** failed tests where every failing element is in embedded content */
  failed: number;
  /** failed tests where the page's own content fails as well */
  withOwn: number;
  /** tests that wait for a person, where every open question is about embedded content */
  waiting: number;
  /** whose content it is: a known name, or the host */
  from: string[];
}

/** Of the tests in these pages' score (a criterion on a page), those that embedded content alone keeps from passing. */
export function countEmbedded(db: Db, siteId: number, read: () => readonly { pageId: number; pairs: Record<string, Pair> | null }[]): EmbeddedTests {
  const out: EmbeddedTests = { failed: 0, withOwn: 0, waiting: 0, from: [] };
  type Row = { id: number; page_id: number; notes: string | null };
  // Only pages with something in a frame are looked at closer: on most sites there are none.
  const framed = (sql: string) => new Map((db.prepare(sql).all(siteId) as Row[]).flatMap((r) => { const host = frameOf(r.notes); return host ? [[r.id, { host, pageId: r.page_id }] as const] : []; }));
  const failures = framed(`select o.id, o.page_id, n.body as notes from occurrences o join issues i on i.id = o.issue_id join engine_notes n on n.id = o.note_id where i.site_id = ? and i.scored = 1 and i.state <> 'false-positive' and o.state = 'open' and n.body like '%"frame"%'`);
  const questions = framed(`select r.id, r.page_id, n.body as notes from review_items r join engine_notes n on n.id = r.note_id where r.site_id = ? and r.verdict <> 'pass' and n.body like '%"frame"%'`);
  if (failures.size + questions.size === 0) return out;
  const near = new Set([...failures.values(), ...questions.values()].map((f) => f.pageId));
  const counts = counting(db, siteId);
  const open = db.prepare("select o.id from occurrences o join issues i on i.id = o.issue_id where o.page_id = ? and o.state = 'open' and i.state <> 'false-positive' and o.issue_id in (select value from json_each(?))");
  const passed = db.prepare("select 1 from review_items where id = ? and verdict = 'pass'");
  const from = new Set<string>();
  for (const { pageId, pairs } of read()) {
    if (!near.has(pageId)) continue;
    for (const [criterion, pair] of Object.entries(pairs ?? {})) {
      const is = counts.of(pageId, criterion, pair);
      const waits = counts.waits(pageId, criterion, pair);
      if (is !== "failed" && !waits) continue;
      const ids = is === "failed" ? (open.all(pageId, JSON.stringify(pair.issues)) as { id: number }[]).map((o) => o.id) : (pair.asks ?? []).filter((id) => !passed.get(id));
      const hosts = ids.flatMap((id) => (is === "failed" ? failures : questions).get(id)?.host ?? []);
      if (hosts.length === 0) continue;
      const alone = hosts.length === ids.length;
      if (is === "failed") out[alone ? "failed" : "withOwn"]++;
      else if (alone) out.waiting++;
      if (alone || is === "failed") for (const host of hosts) from.add(supplierName(host) ?? host);
    }
  }
  out.from = [...from].sort((a, b) => a.localeCompare(b, "en"));
  return out;
}

/** For each issue of a site whose every open element is in embedded content: the hosts it is from. */
export function embeddedIssues(db: Db, siteId: number): Map<number, string[]> {
  const rows = db
    .prepare(`select o.issue_id as id, n.body as notes from occurrences o join issues i on i.id = o.issue_id left join engine_notes n on n.id = o.note_id
      where i.site_id = ? and o.state = 'open' and exists (select 1 from occurrences x join engine_notes m on m.id = x.note_id where x.issue_id = i.id and x.state = 'open' and m.body like '%"frame"%')`)
    .all(siteId) as { id: number; notes: string | null }[];
  const out = new Map<number, string[]>();
  const own = new Set<number>();
  for (const r of rows) {
    const host = frameOf(r.notes);
    if (!host) own.add(r.id);
    else if (!out.get(r.id)?.includes(host)) out.set(r.id, [...(out.get(r.id) ?? []), host]);
  }
  for (const id of own) out.delete(id);
  return out;
}
