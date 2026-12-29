import config from "../../../a11yblick.config.ts";
import { loadRuleMap, maskText, shorten } from "@a11yblick/scan-core/light";
import type { PageResult } from "@a11yblick/scan-core";
import { checkHelp, faultHelp } from "./help.ts";
import { othersHost } from "./embeds.ts";
import type { Db } from "./open.ts";
import type { OthersFailure } from "./others.ts";
import { stored } from "./stored.ts";
import { latestPages, understandingUrl } from "./views.ts";

// Content that was published on another service, such as a story map, a
// dashboard, a video or a form, and that a site's pages link to or show
// (design §10.9). It is tested at its own address: what a link leads to is on
// no page of the site, and a story shown in a frame can take its parts away
// again once they are scrolled past. A person says whether it is the
// organization's. Listed apart; never in the score.

export interface ContentAddress { url: string; host: string; name: string; kind: string }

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
    const url = new URL(s.as ? s.as.replace("$1", found[1]!) : `https://${host}${given.pathname.replace(/\/+$/, "") || "/"}`);
    let whole = true;
    for (const name of s.needs ?? []) {
      const value = given.searchParams.get(name);
      if (value) url.searchParams.set(name, value);
      else whole = false;
    }
    if (!whole) continue;
    if (s.hash && /^#\/?[\w-]+$/.test(given.hash)) url.hash = given.hash;
    return { url: url.toString(), host: url.hostname, name: s.name, kind: s.kind };
  }
  return null;
}

/** What a page, as it was just read, links to and shows in frames: it replaces what was noted for it before. */
export function recordElsewhere(db: Db, siteId: number, pageId: number, links: string[], hidden: string[] = [], embeds: string[] = []): void {
  const others = othersHost(db, siteId);
  const found = new Map<string, "link" | "embed" | "both">();
  const note = (address: string, how: "link" | "embed") => {
    const content = contentAt(address);
    if (content && others(content.host)) found.set(content.url, (found.get(content.url) ?? how) === how ? how : "both");
  };
  const unseen = new Set(hidden);
  for (const link of links) if (!unseen.has(link)) note(link, "link");
  for (const src of embeds) note(src, "embed");
  forgetElsewhere(db, pageId);
  if (found.size === 0) return;
  const known = db.prepare("select id from elsewhere where site_id = ? and url = ?");
  const add = db.prepare("insert into elsewhere (site_id, url) values (?, ?) returning id");
  const link = db.prepare("insert into elsewhere_links (content_id, page_id, how) values (?, ?, ?)");
  let left = config.elsewhere.perSite - (db.prepare("select count(*) as n from elsewhere where site_id = ?").get(siteId) as { n: number }).n;
  for (const [url, how] of found) {
    let row = known.get(siteId, url) as { id: number } | undefined;
    if (!row && left <= 0) {
      // What no page leads to any more, and nobody has said anything of, makes room.
      left += Number(db.prepare("delete from elsewhere where site_id = ? and ours is null and not exists (select 1 from elsewhere_links l where l.content_id = elsewhere.id)").run(siteId).changes);
    }
    if (!row && left > 0) {
      row = add.get(siteId, url) as { id: number };
      left--;
    }
    if (row) link.run(row.id, pageId, how);
  }
}

/** A page that is gone leads to nothing. */
export function forgetElsewhere(db: Db, pageId: number): void {
  db.prepare("delete from elsewhere_links where page_id = ?").run(pageId);
}

const DAY = 86_400_000;

/**
 * The next content to test, and the note that its test has begun: one that
 * brings the scanner down is not first in line again. What a person called
 * the organization's goes first, then what was never tested, and videos last:
 * the tests say least about those. Never what is said not to be its own.
 */
export function claimElsewhere(db: Db, now: Date = new Date()): { id: number; url: string } | null {
  const due = db
    .prepare(
      `select e.id, e.url from elsewhere e join sites s on s.id = e.site_id
        where s.deleting_at is null and e.ours is not 0 and e.verified_at is null and exists (select 1 from elsewhere_links l where l.content_id = e.id)
          and (e.asked_at is null or e.asked_at < ?)
        order by e.ours is not 1, e.asked_at is not null, e.url like 'https://www.youtube.com/%' or e.url like 'https://vimeo.com/%', e.asked_at, e.id limit 1`,
    )
    .get(new Date(now.getTime() - config.elsewhere.testAgainDays * DAY).toISOString()) as { id: number; url: string } | undefined;
  if (!due) return null;
  db.prepare("update elsewhere set asked_at = ? where id = ?").run(now.toISOString(), due.id);
  return { ...due };
}

interface Kept { check: string; elements: number; criteria: string[]; said: string[] }
const MESSAGES = 5;

/** What the test found. One that could not be made changes nothing that was found before, but says why. */
export function keepElsewhere(db: Db, item: { id: number; url: string }, outcome: { page: PageResult } | { error: string }, now: Date = new Date()): void {
  const page = "page" in outcome ? outcome.page : null;
  if (page?.status !== "scanned") {
    const why = "error" in outcome ? outcome.error : (page!.statusReason ?? `the page was ${page!.status}`);
    db.prepare("update elsewhere set problem = ? where id = ? and url = ?").run(shorten(maskText(why), 500), item.id, item.url);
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
  const waiting = page.findings.filter((f) => f.outcome === "needsReview" && f.scored).length;
  db.prepare("update elsewhere set tested_at = ?, title = ?, failures = ?, waiting = ?, problem = null where id = ? and url = ?").run(now.toISOString(), shorten(maskText(page.title?.trim() ?? ""), 300) || null, JSON.stringify(failures), waiting, item.id, item.url);
}

const theOne = (db: Db, siteId: number, id: number) => {
  if (!db.prepare("select 1 from elsewhere where id = ? and site_id = ?").get(id, siteId)) throw new Error("There is no such content on this site.");
};

/** A person's word on whether the content is the organization's; null takes it back. */
export function decideElsewhere(db: Db, siteId: number, id: number, ours: boolean | null, by: string, now: Date = new Date()): void {
  theOne(db, siteId, id);
  db.prepare("update elsewhere set ours = ?, decided_by = ?, decided_at = ? where id = ?").run(ours === null ? null : Number(ours), ours === null ? null : by, ours === null ? null : now.toISOString(), id);
}

/** The longest note a pass may carry: an e-mail message, pasted whole. */
export const VERIFIED_MAX = 5_000;
const ADDRESS = /^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>".]{2,}$/;

/**
 * A person passes the item because its author confirmed that it meets WCAG
 * 2.1 A and AA. Both the author's address and what the author said are
 * required. It is then settled: not tested, counted or flagged again, and kept
 * on the site's record. It is somebody's word, no result of a test, and in no
 * score. Null takes it back.
 */
export function verifyElsewhere(db: Db, siteId: number, id: number, word: { author: string; said: string } | null, by: string, now: Date = new Date()): void {
  theOne(db, siteId, id);
  const [author, said] = [word?.author.trim() ?? null, word?.said.trim() ?? null];
  if (author !== null && (author.length > 200 || !ADDRESS.test(author))) throw new Error("Give the author’s e-mail address.");
  if (said === "") throw new Error("Write the note: what the author confirmed.");
  if (said !== null && said.length > VERIFIED_MAX) throw new Error(`This note is too long: ${said.length} characters, where ${VERIFIED_MAX} fit.`);
  db.prepare("update elsewhere set verified_at = ?, verified_by = ?, verified_author = ?, verified_said = ? where id = ?").run(word ? now.toISOString() : null, word ? by : null, author, said, id);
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
  /** the content's own title; null until it has been tested */
  title: string | null;
  /** a person's word: this organization's, or not; null while nobody has said */
  ours: boolean | null;
  decidedBy: string | null;
  decidedAt: string | null;
  /** passed by a person on its author's word: when, by whom, the author's address and what the author confirmed; null until then */
  verified: { at: string; by: string; author: string; said: string } | null;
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

interface Row { id: number; url: string; ours: number | null; decided_by: string | null; decided_at: string | null; verified_at: string | null; verified_by: string | null; verified_author: string | null; verified_said: string | null; tested_at: string | null; title: string | null; failures: string | null; waiting: number | null; problem: string | null }

/** The content the site's pages lead to now: what fails first, what is not the organization's last. */
export function elsewhereList(db: Db, siteId: number): ElsewhereItem[] {
  const rows = db.prepare("select * from elsewhere e where site_id = ? and exists (select 1 from elsewhere_links l where l.content_id = e.id) order by url").all(siteId) as unknown as Row[];
  if (rows.length === 0) return [];
  const included = new Set(latestPages(db, siteId).filter((p) => p.included).map((p) => p.pageId));
  const links = db.prepare("select l.content_id, l.how, p.id, p.url, p.title from elsewhere_links l join pages p on p.id = l.page_id where p.site_id = ? order by p.url").all(siteId) as { content_id: number; how: "link" | "embed" | "both"; id: number; url: string; title: string | null }[];
  const pages = new Map<number, ElsewhereItem["pages"]>();
  for (const { content_id, ...page } of links) if (included.has(page.id)) pages.set(content_id, [...(pages.get(content_id) ?? []), { ...page }]);
  const map = loadRuleMap();
  const named = new Map(map.criteria.map((c) => [c.id, c]));
  return rows
    .flatMap((r): ElsewhereItem[] => {
      const at = contentAt(r.url);
      const on = pages.get(r.id);
      if (!at || !on) return [];
      const failures = ((stored(r.failures) as Kept[] | null) ?? []).map((k): OthersFailure => {
        const title = map.checks[k.check]?.title ?? k.check;
        const { wrong, fix } = checkHelp(k.check, title);
        return { check: k.check, title: faultHelp(k.check, title).title, wrong, fix, elements: k.elements, said: k.said, criteria: k.criteria.flatMap((id) => { const c = named.get(id); return c && (c.level === "A" || c.level === "AA") ? [{ id, title: c.title, level: c.level, understanding: understandingUrl(c.title) }] : []; }) };
      });
      return [{ id: r.id, url: r.url, host: at.host, name: at.name, kind: at.kind, title: r.title, ours: r.ours === null ? null : r.ours === 1, decidedBy: r.decided_by, decidedAt: r.decided_at, verified: r.verified_at === null ? null : { at: r.verified_at, by: r.verified_by ?? "", author: r.verified_author ?? "", said: r.verified_said ?? "" }, testedAt: r.tested_at, problem: r.problem, failures, elements: failures.reduce((n, f) => n + f.elements, 0), waiting: r.waiting ?? 0, pages: on }];
    })
    .sort((a, b) => Number(a.ours === false) - Number(b.ours === false) || b.elements - a.elements || (a.url < b.url ? -1 : 1));
}

/**
 * What a test at its own address said of one item. That it is there, and
 * where, is what its author needs to know: one that could not be scanned is
 * listed like the others, and is for a person to check.
 */
export type ElsewhereResult = "fails" | "no failure" | "not scanned";
export const elsewhereResult = (c: { elements: number; testedAt: string | null }): ElsewhereResult => (c.elements > 0 ? "fails" : c.testedAt ? "no failure" : "not scanned");

/** One item as a site's card names it. */
export interface ElsewhereNamed { id: number; url: string; name: string; kind: string; service: string; result: ElsewhereResult; elements: number; how: "link" | "embed" | "both" }
/** `waiting`: how many no author has confirmed yet; `failing`, `notScanned` and `first` are of those alone. `passed`: how many a person passed on their author's word. */
export interface ElsewhereOnCard { waiting: number; passed: number; failing: number; notScanned: number; first: ElsewhereNamed[] }

/** Its own title, unless that is only the service's name, as a video's can be: then its kind and what tells it apart in its address. */
export function elsewhereName(c: Pick<ElsewhereItem, "title" | "name" | "kind" | "url">): string {
  if (c.title && c.title.toLowerCase() !== c.name.toLowerCase()) return c.title;
  const at = new URL(c.url);
  return `${c.kind} on ${c.name} (${at.searchParams.values().next().value ?? at.pathname.split("/").pop()})`;
}

/** For a site's record: every item but what a person said is not the organization's, by name. */
export const elsewhereOnRecord = (db: Db, siteId: number): (ElsewhereItem & { called: string })[] => elsewhereList(db, siteId).filter((c) => c.ours !== false).map((c) => ({ ...c, called: elsewhereName(c) }));

/** For a site's card: the items its pages lead to, but for what a person said is not the organization's. */
export function elsewhereShown(db: Db, siteId: number): ElsewhereOnCard {
  const ORDER: ElsewhereResult[] = ["fails", "not scanned", "no failure"];
  const all = elsewhereList(db, siteId).filter((c) => c.ours !== false);
  const own = all.filter((c) => !c.verified).map((c) => ({ c, result: elsewhereResult(c) }));
  own.sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
  const how = (c: ElsewhereItem) => { const [first, ...more] = new Set(c.pages.map((p) => p.how)); return more.length ? "both" : first!; };
  return {
    waiting: own.length,
    passed: all.length - own.length,
    failing: own.filter((o) => o.result === "fails").length,
    notScanned: own.filter((o) => o.result === "not scanned").length,
    first: own.slice(0, config.elsewhere.onCard).map(({ c, result }) => ({ id: c.id, url: c.url, name: elsewhereName(c), kind: c.kind, service: c.name, result, elements: c.elements, how: how(c) })),
  };
}

/** For the public summary: how much of it there is, how much its authors have confirmed, and how much of the rest could be tested and fails. Counts, never which. */
export function elsewhereCounts(db: Db, siteId: number): { items: number; confirmed: number; tested: number; failing: number } {
  const own = elsewhereList(db, siteId).filter((c) => c.ours !== false);
  const tested = own.filter((c) => c.testedAt !== null && !c.verified);
  return { items: own.length, confirmed: own.filter((c) => c.verified).length, tested: tested.length, failing: tested.filter((c) => c.elements > 0).length };
}
