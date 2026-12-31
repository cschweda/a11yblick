import config from "../../../a11yblick.config.ts";
import { loadRuleMap, maskText, shorten } from "@a11yblick/scan-core/light";
import type { PageResult } from "@a11yblick/scan-core";
import { checkHelp, faultHelp } from "./help.ts";
import { othersHost } from "./embeds.ts";
import type { Db } from "./open.ts";
import type { OthersFailure } from "./others.ts";
import { judged } from "./store.ts";
import { stored } from "./stored.ts";
import { latestPages, understandingUrl } from "./views.ts";

// Third-party content that a site's pages show in a frame or link to, such as
// a story map, a dashboard, a video or a form on another service (design
// §10.9). Content shown on a page is tested, at its own address, because a
// story shown in a frame can take its parts away again once they are scrolled
// past. Content that is only linked is not tested, nor is an address that opens
// the supplier's own website with the content inside it, as a video's does:
// other organizations' websites are not scanned. What fails, or has no result,
// a person fixes or passes by hand, with a note. Until then the site's score is
// 99.9 at most (§7.2). Listed apart; its results are never in the score.

export interface ContentAddress { url: string; host: string; name: string; kind: string; /** its address opens the supplier's own page with the content inside it: no automated result */ inside: boolean }

const under = (host: string, suffix: string) => host === suffix || host.endsWith(`.${suffix}`);

/**
 * The content an address leads to, when it is on a service that is known
 * (`elsewhere.services`); null for every other website. Two spellings of one
 * item give one address, and only what says which item it is stays in it: an
 * address can carry a token or an e-mail address.
 */
export function contentAt(address: string): ContentAddress | null {
  const given = address.length > config.crawl.addressMaxLength ? null : URL.parse(address);
  if (!given || !/^https?:$/.test(given.protocol) || given.port) return null;
  const host = given.hostname.toLowerCase();
  for (const s of config.elsewhere.services) {
    if (!under(host, s.host)) continue;
    const found = new RegExp(s.path).exec(given.pathname);
    if (!found) continue;
    const url = new URL(s.as ? s.as.replace("$1", found[1]!) : `https://${host}${noSlashes(given.pathname) || "/"}`);
    let whole = true;
    for (const name of s.needs ?? []) {
      const value = given.searchParams.get(name);
      if (value) url.searchParams.set(name, value);
      else whole = false;
    }
    if (!whole) continue;
    if (s.hash && /^#\/?[\w-]+$/.test(given.hash)) url.hash = given.hash;
    return { url: url.toString(), host: url.hostname, name: s.name, kind: s.kind, inside: s.inside ?? false };
  }
  return null;
}

/** Without the slashes at its end. By hand: a regular expression takes a time that grows with the square of their number. */
const noSlashes = (path: string): string => {
  let end = path.length;
  while (end > 0 && path[end - 1] === "/") end--;
  return path.slice(0, end);
};

/** The third-party content these addresses lead to, each with how. */
function contentIn(db: Db, siteId: number, links: string[], hidden: string[], embeds: string[]): Map<string, "link" | "embed" | "both"> {
  const others = othersHost(db, siteId);
  const found = new Map<string, "link" | "embed" | "both">();
  const note = (address: string, how: "link" | "embed") => {
    const content = contentAt(address);
    if (content && others(content.host)) found.set(content.url, (found.get(content.url) ?? how) === how ? how : "both");
  };
  const unseen = new Set(hidden);
  for (const link of links) if (!unseen.has(link)) note(link, "link");
  for (const src of embeds) note(src, "embed");
  return found;
}

/** Whether a page now leads to other third-party content, or in another way, than its last result says (design §6.2). */
export function elsewhereChanged(db: Db, siteId: number, pageId: number, links: string[], hidden: string[] = [], embeds: string[] = []): boolean {
  const found = contentIn(db, siteId, links, hidden, embeds);
  const kept = db.prepare("select r.third_party from page_results r join scans s on s.id = r.scan_id where r.page_id = ? and s.state = 'completed' order by r.scan_id desc limit 1").get(pageId) as { third_party: string | null } | undefined;
  const then = ((kept?.third_party ? stored(kept.third_party) : []) as [number, number][] | null) ?? [];
  // Past the limits, what is left out cannot be compared: such a page is read again each time.
  if (then.length !== found.size) return true;
  const url = db.prepare("select url from elsewhere where id = ?");
  return then.some(([id, shown]) => {
    const how = found.get((url.get(id) as { url: string } | undefined)?.url ?? "");
    return how === undefined || (how !== "link") !== (shown === 1);
  });
}

/** What a page, as it was just read, links to and shows in frames: it replaces what was noted for it before. How many of them did not fit is returned. */
export function recordElsewhere(db: Db, siteId: number, pageId: number, links: string[], hidden: string[] = [], embeds: string[] = []): number {
  const found = contentIn(db, siteId, links, hidden, embeds);
  forgetElsewhere(db, pageId);
  if (found.size === 0) return 0;
  const known = db.prepare("select id from elsewhere where site_id = ? and url = ?");
  const add = db.prepare("insert into elsewhere (site_id, url, found_at) values (?, ?, ?) returning id");
  const link = db.prepare("insert into elsewhere_links (content_id, page_id, how) values (?, ?, ?)");
  let places = config.elsewhere.linksPerSite - (db.prepare("select count(*) as n from elsewhere_links l join elsewhere e on e.id = l.content_id where e.site_id = ?").get(siteId) as { n: number }).n;
  let missed = 0;
  let left = config.elsewhere.perSite - (db.prepare("select count(*) as n from elsewhere where site_id = ?").get(siteId) as { n: number }).n;
  for (const [url, how] of found) {
    if (places <= 0) {
      missed++;
      continue;
    }
    let row = known.get(siteId, url) as { id: number } | undefined;
    if (!row && left <= 0) {
      // What no page leads to any more, and nobody has passed, makes room.
      left += Number(db.prepare("delete from elsewhere where site_id = ? and verified_at is null and not exists (select 1 from elsewhere_links l where l.content_id = elsewhere.id)").run(siteId).changes);
    }
    if (!row && left > 0) {
      row = add.get(siteId, url, new Date().toISOString()) as { id: number };
      left--;
    }
    if (row) {
      link.run(row.id, pageId, how);
      places--;
    } else missed++;
  }
  return missed;
}

/** In a page's result, in the place of the number of an item: the page led to more than there was room for. */
const NOT_LISTED = 0;

/** What the page led to in this scan, kept with its result: the score reads it from there. */
export function keepLeadsTo(db: Db, scanId: number, pageId: number, missed = 0): void {
  const items = (db.prepare("select content_id, how from elsewhere_links where page_id = ? order by content_id").all(pageId) as { content_id: number; how: string }[]).map((l) => [l.content_id, l.how === "link" ? 0 : 1]);
  if (missed > 0) items.push([NOT_LISTED, 0]);
  if (items.length) db.prepare("update page_results set third_party = ? where scan_id = ? and page_id = ?").run(JSON.stringify(items), scanId, pageId);
}

/** The scan was cancelled or failed: each page it read leads again to what its last result that counts says (§7.3). */
export function putBackLeadsTo(db: Db, scanId: number): void {
  const read = db.prepare("select page_id from page_attempts where scan_id = ?").all(scanId) as { page_id: number }[];
  const last = db.prepare("select r.third_party from page_results r join scans s on s.id = r.scan_id where r.page_id = ? and s.state = 'completed' order by r.scan_id desc limit 1");
  const now = db.prepare("select content_id, how from elsewhere_links where page_id = ?");
  const add = db.prepare("insert into elsewhere_links (content_id, page_id, how) select id, ?, ? from elsewhere where id = ?");
  for (const { page_id } of read) {
    const kept = (last.get(page_id) as { third_party: string | null } | undefined)?.third_party;
    const how = new Map((now.all(page_id) as { content_id: number; how: string }[]).map((l) => [l.content_id, l.how]));
    forgetElsewhere(db, page_id);
    // A result keeps whether an item was shown. That it was linked as well is taken from the scan that is taken back.
    for (const [id, shown] of ((kept ? stored(kept) : null) as [number, number][] | null) ?? []) add.run(page_id, shown ? (how.get(id) === "both" ? "both" : "embed") : "link", id);
  }
}

/** Whether the site leads to more third-party content than is kept: the list is then not all of it. */
export function elsewhereCut(db: Db, siteId: number): boolean {
  return (db.prepare(`select exists (select 1 from pages p join page_results r on r.id = (select r2.id from page_results r2 join scans s on s.id = r2.scan_id where r2.page_id = p.id and s.state = 'completed' order by r2.scan_id desc limit 1), json_each(case when json_valid(r.third_party) then r.third_party else '[]' end) j where p.site_id = ? and json_extract(j.value, '$[0]') = ${NOT_LISTED}) as n`).get(siteId) as { n: number }).n === 1;
}

/** Of these items, those a person has to fix or pass, by site. */
export function needPerson(db: Db, ids: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  const one = db.prepare("select e.site_id, e.url, e.verified_at, e.tested_at, e.failures, e.waiting, exists (select 1 from elsewhere_links l where l.content_id = e.id and l.how <> 'link') as shown from elsewhere e where e.id = ?");
  for (const id of ids) {
    const row = one.get(id) as (Settled & { site_id: number; shown: number }) | undefined;
    if (row && isOpen(row, row.shown === 1)) out.set(row.site_id, (out.get(row.site_id) ?? 0) + 1);
  }
  return out;
}

type Settled = Pick<Row, "url" | "verified_at" | "tested_at" | "failures" | "waiting">;
const canTest = (url: string, shown: boolean): boolean => shown && !contentAt(url)?.inside;
/** Whether a person has to fix the item or pass it: nobody has passed it, and the test was not made, or found something. */
const isOpen = (r: Settled, shown: boolean): boolean => r.verified_at === null && !(canTest(r.url, shown) && r.tested_at !== null && !r.waiting && !(stored(r.failures) as Kept[] | null)?.length);

/** Whether any of what these pages led to, as kept with their results, still needs a person (design §7.2). */
export function thirdPartyOpen(db: Db, siteId: number, kept: Iterable<string | null>): boolean {
  const shown = new Map<number, boolean>();
  for (const one of kept) for (const [id, on] of ((one && stored(one)) as [number, number][] | null) ?? []) shown.set(id, (shown.get(id) ?? false) || on === 1);
  if (shown.size === 0) return false;
  // What was not listed, nobody has fixed or passed.
  if (shown.has(NOT_LISTED)) return true;
  const rows = db.prepare("select id, url, verified_at, tested_at, failures, waiting from elsewhere where site_id = ?").all(siteId) as unknown as (Settled & { id: number })[];
  return rows.some((r) => shown.has(r.id) && isOpen(r, shown.get(r.id)!));
}

/** A page that is gone leads to nothing. */
export function forgetElsewhere(db: Db, pageId: number): void {
  db.prepare("delete from elsewhere_links where page_id = ?").run(pageId);
}

const DAY = 86_400_000;

/**
 * The next content to open, and the note that this has begun: one that brings
 * the scanner down is not first in line again. What was never opened goes
 * first, and videos last. `test`: whether it is to be tested; if not, it is
 * opened for its title and its picture only.
 */
export function claimElsewhere(db: Db, now: Date = new Date()): { id: number; url: string; test: boolean } | null {
  const due = db
    .prepare(
      `select e.id, e.url, exists (select 1 from elsewhere_links l where l.content_id = e.id and l.how <> 'link') as shown from elsewhere e join sites s on s.id = e.site_id
        where s.deleting_at is null and e.verified_at is null and exists (select 1 from elsewhere_links l where l.content_id = e.id)
          and (e.asked_at is null or e.asked_at < ?)
        order by e.asked_at is not null, e.url like 'https://www.youtube.com/%' or e.url like 'https://vimeo.com/%', e.asked_at, e.id limit 1`,
    )
    .get(new Date(now.getTime() - config.elsewhere.testAgainDays * DAY).toISOString()) as { id: number; url: string; shown: number } | undefined;
  if (!due) return null;
  db.prepare("update elsewhere set asked_at = ? where id = ?").run(now.toISOString(), due.id);
  return { id: due.id, url: due.url, test: due.shown === 1 && !contentAt(due.url)?.inside };
}

interface Kept { check: string; elements: number; criteria: string[]; said: string[] }
const MESSAGES = 5;

/** What the test found. One that could not be made changes nothing that was found before, but says why. */
export function keepElsewhere(db: Db, item: { id: number; url: string; test?: boolean }, outcome: { page: PageResult } | { error: string }, now: Date = new Date()): void {
  const page = "page" in outcome ? outcome.page : null;
  if (page?.status !== "scanned") {
    const why = "error" in outcome ? outcome.error : (page!.statusReason ?? `the page was ${page!.status}`);
    db.prepare("update elsewhere set problem = ? where id = ? and url = ?").run(shorten(maskText(why), 500), item.id, item.url);
    return;
  }
  const title = shorten(maskText(page.title?.trim() ?? ""), 300) || null;
  if (item.test === false) {
    // Nothing was tested: no result, and no date of a test, may stand here should the content be shown on a page later.
    db.prepare("update elsewhere set title = ?, tested_at = null, failures = null, waiting = null, problem = null where id = ? and url = ?").run(title, item.id, item.url);
    return;
  }
  const checks = new Map<string, Kept>();
  for (const f of page.findings) {
    if (f.outcome !== "failed" || !f.scored) continue;
    const kept = checks.get(f.check) ?? { check: f.check, elements: 0, criteria: [], said: [] };
    checks.set(f.check, kept);
    kept.elements++;
    for (const id of f.criteria) if (!kept.criteria.includes(id)) kept.criteria.push(id);
    for (const { message } of f.rules) {
      const said = message && shorten(maskText(message), 500);
      if (said && kept.said.length < MESSAGES && !kept.said.includes(said)) kept.said.push(said);
    }
  }
  const failures = [...checks.values()].sort((a, b) => b.elements - a.elements);
  const waiting = [...page.findings, ...(page.crossCheck?.alone ?? [])].filter((f) => f.outcome === "needsReview" && f.scored).length;
  // Nothing found by a test of which a part did not finish is no clean result: it needs a person, as one that could not be made.
  const unfinished = page.crossCheck === null || (page.imageText?.unread ?? 0) > 0 || (page.popUp?.behind ?? 0) > 0 || !!page.framesUnread;
  if (unfinished && failures.length === 0 && waiting === 0) {
    db.prepare("update elsewhere set tested_at = null, failures = null, waiting = null, problem = ? where id = ? and url = ?").run("A part of the test did not finish, so its result is not known.", item.id, item.url);
    return;
  }
  const siteId = (db.prepare("select site_id as id from elsewhere where id = ?").get(item.id) as { id: number } | undefined)?.id;
  if (siteId === undefined) return;
  judged(db, siteId, "third-party content shown on the site was tested", () => db.prepare("update elsewhere set tested_at = ?, title = ?, failures = ?, waiting = ?, problem = null where id = ? and url = ?").run(now.toISOString(), title, JSON.stringify(failures), waiting, item.id, item.url));
}

const theOne = (db: Db, siteId: number, id: number) => {
  if (!db.prepare("select 1 from elsewhere where id = ? and site_id = ?").get(id, siteId)) throw new Error("There is no such content on this site.");
};

/** The longest note a pass may carry: an e-mail message, pasted whole. And the shortest that can say why. */
export const VERIFIED_MAX = 5_000;
const VERIFIED_MIN = 10;

/**
 * A person passes the item, and says why: what its author answered, pasted, or
 * the person's own reason. No pass without it. The item is then settled: not
 * tested, counted or flagged again, and kept on the site's record. It is
 * somebody's word and no result of a test. An item nobody has passed keeps the
 * site's score from 100 (§7.2). Null takes the pass back.
 */
export function verifyElsewhere(db: Db, siteId: number, id: number, note: string | null, by: string, now: Date = new Date()): void {
  theOne(db, siteId, id);
  const said = note?.trim() ?? null;
  if (said !== null && said.length < VERIFIED_MIN) throw new Error("Write a note: why this passes, or paste the e-mail that says so.");
  if (said !== null && said.length > VERIFIED_MAX) throw new Error(`This note is too long: ${said.length} characters, where ${VERIFIED_MAX} fit.`);
  judged(db, siteId, said === null ? "a pass of third-party content was taken back" : "third-party content was passed by hand", () => db.prepare("update elsewhere set verified_at = ?, verified_by = ?, verified_said = ? where id = ?").run(said === null ? null : now.toISOString(), said === null ? null : by, said, id));
}

/** Test it again before its week is over, as after its author changed it. */
export function testElsewhereAgain(db: Db, siteId: number, id: number): void {
  theOne(db, siteId, id);
  db.prepare("update elsewhere set asked_at = null where id = ?").run(id);
}

export interface ElsewhereItem {
  id: number;
  url: string;
  host: string;
  name: string;
  kind: string;
  /** its address opens the supplier's own page with the content inside it: never tested */
  inside: boolean;
  /** shown on a page, and not `inside`: the automated test is made. All else has no result */
  testable: boolean;
  /** nobody has passed it, and it fails, has no result, or has questions only a person can answer */
  needsPerson: boolean;
  /** the content's own title; null until it has been tested */
  title: string | null;
  /** passed by a person: when, by whom, and why; null until then */
  verified: { at: string; by: string; said: string } | null;
  testedAt: string | null;
  /** why the last try could not test it; what is listed is then from the test before, if there was one */
  problem: string | null;
  /** what fails WCAG 2.1 A or AA at its own address */
  failures: OthersFailure[];
  elements: number;
  /** questions only a person can answer */
  waiting: number;
  pages: { id: number; url: string; title: string | null; how: "link" | "embed" | "both" }[];
}

interface Row { id: number; url: string; verified_at: string | null; verified_by: string | null; verified_said: string | null; tested_at: string | null; title: string | null; failures: string | null; waiting: number | null; problem: string | null;}

/** The content the site's pages lead to now: what fails first. */
export function elsewhereList(db: Db, siteId: number): ElsewhereItem[] {
  const rows = db.prepare("select * from elsewhere e where site_id = ? and exists (select 1 from elsewhere_links l where l.content_id = e.id) order by url").all(siteId) as unknown as Row[];
  if (rows.length === 0) return [];
  const included = new Set(latestPages(db, siteId).filter((p) => p.included).map((p) => p.pageId));
  const links = db.prepare("select l.content_id, l.how, p.id, p.url, p.title from elsewhere_links l join pages p on p.id = l.page_id where p.site_id = ? order by p.url").all(siteId) as { content_id: number; how: "link" | "embed" | "both"; id: number; url: string; title: string | null }[];
  const pages = new Map<number, ElsewhereItem["pages"]>();
  for (const { content_id, ...page } of links) {
    if (!included.has(page.id)) continue;
    const on = pages.get(content_id);
    if (on) on.push(page);
    else pages.set(content_id, [page]);
  }
  const map = loadRuleMap();
  const named = new Map(map.criteria.map((c) => [c.id, c]));
  return rows
    .flatMap((r): ElsewhereItem[] => {
      const at = contentAt(r.url);
      const on = pages.get(r.id);
      if (!at || !on) return [];
      // What was found before December 30, 2026, of what is only linked or on a page of the supplier's, is no result.
      const shown = on.some((p) => p.how !== "link");
      const testable = canTest(r.url, shown);
      const failures = ((!testable ? [] : (stored(r.failures) as Kept[] | null)) ?? []).map((k): OthersFailure => {
        const title = map.checks[k.check]?.title ?? k.check;
        const { wrong, fix } = checkHelp(k.check, title);
        return { check: k.check, title: faultHelp(k.check, title).title, wrong, fix, elements: k.elements, said: k.said, criteria: k.criteria.flatMap((id) => { const c = named.get(id); return c && (c.level === "A" || c.level === "AA") ? [{ id, title: c.title, level: c.level, understanding: understandingUrl(c.title) }] : []; }) };
      });
      const elements = failures.reduce((n, f) => n + f.elements, 0);
      const [testedAt, problem, waiting] = testable ? [r.tested_at, r.problem, r.waiting ?? 0] : [null, null, 0];
      const verified = r.verified_at === null ? null : { at: r.verified_at, by: r.verified_by ?? "", said: r.verified_said ?? "" };
      return [{ id: r.id, url: r.url, host: at.host, name: at.name, kind: at.kind, inside: at.inside, testable, needsPerson: isOpen(r, shown), title: r.title, verified, testedAt, problem, failures, elements, waiting, pages: on }];
    })
    .sort((a, b) => b.elements - a.elements || (a.url < b.url ? -1 : 1));
}

/**
 * What a test at its own address said of one item. That it is there, and
 * where, is what its author needs to know: one that could not be scanned is
 * listed like the others, and is for a person to check.
 */
export type ElsewhereResult = "fails" | "no failure" | "not scanned";
export const elsewhereResult = (c: { elements: number; testedAt: string | null }): ElsewhereResult => (c.elements > 0 ? "fails" : c.testedAt ? "no failure" : "not scanned");

/** One item as a site's card names it. */
export interface ElsewhereNamed { id: number; url: string; name: string; kind: string; service: string; inside: boolean; tried: boolean; result: ElsewhereResult; elements: number; questions: number; how: "link" | "embed" | "both" }
/** `waiting`: how many a person has to fix or pass; `failing`, `notScanned` and `first` are of those alone. `passed`: by hand. `clear`: shown on a page, tested, and nothing found. */
export interface ElsewhereOnCard { waiting: number; passed: number; clear: number; failing: number; notScanned: number; first: ElsewhereNamed[] }

/** Its own title, unless that is only the service's name, as a video's can be: then its kind and what tells it apart in its address. */
export function elsewhereName(c: Pick<ElsewhereItem, "title" | "name" | "kind" | "url">): string {
  if (c.title && c.title.toLowerCase() !== c.name.toLowerCase()) return c.title;
  const at = new URL(c.url);
  return `${c.kind} on ${c.name} (${at.searchParams.values().next().value ?? at.pathname.split("/").pop()})`;
}

/** For a site's record: every item, by name. */
export const elsewhereOnRecord = (db: Db, siteId: number): (ElsewhereItem & { called: string })[] => elsewhereList(db, siteId).map((c) => ({ ...c, called: elsewhereName(c) }));

/** For a site's card: what a person has to see to, the first of it by name. */
export function elsewhereShown(db: Db, siteId: number): ElsewhereOnCard {
  const ORDER: ElsewhereResult[] = ["fails", "not scanned", "no failure"];
  const all = elsewhereList(db, siteId);
  const own = all.filter((c) => c.needsPerson).map((c) => ({ c, result: elsewhereResult(c) }));
  own.sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
  const passed = all.filter((c) => c.verified).length;
  const how = (c: ElsewhereItem) => { const [first, ...more] = new Set(c.pages.map((p) => p.how)); return more.length ? "both" : first!; };
  return {
    waiting: own.length,
    passed,
    clear: all.length - own.length - passed,
    failing: own.filter((o) => o.result === "fails").length,
    notScanned: own.filter((o) => o.result === "not scanned").length,
    first: own.slice(0, config.elsewhere.onCard).map(({ c, result }) => ({ id: c.id, url: c.url, name: elsewhereName(c), kind: c.kind, service: c.name, inside: c.inside, tried: c.problem !== null, result, elements: c.elements, questions: c.waiting, how: how(c) })),
  };
}

/** For the public summary: how much of it there is, how much a person passed, and how much of the rest was tested and fails. Counts, never which. */
export function elsewhereCounts(db: Db, siteId: number): { items: number; confirmed: number; tested: number; failing: number } {
  const all = elsewhereList(db, siteId);
  const tested = all.filter((c) => c.testedAt !== null && !c.verified);
  return { items: all.length, confirmed: all.filter((c) => c.verified).length, tested: tested.length, failing: tested.filter((c) => c.elements > 0).length };
}
