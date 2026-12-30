import type { ElsewhereOnCard } from "./elsewhere.ts";
import { counting } from "./count.ts";
import type { Db } from "./open.ts";
import type { Pair } from "./store.ts";
import { storedNotes } from "./stored.ts";

// Content shown inside a site's pages in a frame from another address: a
// chart, a map, a video or a form (design §10.6). Its failures count, because
// visitors meet it on the page, but its code comes from its supplier. Known
// by the frame's host, the one thing a scan keeps of it. Read from what was
// found: nothing here changes a result or a score.

/** Names people know, for the hosts they come from, and what each usually supplies. A host that is not here is shown as it is. */
const NAMES: [suffix: string, name: string, kind: string][] = [
  ["youtube.com", "YouTube", "Video"],
  ["youtube-nocookie.com", "YouTube", "Video"],
  ["vimeo.com", "Vimeo", "Video"],
  ["arcgis.com", "ArcGIS", "Map"],
  ["public.tableau.com", "Tableau Public", "Data dashboard"],
  // The State of Illinois' own Tableau server: it says so in its answers.
  ["public.data.illinois.gov", "Tableau", "Data dashboard"],
  ["constantcontact.com", "Constant Contact", "Email sign-up form"],
  ["constantcontactpages.com", "Constant Contact", "Email sign-up form"],
  ["list-manage.com", "Mailchimp", "Email sign-up form"],
  ["app.powerbi.com", "Power BI", "Data dashboard"],
  ["app.powerbigov.us", "Power BI", "Data dashboard"],
  ["docs.google.com", "Google Docs", "Document or form"],
  ["calendar.google.com", "Google Calendar", "Calendar"],
  ["facebook.com", "Facebook", "Social media feed"],
  ["issuu.com", "Issuu", "Publication"],
];
const known = (host: string) => NAMES.find(([suffix]) => host === suffix || host.endsWith(`.${suffix}`));
export const supplierName = (host: string): string | null => known(host)?.[1] ?? null;
/** What this supplier usually supplies: a scan keeps where content is from, not what it is. */
export const contentKind = (host: string): string => known(host)?.[2] ?? "Embedded content";

/** In SQL, of a row of review_items called `r`: not inside any frame. A pass for many covers no other: inside third-party content each needs its note. */
export const NOT_FRAMED = `not exists (select 1 from engine_notes f where f.id = r.note_id and f.body like '%"frame"%')`;

/** The host of the frame a result is inside, or null when it is in the page itself. */
export const frameOf = (notes: string | null | undefined): string | null => storedNotes(notes).find((n) => n.frame)?.frame ?? null;

/**
 * Whether a frame's host is somebody else's. A frame of the site's own can be
 * one that no engine can place an element in (a sandboxed one, say), and what
 * is under the site's own name is the site's to answer for: never called a
 * third party's.
 */
export function othersHost(db: Db, siteId: number): (host: string) => boolean {
  const site = db.prepare("select base_url from sites where id = ?").get(siteId) as { base_url: string } | undefined;
  const own = site ? new URL(site.base_url).host.replace(/^www\./, "") : null;
  return (host) => own === null || (host !== own && !host.endsWith(`.${own}`));
}

// What was open on a page in the last completed scan that read it, which is what the score is made of. A scan
// under way, or one that was cancelled, has already changed the occurrences, and must change nothing said of the score (§7.3).
const LAST = "(select max(r.scan_id) from page_results r join scans s on s.id = r.scan_id where r.page_id = o.page_id and s.state = 'completed')";
const STOOD = `(o.state = 'open' or (o.state = 'fixed' and o.fixed_scan > ${LAST})) and o.first_seen_scan <= ${LAST}`;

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
  const others = othersHost(db, siteId);
  // Only pages with something in a frame are looked at closer: on most sites there are none.
  const framed = (sql: string) => new Map((db.prepare(sql).all(siteId) as Row[]).flatMap((r) => { const host = frameOf(r.notes); return host && others(host) ? [[r.id, { host, pageId: r.page_id }] as const] : []; }));
  const failures = framed(`select o.id, o.page_id, n.body as notes from occurrences o join issues i on i.id = o.issue_id join engine_notes n on n.id = o.note_id where i.site_id = ? and i.scored = 1 and i.state <> 'false-positive' and n.body like '%"frame"%' and ${STOOD}`);
  const questions = framed(`select r.id, r.page_id, n.body as notes from review_items r join engine_notes n on n.id = r.note_id where r.site_id = ? and r.verdict <> 'pass' and n.body like '%"frame"%'`);
  if (failures.size + questions.size === 0) return out;
  const near = new Set([...failures.values(), ...questions.values()].map((f) => f.pageId));
  const counts = counting(db, siteId);
  const open = db.prepare(`select o.id from occurrences o join issues i on i.id = o.issue_id where o.page_id = ? and i.state <> 'false-positive' and o.issue_id in (select value from json_each(?)) and ${STOOD}`);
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

export interface ThirdParty {
  /** pages with at least one such failure; a page can have failures of its own as well */
  pages: number;
  elements: number;
  /** whose content it is: a known name, or the host */
  from: string[];
  /** content published on another service (design §10.9): not in the score, and in none of these figures */
  elsewhere: ElsewhereOnCard;
}
/** The open, scored failures in content embedded from other addresses, and the occurrences they are. */
export function thirdPartyFailures(db: Db, siteId: number): Omit<ThirdParty, "elsewhere"> & { ids: number[] } {
  const others = othersHost(db, siteId);
  const rows = (
    db
      .prepare(`select o.id, o.page_id, n.body as notes from occurrences o join issues i on i.id = o.issue_id join engine_notes n on n.id = o.note_id
        where i.site_id = ? and i.scored = 1 and i.state = 'open' and o.state = 'open' and n.body like '%"frame"%'`)
      .all(siteId) as { id: number; page_id: number; notes: string | null }[]
  ).flatMap((r) => {
    const host = frameOf(r.notes);
    return host && others(host) ? [{ id: r.id, page: r.page_id, from: supplierName(host) ?? host }] : [];
  });
  return { pages: new Set(rows.map((r) => r.page)).size, elements: rows.length, from: [...new Set(rows.map((r) => r.from))].sort((a, b) => a.localeCompare(b, "en")), ids: rows.map((r) => r.id) };
}

/** For each issue of a site whose every open element is in embedded content: the hosts it is from. */
export function embeddedIssues(db: Db, siteId: number): Map<number, string[]> {
  const rows = db
    .prepare(`select o.issue_id as id, n.body as notes from occurrences o join issues i on i.id = o.issue_id left join engine_notes n on n.id = o.note_id
      where i.site_id = ? and o.state = 'open' and exists (select 1 from occurrences x join engine_notes m on m.id = x.note_id where x.issue_id = i.id and x.state = 'open' and m.body like '%"frame"%')`)
    .all(siteId) as { id: number; notes: string | null }[];
  const others = othersHost(db, siteId);
  const out = new Map<number, string[]>();
  const own = new Set<number>();
  for (const r of rows) {
    const host = frameOf(r.notes);
    if (!host || !others(host)) own.add(r.id);
    else if (!out.get(r.id)?.includes(host)) out.set(r.id, [...(out.get(r.id) ?? []), host]);
  }
  for (const id of own) out.delete(id);
  return out;
}
