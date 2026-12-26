import { loadRuleMap } from "@a11yblick/scan-core/light";
import { checkHelp, faultHelp } from "./help.ts";
import type { ReportPicture } from "./images.ts";
import type { Db } from "./open.ts";
import { shotOf } from "./shots.ts";
import { storedNotes, storedTexts, stored } from "./stored.ts";
import { latestPages, understandingUrl } from "./views.ts";

// Content on a site's pages that comes from somebody else (design §10.6): a
// chart, a map, a video or a form in a frame from another address. Its
// failures count, because it is on the page, but only its provider can
// change it. Known by the frame's host, the one thing a scan keeps of it.

/** Names people know, for the hosts they come from. A host that is not here is shown as it is. */
const NAMES: [suffix: string, name: string][] = [
  ["youtube.com", "YouTube"],
  ["youtube-nocookie.com", "YouTube"],
  ["vimeo.com", "Vimeo"],
  ["arcgis.com", "ArcGIS"],
  ["public.tableau.com", "Tableau Public"],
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
const nameOf = (host: string): string | null => NAMES.find(([suffix]) => host === suffix || host.endsWith(`.${suffix}`))?.[1] ?? null;

export interface OthersFailure {
  check: string;
  title: string;
  wrong: string;
  fix: string;
  criteria: { id: string; title: string; level: string; understanding: string }[];
  /** how many elements in the content fail it */
  elements: number;
  /** what the test program said, each different message once */
  said: string[];
}

export interface OthersPage {
  id: number;
  url: string;
  failures: OthersFailure[];
  /** the page also has failures of the site's own */
  ownToo: boolean;
  picture: ReportPicture | null;
}

export interface OthersReport {
  /** pages that cannot reach 100 while this content fails on them */
  pages: number;
  sources: { host: string; name: string | null; elements: number; pages: OthersPage[] }[];
  /** content seen on pages, with no failure recorded in it on any of them */
  noFailure: { host: string; name: string | null; pages: { id: number; url: string }[] }[];
}

const MESSAGES = 5;

export function othersReport(db: Db, siteId: number, root: string): OthersReport {
  const map = loadRuleMap();
  const named = new Map(map.criteria.map((c) => [c.id, c]));
  const included = latestPages(db, siteId).filter((p) => p.included);
  const urls = new Map(included.map((p) => [p.pageId, p.url]));
  const rows = (
    db
      .prepare(
        `select o.page_id, o.last_seen_scan, o.criteria, i.check_id, n.body as notes
           from occurrences o join issues i on i.id = o.issue_id left join engine_notes n on n.id = o.note_id
          where i.site_id = ? and i.scored = 1 and i.state <> 'false-positive' and o.state = 'open'
          order by o.page_id, o.id`,
      )
      .all(siteId) as { page_id: number; last_seen_scan: number; criteria: string; check_id: string; notes: string | null }[]
  ).filter((r) => urls.has(r.page_id));

  const own = new Set<number>();
  const hosts = new Map<string, Map<number, { seenIn: number; checks: Map<string, OthersFailure> }>>();
  for (const r of rows) {
    const notes = storedNotes(r.notes);
    const host = notes.find((n) => n.frame)?.frame;
    if (!host) {
      own.add(r.page_id);
      continue;
    }
    const pages = hosts.get(host) ?? new Map<number, { seenIn: number; checks: Map<string, OthersFailure> }>();
    hosts.set(host, pages);
    const page = pages.get(r.page_id) ?? { seenIn: r.last_seen_scan, checks: new Map<string, OthersFailure>() };
    pages.set(r.page_id, page);
    let failure = page.checks.get(r.check_id);
    if (!failure) {
      const title = map.checks[r.check_id]?.title ?? r.check_id;
      const help = faultHelp(r.check_id, title);
      const { wrong, fix } = checkHelp(r.check_id, title);
      failure = { check: r.check_id, title: help.title, wrong, fix, criteria: [], elements: 0, said: [] };
      page.checks.set(r.check_id, failure);
    }
    failure.elements++;
    for (const id of storedTexts(stored(r.criteria))) {
      const c = named.get(id);
      if (c && (c.level === "A" || c.level === "AA") && !failure.criteria.some((known) => known.id === id)) failure.criteria.push({ id, title: c.title, level: c.level, understanding: understandingUrl(c.title) });
    }
    for (const { message } of notes) if (message && failure.said.length < MESSAGES && !failure.said.includes(message)) failure.said.push(message);
  }

  const shots = new Map(included.map((p) => [p.pageId, shotOf(db, root, p.pageId)]));
  const byUrl = (a: { url: string }, b: { url: string }) => (a.url < b.url ? -1 : 1);
  const sources = [...hosts].map(([host, pages]) => {
    const list = [...pages].map(([id, page]): OthersPage => {
      const shot = shots.get(id) ?? null;
      const at = shot && shot.scanId === page.seenIn ? shot.frames.find((f) => f.host === host) : undefined;
      return {
        id,
        url: urls.get(id)!,
        failures: [...page.checks.values()].sort((a, b) => b.elements - a.elements),
        ownToo: own.has(id),
        picture: shot && at ? { pageId: id, at: shot.at, width: shot.width, height: shot.height, x: at.x, y: at.y, w: at.w, h: at.h } : null,
      };
    });
    return { host, name: nameOf(host), elements: list.reduce((n, p) => n + p.failures.reduce((m, f) => m + f.elements, 0), 0), pages: list.sort(byUrl) };
  });

  const quiet = new Map<string, { id: number; url: string }[]>();
  for (const [id, shot] of shots) {
    const url = urls.get(id)!;
    for (const host of new Set(shot?.frames.map((f) => f.host))) if (!hosts.has(host) && host !== new URL(url).host) quiet.set(host, [...(quiet.get(host) ?? []), { id, url }]);
  }
  return {
    pages: new Set([...hosts.values()].flatMap((pages) => [...pages.keys()])).size,
    sources: sources.sort((a, b) => b.elements - a.elements || (a.host < b.host ? -1 : 1)),
    noFailure: [...quiet].map(([host, pages]) => ({ host, name: nameOf(host), pages: pages.sort(byUrl) })).sort((a, b) => (a.host < b.host ? -1 : 1)),
  };
}
