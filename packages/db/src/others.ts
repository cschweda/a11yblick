import { loadRuleMap } from "@a11yblick/scan-core/light";
import { docx } from "./docx.ts";
import type { Block } from "./docx.ts";
import { checkHelp, faultHelp } from "./help.ts";
import { elsewhereList, elsewhereName, elsewhereResult } from "./elsewhere.ts";
import { contentKind, othersHost, supplierName } from "./embeds.ts";
import type { ReportPicture } from "./images.ts";
import type { Db } from "./open.ts";
import { shotOf } from "./shots.ts";
import { storedNotes, storedTexts, stored } from "./stored.ts";
import { csvFile, latestPages, understandingUrl } from "./views.ts";
import type { Csv } from "./views.ts";

// Content on a site's pages that comes from somebody else (design §10.6): a
// chart, a map, a video or a form in a frame from another address. Its
// failures count, because it is on the page, but only its provider can
// change it. Known by the frame's host, the one thing a scan keeps of it.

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
  /** the page's own title; null until a scan since 1.0.77 has read it */
  title: string | null;
  failures: OthersFailure[];
  /** the page also has failures of the site's own */
  ownToo: boolean;
  picture: ReportPicture | null;
}

export interface OthersReport {
  /** pages that cannot reach 100 while this content fails on them */
  pages: number;
  sources: { host: string; name: string | null; /** what this supplier usually supplies, such as a map */ kind: string; elements: number; pages: OthersPage[] }[];
  /** content seen on pages, with no failure recorded in it on any of them */
  noFailure: { host: string; name: string | null; kind: string; pages: { id: number; url: string; title: string | null }[] }[];
}

const MESSAGES = 5;

export function othersReport(db: Db, siteId: number, root: string): OthersReport {
  const map = loadRuleMap();
  const named = new Map(map.criteria.map((c) => [c.id, c]));
  const included = latestPages(db, siteId).filter((p) => p.included);
  const urls = new Map(included.map((p) => [p.pageId, p.url]));
  const titles = new Map((db.prepare("select id, title from pages where site_id = ?").all(siteId) as { id: number; title: string | null }[]).map((p) => [p.id, p.title]));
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

  const others = othersHost(db, siteId);
  const own = new Set<number>();
  const hosts = new Map<string, Map<number, { seenIn: number; checks: Map<string, OthersFailure> }>>();
  for (const r of rows) {
    const notes = storedNotes(r.notes);
    const host = notes.find((n) => n.frame)?.frame;
    if (!host || !others(host)) {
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
        title: titles.get(id) ?? null,
        failures: [...page.checks.values()].sort((a, b) => b.elements - a.elements),
        ownToo: own.has(id),
        picture: shot && at ? { pageId: id, at: shot.at, width: shot.width, height: shot.height, x: at.x, y: at.y, w: at.w, h: at.h } : null,
      };
    });
    return { host, name: supplierName(host), kind: contentKind(host), elements: list.reduce((n, p) => n + p.failures.reduce((m, f) => m + f.elements, 0), 0), pages: list.sort(byUrl) };
  });

  const quiet = new Map<string, { id: number; url: string; title: string | null }[]>();
  for (const [id, shot] of shots) {
    const url = urls.get(id)!;
    for (const host of new Set(shot?.frames.map((f) => f.host))) if (!hosts.has(host) && others(host) && host !== new URL(url).host) quiet.set(host, [...(quiet.get(host) ?? []), { id, url, title: titles.get(id) ?? null }]);
  }
  return {
    pages: new Set([...hosts.values()].flatMap((pages) => [...pages.keys()])).size,
    sources: sources.sort((a, b) => b.elements - a.elements || (a.host < b.host ? -1 : 1)),
    noFailure: [...quiet].map(([host, pages]) => ({ host, name: supplierName(host), kind: contentKind(host), pages: pages.sort(byUrl) })).sort((a, b) => (a.host < b.host ? -1 : 1)),
  };
}

/**
 * The same as a file, for one site or several: a row for each check that
 * fails in embedded content on a page, and one for each page with such
 * content in which no failure was recorded. Every row says who can fix it.
 */
export function exportOthers(db: Db, siteIds: readonly number[], root: string, name?: string, now: Date = new Date()): Csv {
  const sites = (db.prepare("select id, name, base_url from sites where deleting_at is null order by name collate nocase, id").all() as { id: number; name: string; base_url: string }[]).filter((s) => siteIds.includes(s.id));
  function* rows() {
    for (const site of sites) {
      const { sources, noFailure } = othersReport(db, site.id, root);
      const whose = { true: "yes", false: "no", null: "not decided" };
      for (const s of sources)
        for (const p of s.pages)
          for (const f of p.failures)
            yield [site.name, site.base_url, p.url, p.title ?? "", s.kind, s.name ?? "", s.host, "fails", f.title, f.wrong, f.criteria.map((c) => `${c.id} ${c.title} (${c.level})`), f.elements, f.fix, "Only whoever made or supplies the content", "yes", f.said.join(" | "), "", "", ""];
      for (const q of noFailure) for (const p of q.pages) yield [site.name, site.base_url, p.url, p.title ?? "", q.kind, q.name ?? "", q.host, "no failure recorded by the automated tests", "", "", "", 0, "", "Only whoever made or supplies the content", "", "", "", "", ""];
      for (const c of elsewhereList(db, site.id)) {
        const tail = (said: string) => ["no: tested at its own address", said, c.url, c.testedAt ?? "", whose[String(c.ours) as "null"]];
        const result = c.ours === false ? "listed only: not published for this organization" : c.testedAt ? "no failure recorded by the automated tests" : c.problem ? `could not be scanned, needs a manual check (${c.problem})` : "not scanned yet, needs a manual check";
        for (const p of c.pages) {
          const head = [site.name, site.base_url, p.url, p.title ?? "", c.kind, c.name, c.host];
          if (c.ours !== false && c.failures.length) for (const f of c.failures) yield [...head, "fails", f.title, f.wrong, f.criteria.map((x) => `${x.id} ${x.title} (${x.level})`), f.elements, f.fix, "Only whoever made or supplies the content", ...tail([c.title ?? "", ...f.said].join(" | "))];
          else yield [...head, result, "", "", "", 0, "", "Only whoever made or supplies the content", ...tail(c.title ?? "")];
        }
      }
    }
  }
  return csvFile(name ?? "all-sites", "third-party-content", ["site", "site address", "page URL", "page title", "type of content", "supplier", "content loaded from", "result", "issue", "what's wrong", "WCAG success criteria", "elements", "what has to change", "who can fix it", "counts toward the score", "what the engines said", "address of content published elsewhere", "content tested on", "published for this organization"], rows(), now);
}

const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

const failTable = (failures: OthersFailure[]): Block => ({
  table: {
    header: ["Issue", "What has to change", "WCAG 2.1", "Elements"],
    widths: [3400, 3000, 1860, 1100],
    rows: failures.map((f) => [[{ bold: `${f.title}. ` }, f.wrong], [f.fix], f.criteria.flatMap((c, i) => [...(i ? ["; "] : []), { link: c.understanding, text: `${c.id} ${c.title}` }, ` (${c.level})`]), [f.elements.toLocaleString("en-US")]]),
  },
});

/**
 * The same as a Word document, to attach to an e-mail: for the person who
 * made or chose the content, who may know nothing of this app. For the whole
 * site, or one supplier's content. Null when there is no such content.
 */
export function othersLetter(db: Db, siteId: number, root: string, options: { host?: string; /** one item published elsewhere, and nothing else */ content?: number; scannedAt?: string | null; timeZone: string; now?: Date }): { filename: string; data: Buffer } | null {
  const site = db.prepare("select name, base_url from sites where id = ?").get(siteId) as { name: string; base_url: string } | undefined;
  const all = othersReport(db, siteId, root);
  const wanted = (s: { host: string }) => options.content === undefined && (options.host === undefined || s.host === options.host);
  const apart = elsewhereList(db, siteId).filter((c) => c.ours !== false && (options.content === undefined ? wanted(c) : c.id === options.content));
  const failing = apart.filter((c) => elsewhereResult(c) === "fails");
  const byHand = apart.filter((c) => elsewhereResult(c) === "not scanned");
  const sources = all.sources.filter(wanted);
  // Content that fails at its own address, or could not be scanned there, is not also listed as content without a failure.
  const quiet = all.noFailure.filter(wanted).map((q) => ({ ...q, pages: q.pages.filter((p) => ![...failing, ...byHand].some((c) => c.host === q.host && c.pages.some((on) => on.id === p.id))) })).filter((q) => q.pages.length > 0);
  if (!site || sources.length + quiet.length + apart.length === 0) return null;
  const fails = sources.length + failing.length > 0;
  const now = options.now ?? new Date();
  const day = (at: Date) => new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: options.timeZone }).format(at);
  const who = (s: { name: string | null; host: string }) => s.name ?? s.host;
  const pages = sources.flatMap((s) => s.pages.map((page) => ({ s, page }))).sort((a, b) => (a.page.url < b.page.url ? -1 : a.page.url > b.page.url ? 1 : 0));
  const on = (c: (typeof apart)[number]) => [{ bold: `On this website, from ${n(c.pages.length, "page")}: ` }, ...c.pages.slice(0, 10).flatMap((p, i) => [...(i ? ["; "] : []), { link: p.url }]), ...(c.pages.length > 10 ? [`; and ${n(c.pages.length - 10, "more page")}`] : []), "."];
  const title = `Third-party content on ${site.name}: accessibility report`;
  const blocks: Block[] = [
    { h: 1, text: title },
    { p: [{ bold: "Website: " }, `${site.name}, `, { link: site.base_url }] },
    { p: [{ bold: "Report made: " }, day(now), ...(options.scannedAt ? [". ", { bold: "Last scan of the website: " }, day(new Date(options.scannedAt))] : []), "."] },
    { h: 2, text: "What this report is about" },
    { p: ["Some pages of this website show or link to content that is at another address, such as a story map, a chart, a video or a form. ", "This report lists that content, with its address and the pages that lead to it, and says of each item whether automated tests could be made and what they found. ", fails ? "Some of it fails requirements of the Web Content Accessibility Guidelines (WCAG) 2.1, Level A and AA. Such failures can keep people with disabilities from using it." : "The automated tests recorded no failure in what they could test."] },
    { p: [{ bold: `This content cannot be ${fails ? "fixed" : "changed"} on the website itself. ` }, `Its code comes from the other address. Only whoever made the content, or the company whose tool it was made with, can ${fails ? "fix" : "change"} it.`] },
  ];
  blocks.push({ p: [{ bold: "Checking it is for its author. " }, "Whoever made the content, or placed it on the website, is asked to check it, whether or not the automated tests found a failure, with the accessibility checks and the guidance of the tool it was made with."] });
  if (fails)
    blocks.push(
      { h: 2, text: "What can be done" },
      {
        list: [
          ["Whoever made the content can check its settings in the tool it was made with, correct what the tool allows, such as titles, labels and colors, and publish it again."],
          ["What the tool does not allow is for the company that supplies it. That company can be sent this report, and asked when it will correct each failure and for its Accessibility Conformance Report."],
          ["Until it is corrected, the page can give the same information in another form, such as a table or text, or the content can be replaced by a link."],
        ],
      },
    );
  if (sources.length) blocks.push({ h: 2, text: "What fails in content shown on the pages" });
  pages.forEach(({ s, page }, at) => {
    blocks.push(
      { h: 3, text: `${at + 1}. ${page.title ?? page.url}` },
      { p: [{ bold: "Page address: " }, { link: page.url }] },
      { p: [{ bold: "Page title: " }, page.title ?? "Not recorded yet. The next scan of the page records it."] },
      { p: [{ bold: "Type of content: " }, `${s.kind}, supplied by ${who(s)}${s.name ? ` (${s.host})` : ""}`] },
      { p: [{ bold: "Issues: " }, `${n(page.failures.length, "kind")}, in ${n(page.failures.reduce((sum, f) => sum + f.elements, 0), "element")}`] },
      failTable(page.failures),
    );
  });
  if (failing.length) {
    blocks.push({ h: 2, text: "What fails in content published at its own address" }, { p: ["This content was opened and tested at its own address, not on a page of this website. What the service itself puts around the content is included. These failures are not in the website’s score."] });
    failing.forEach((c, at) =>
      blocks.push(
        { h: 3, text: `${at + 1}. ${elsewhereName(c)}` },
        { p: [{ bold: "Address of the content: " }, { link: c.url }] },
        { p: [{ bold: "Type of content: " }, `${c.kind}, on ${c.name} (${c.host})`] },
        { p: [{ bold: "Tested: " }, `${day(new Date(c.testedAt!))}.`] },
        { p: on(c) },
        { p: [{ bold: "Issues: " }, `${n(c.failures.length, "kind")}, in ${n(c.elements, "element")}`] },
        failTable(c.failures),
      ),
    );
  }
  if (byHand.length)
    blocks.push(
      { h: 2, text: "Content that needs a manual check" },
      { p: ["The pages of this website link to or show the content below, and the automated tests have no result for it. Some services are too slow for an automated test, or do not allow one. ", { bold: "Nothing is known about whether it is accessible. " }, "Whoever made it, or placed the link, should check it by hand:"] },
      {
        list: [
          ["Use it with the keyboard alone: everything can be reached and operated, and it can be seen where the keyboard is."],
          ["Images, maps and charts have a description in text that says what they show."],
          ["Text stands out clearly from its background, and nothing is told by color alone."],
          ["Videos have correct captions, and what is only seen is also said."],
          ["A person who uses a screen reader can follow it."],
        ],
      },
    );
  byHand.forEach((c, at) =>
    blocks.push(
      { h: 3, text: `${at + 1}. ${elsewhereName(c)}` },
      { p: [{ bold: "Address of the content: " }, { link: c.url }] },
      { p: [{ bold: "Type of content: " }, `${c.kind}, on ${c.name} (${c.host})`] },
      { p: [{ bold: "Automated scan: " }, c.problem ? `could not be completed (${c.problem.replace(/\.$/, "")}).` : "not done yet."] },
      { p: on(c) },
    ),
  );
  const clean = apart.filter((c) => elsewhereResult(c) === "no failure");
  if (clean.length)
    blocks.push(
      { h: 2, text: "Content tested at its own address, with no failure recorded" },
      { p: ["This does not show that the content is accessible, because automated tests cover only part of WCAG. Whether a video has correct captions, for example, is for a person to check."] },
      { table: { header: ["Content", "Type of content", "Supplier"], widths: [5160, 2100, 2100], rows: clean.map((c) => [[...(c.title ? [`${c.title}: `] : []), { link: c.url }], [c.kind], [c.name]]) } },
    );
  if (quiet.length)
    blocks.push(
      { h: 2, text: "Content with no failure recorded" },
      { p: ["This does not show that the content is accessible, because automated tests cover only part of WCAG. Its supplier can be asked for an Accessibility Conformance Report."] },
      { table: { header: ["Page", "Type of content", "Supplier"], widths: [5160, 2100, 2100], rows: quiet.flatMap((q) => q.pages.map((p) => [[...(p.title ? [`${p.title}: `] : []), { link: p.url }], [q.kind], [who(q)]])) } },
    );
  blocks.push(
    { h: 2, text: "How this was tested" },
    { p: ["a11yblick opened each address in a web browser and tested it with two independent programs, Alfa and axe-core. The type of content is what its supplier is known for: the tests record the address that content comes from. Automated tests are only part of an accessibility review. A person has to check the rest."] },
  );
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  return { filename: `third-party-content-${slug(site.name)}${options.content !== undefined ? `-${slug(apart[0]!.title ?? apart[0]!.name).slice(0, 60)}` : options.host === undefined ? "" : `-${slug(who({ host: options.host, name: supplierName(options.host) }))}`}-${now.toISOString().slice(0, 10)}.docx`, data: docx(title, blocks) };
}
