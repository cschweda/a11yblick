import config from "../../../a11yblick.config.ts";
import { loadRuleMap } from "@a11yblick/scan-core/light";
import { docx } from "./docx.ts";
import type { Block, Run } from "./docx.ts";
import { checkHelp, faultHelp } from "./help.ts";
import { elsewhereList, elsewhereName, elsewhereResult } from "./elsewhere.ts";
import { contentKind, othersHost, supplierName } from "./embeds.ts";
import type { ReportPicture } from "./images.ts";
import type { Db } from "./open.ts";
import { contentPictureAt, readContentPicture, shotOf } from "./shots.ts";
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
      for (const s of sources)
        for (const p of s.pages)
          for (const f of p.failures)
            yield [site.name, site.base_url, p.url, p.title ?? "", "", s.kind, s.name ?? "", s.host, "fails", f.title, f.wrong, f.criteria.map((c) => `${c.id} ${c.title} (${c.level})`), f.elements, f.fix, "Only whoever made or supplies the content", "yes", f.said.join(" | "), "", "", "", "", "", "", ""];
      for (const q of noFailure) for (const p of q.pages) yield [site.name, site.base_url, p.url, p.title ?? "", "", q.kind, q.name ?? "", q.host, "no failure recorded by the automated tests", "", "", "", 0, "", "Only whoever made or supplies the content", "", "", "", "", "", "", "", "", ""];
      for (const c of elsewhereList(db, site.id)) {
        const passed = c.verified ? "yes" : c.needsPerson ? "not yet: somebody has to fix it or pass it by hand, with a note" : "not needed";
        const tail = (said: string) => ["no: but it keeps the score from 100 until it is passed", said, c.testedAt ?? "", passed, c.verified?.said ?? "", c.verified?.by ?? "", c.verified?.at ?? ""];
        const person = `needs a person to check it${c.kind === "Video" ? ", above all its captions" : ""}`;
        const result = c.testedAt ? (c.waiting ? `no failure recorded by the automated tests, and ${n(c.waiting, "question")} only a person can answer` : "no failure recorded by the automated tests") : c.testable ? (c.problem ? `could not be tested, ${person} (${c.problem})` : `not tested yet, ${person}`) : c.inside ? `not tested: other websites are not scanned, and this is inside a page of ${c.name}. It ${person}` : `not tested: it is only linked, and other websites are not scanned. It ${person}`;
        for (const p of c.pages) {
          const head = [site.name, site.base_url, p.url, p.title ?? "", c.url, c.kind, c.name, c.host];
          if (c.failures.length) for (const f of c.failures) yield [...head, "fails", f.title, f.wrong, f.criteria.map((x) => `${x.id} ${x.title} (${x.level})`), f.elements, f.fix, "Only whoever made or supplies the content", ...tail([c.title ?? "", ...f.said].join(" | "))];
          else yield [...head, result, "", "", "", 0, "", "Only whoever made or supplies the content", ...tail(c.title ?? "")];
        }
      }
    }
  }
  return csvFile(name ?? "all-sites", "third-party-content", ["site", "site address", "page URL", "page title", "address of content published elsewhere", "type of content", "supplier", "content loaded from", "result", "issue", "what's wrong", "WCAG success criteria", "elements", "what has to change", "who can fix it", "counts toward the score", "what the engines said", "content tested on", "passed by hand", "why it was passed", "passed by", "passed on"], rows(), now);
}

const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

const failTable = (failures: OthersFailure[]): Block => ({
  table: {
    header: ["Issue", "What has to change", "WCAG 2.1", "Elements"],
    widths: [3400, 3000, 1860, 1100],
    rows: failures.map((f) => [[{ bold: `${f.title}. ` }, f.wrong], [f.fix], f.criteria.flatMap((c, i) => [...(i ? ["; "] : []), { link: c.understanding, text: `${c.id} ${c.title}` }, ` (${c.level})`]), [f.elements.toLocaleString("en-US")]]),
  },
});

const HOW = "How to check this content";

const CAPTIONS = config.elsewhere.checking.captions;
/** The same for every YouTube video: that captions are there does not mean that a person wrote or read them. */
const YOUTUBE: Block[] = [
  { h: 2, text: "YouTube videos: check the captions" },
  { p: [{ bold: "A YouTube video can have captions that nobody has read. " }, "Captions are the words of a video shown as text, for people who cannot hear it. YouTube can make them by itself, with speech recognition, and publish them with the video without anyone being asked. Whoever put the video on YouTube may not know that they are there."] },
  { p: [{ bold: "Automatic captions are not enough. " }, "They can get names, numbers, abbreviations and technical words wrong, and a wrong word can change the meaning. According to the W3C, which publishes WCAG, automatic captions are not sufficient unless a person has confirmed that they are fully accurate (", { link: CAPTIONS.why.url, text: CAPTIONS.why.text }, "). YouTube itself says to always review them (", { link: CAPTIONS.automatic.url, text: CAPTIONS.automatic.text }, "). WCAG 2.1 asks for captions at Level A (1.2.2)."] },
  { p: [{ bold: "How to see which kind a video has. " }, "Play the video on YouTube, open its settings (the gear) and then the subtitles. “English (auto-generated)” means that YouTube made them."] },
  { p: [{ bold: "How to correct them. " }, "This needs the YouTube account that the video belongs to."] },
  {
    numbered: true,
    list: [
      ["Sign in to YouTube Studio (studio.youtube.com) and choose “Subtitles” in the menu on the left."],
      ["Choose the video, and then “Edit” beside its language. For automatic captions, choose “Duplicate and edit”."],
      ["Play the video from beginning to end and correct every line: words, names, numbers, punctuation, and who is speaking where that is not clear. Add sounds that matter, such as [applause]."],
      ["Choose “Publish”. The corrected captions are then the video’s own. YouTube describes the steps in full: ", { link: CAPTIONS.edit.url, text: CAPTIONS.edit.text }, "."],
    ],
  },
  { p: [{ bold: "Check what is only shown, too. " }, "Text, charts and actions on the screen that nobody says aloud do not reach a person who cannot see them. WCAG 2.1 asks for an audio description of them at Level AA (1.2.5). A video that already says everything that matters does not need one (", { link: CAPTIONS.description.url, text: CAPTIONS.description.text }, ")."] },
  { p: ["The automated tests in this report cannot tell whether captions are correct, or whether anything is only shown."] },
];

/**
 * The same as a Word document, to attach to an e-mail: for the person who
 * made or chose the content, who may know nothing of this app. For the whole
 * site, or one supplier's content. Null when there is no such content.
 */
export function othersLetter(db: Db, siteId: number, root: string, options: { host?: string; /** one item published elsewhere, and nothing else */ content?: number; scannedAt?: string | null; timeZone: string; now?: Date; /** where this instance is opened */ app?: string; /** the help desk the instance names */ help?: string | null; helpNote?: string }): { filename: string; data: Buffer } | null {
  const site = db.prepare("select name, base_url from sites where id = ?").get(siteId) as { name: string; base_url: string } | undefined;
  const all = othersReport(db, siteId, root);
  const wanted = (s: { host: string }) => options.content === undefined && (options.host === undefined || s.host === options.host);
  const known = elsewhereList(db, siteId).filter((c) => (options.content === undefined ? wanted(c) : c.id === options.content));
  // What a person has passed is settled, and is only listed.
  const settled = known.filter((c) => c.verified);
  const apart = known.filter((c) => !c.verified);
  const failing = apart.filter((c) => elsewhereResult(c) === "fails");
  const byHand = apart.filter((c) => elsewhereResult(c) === "not scanned");
  const sources = all.sources.filter(wanted);
  // Content that fails at its own address, or could not be scanned there, is not also listed as content without a failure.
  const quiet = all.noFailure.filter(wanted).map((q) => ({ ...q, pages: q.pages.filter((p) => ![...failing, ...byHand, ...settled].some((c) => c.host === q.host && c.pages.some((on) => on.id === p.id))) })).filter((q) => q.pages.length > 0);
  if (!site || sources.length + quiet.length + known.length === 0) return null;
  const fails = sources.length + failing.length > 0;
  const now = options.now ?? new Date();
  const day = (at: Date) => new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: options.timeZone }).format(at);
  const who = (s: { name: string | null; host: string }) => s.name ?? s.host;
  const pages = sources.flatMap((s) => s.pages.map((page) => ({ s, page }))).sort((a, b) => (a.page.url < b.page.url ? -1 : a.page.url > b.page.url ? 1 : 0));
  const on = (c: (typeof apart)[number]) => [{ bold: `On this website, from ${n(c.pages.length, "page")}: ` }, ...c.pages.slice(0, 10).flatMap((p, i) => [...(i ? ["; "] : []), ...(p.title ? [`${p.title}: `] : []), { link: p.url }]), ...(c.pages.length > 10 ? [`; and ${n(c.pages.length - 10, "more page")}`] : []), "."];
  let pictured = 0;
  /** The top of an item as it looked when it was opened, or a word on why there is none. */
  const picture = (c: (typeof apart)[number], name: string): Block[] => {
    const at = contentPictureAt(root, siteId, c.id);
    if (at && pictured >= config.elsewhere.picture.perReport) return [{ p: ["Its picture is left out to keep this file small. The report on this item alone has it."] }];
    const jpeg = at ? readContentPicture(db, root, siteId, c.id) : null;
    if (!at || !jpeg) return [{ p: ["There is no picture of it."] }];
    pictured++;
    return [{ picture: jpeg, alt: `Picture of the top of “${name}” as it looked on ${day(new Date(at))}, to recognize it by. The content itself is at the address given above.` }, { p: [`The top of it, as it looked on ${day(new Date(at))}. E-mail addresses, telephone numbers and form fields are covered in grey.`] }];
  };
  const title = `Third-party content on ${site.name}: accessibility report`;
  const blocks: Block[] = [
    { h: 1, text: title },
    { p: [{ bold: "Website: " }, `${site.name}, `, { link: site.base_url }] },
    { p: [{ bold: "Report made: " }, day(now), ...(options.scannedAt ? [". ", { bold: "Last scan of the website: " }, day(new Date(options.scannedAt))] : []), "."] },
    ...(options.app ? [{ p: [{ bold: "Made with: " }, "a11yblick, ", { link: options.app }, ". Signing in needs an account."] }] : []),
    ...(options.help ? [{ h: 2 as const, text: "Questions about this report" }, { p: [`If you have questions about any content in this report, please file a ticket with ${options.help}. `, { bold: options.helpNote ?? config.notices.help }] }] : []),
    { h: 2, text: "What this report is about" },
    { p: ["Some pages of this website show or link to content that is at another address, such as a story map, a chart, a video or a form. ", "This report lists that content, with its address and the pages that lead to it, and says of each item whether automated tests could be made and what they found. ", fails ? "Some of it fails requirements of the Web Content Accessibility Guidelines (WCAG) 2.1, Level A and AA. Such failures can keep people with disabilities from using it." : "The automated tests recorded no failure in what they could test."] },
    { p: [{ bold: `This content cannot be ${fails ? "fixed" : "changed"} on the website itself. ` }, `Its code comes from the other address. Only whoever made the content, or the company whose tool it was made with, can ${fails ? "fix" : "change"} it.`] },
  ];
  const services = new Set([...apart.map((c) => c.name), ...[...sources, ...quiet].flatMap((q) => q.name ?? [])]);
  const guides = [...new Map(Object.entries(config.elsewhere.checking.guides).filter(([name]) => [...services].some((has) => has.startsWith(name))).flatMap(([, list]) => list.map((g) => [g.url, g]))).values()];
  blocks.push(
    { p: [{ bold: "Somebody has to check it. " }, `Content that fails, or that the automated tests could not judge, has to be corrected, or checked by a person who then says that it meets WCAG 2.1, Level A and AA. Whoever made the content, or placed it on the website, is asked to do so and to answer ${options.help ? `in a ticket with ${options.help}` : "the person who sent this report"}. The answer is recorded with the item. Until then the website’s score cannot reach 100.`] },
    { h: 2, text: HOW },
    { p: ["These are in the order of what is most use. None of them alone shows that content is accessible."] },
    {
      numbered: true,
      list: [
        [{ bold: "Use the supplier’s own guidance and checks. " }, "Begin with the tool the content was made with.", ...guides.flatMap((g) => [" ", { link: g.url, text: g.text } as Run, "."])],
        [{ bold: "Run a free extension in a web browser. " }, "Open the content at its own address, wait until it has loaded, and start the extension. It tests what is open on the screen, so a slow map or dashboard can be tested too. Any one of these will do: ", ...config.elsewhere.checking.extensions.flatMap((x, i): Run[] => [...(i ? ["; "] : []), { link: x.url, text: x.name }, ` (${x.for})`]), ". An extension may not see what is drawn as a picture, such as the inside of a map."],
        [{ bold: "Check by hand what no program can. " }, "With the keyboard alone, everything can be reached and operated, and it can be seen where the keyboard is. A person who uses a screen reader can follow it. Images, maps and charts have a description that says what they show. Text stands out from its background, and nothing is told by color alone. Videos have correct captions."],
        [{ bold: "Ask the supplier for its Accessibility Conformance Report. " }, "It describes the tool, not the content that was made with it."],
        [{ bold: "If it cannot be checked or corrected, give the same information in another form, " }, "such as a table or plain text on the page itself, so that nobody depends on the map, the chart or the video."],
      ],
    },
    ...([...services].includes("YouTube") ? YOUTUBE : []),
    { h: 2, text: "What to send back" },
    { p: [`When the content has been checked, ${options.help ? `file a ticket with ${options.help}` : "answer the person who sent this report"}. For each item, say:`] },
    { list: [["the name or the address of the item;"], ["who checked it, with their e-mail address, on what date, and with which tools;"], ["whether it meets WCAG 2.1, Level A and AA, or what is still to be corrected and by when."]] },
    { p: ["The answer is then recorded with the item: who confirmed it, what was said, and the date."] },
  );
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
      // Its table begins a page, under a line that says whose it is.
      { p: [{ bold: `Issues in ${at + 1}. ${page.title ?? page.url}: ` }, `${n(page.failures.length, "kind")}, in ${n(page.failures.reduce((sum, f) => sum + f.elements, 0), "element")}`], newPage: true },
      failTable(page.failures),
    );
  });
  if (failing.length) {
    blocks.push({ h: 2, text: "What fails in content published at its own address" }, { p: ["This content was opened and tested at its own address, not on a page of this website. What the service itself puts around the content is included. These failures are not counted in the website’s score, but it cannot reach 100 while they are there and nobody has passed the item."] });
    failing.forEach((c, at) =>
      blocks.push(
        { h: 3, text: `${at + 1}. ${elsewhereName(c)}` },
        { p: on(c) },
        { p: [{ bold: "Address of the content: " }, { link: c.url }] },
        { p: [{ bold: "Type of content: " }, `${c.kind}, on ${c.name} (${c.host})`] },
        { p: [{ bold: "Tested: " }, `${day(new Date(c.testedAt!))}.`] },
        ...picture(c, elsewhereName(c)),
        { p: [{ bold: `Issues in ${at + 1}. ${elsewhereName(c)}: ` }, `${n(c.failures.length, "kind")}, in ${n(c.elements, "element")}`], newPage: true },
        failTable(c.failures),
      ),
    );
  }
  if (byHand.length)
    blocks.push(
      { h: 2, text: "Content that needs a manual check" },
      { p: ["The pages of this website link to or show the content below, and the automated tests have no result for it. Other organizations’ websites are not scanned, so what a page only links to is not tested, nor is a video or a document that is inside a page of its supplier. Some other content is too slow for an automated test, or does not allow one. ", { bold: "Nothing is known about whether it is accessible." }, ` See “${HOW}” above.`] },
    );
  byHand.forEach((c, at) =>
    blocks.push(
      { h: 3, text: `${at + 1}. ${elsewhereName(c)}` },
      { p: on(c) },
      { p: [{ bold: "Address of the content: " }, { link: c.url }] },
      { p: [{ bold: "Type of content: " }, `${c.kind}, on ${c.name} (${c.host})`] },
      { p: [{ bold: "Automated scan: " }, !c.testable ? (c.kind === "Video" ? "not made. A person has to check the video, above all its captions." : `not made. A person has to check the ${c.kind.toLowerCase()}.`) : c.problem ? `could not be completed (${c.problem.replace(/\.$/, "")}).` : "not done yet."] },
      ...picture(c, elsewhereName(c)),
    ),
  );
  const clean = apart.filter((c) => elsewhereResult(c) === "no failure");
  if (clean.length)
    blocks.push(
      { h: 2, text: "Content tested at its own address, with no failure recorded" },
      { p: ["This does not show that the content is accessible, because automated tests cover only part of WCAG. Whether a video has correct captions, for example, is for a person to check."] },
      ...clean.flatMap((c, at): Block[] => [
        { h: 3, text: `${at + 1}. ${elsewhereName(c)}` },
        { p: on(c) },
        { p: [{ bold: "Address of the content: " }, { link: c.url }] },
        { p: [{ bold: "Type of content: " }, `${c.kind}, on ${c.name} (${c.host})`] },
        { p: [{ bold: "Tested: " }, `${day(new Date(c.testedAt!))}.`] },
        ...picture(c, elsewhereName(c)),
      ]),
    );
  if (settled.length)
    blocks.push(
      { h: 2, text: "Content a person has passed", newPage: true },
      { p: ["A person passed each item below, and wrote down why. That is a person’s decision, not a result of the automated tests. Nothing is asked about these."] },
      { table: { header: ["Content", "Type of content", "Recorded on"], widths: [5160, 2100, 2100], rows: settled.map((c) => [[`${elsewhereName(c)}: `, { link: c.url }], [`${c.kind}, on ${c.name}`], [day(new Date(c.verified!.at))]]) } },
    );
  if (quiet.length)
    blocks.push(
      { h: 2, text: "Content with no failure recorded", newPage: true },
      { p: ["This does not show that the content is accessible, because automated tests cover only part of WCAG. Its supplier can be asked for an Accessibility Conformance Report."] },
      { table: { header: ["Page", "Type of content", "Supplier"], widths: [5160, 2100, 2100], rows: quiet.flatMap((q) => q.pages.map((p) => [[...(p.title ? [`${p.title}: `] : []), { link: p.url }], [q.kind], [who(q)]])) } },
    );
  blocks.push(
    { h: 2, text: "How this was tested" },
    { p: ["a11yblick opened each address in a web browser and tested it with two independent programs, Alfa and axe-core. The type of content is what its supplier is known for: the tests record the address that content comes from. Automated tests are only part of an accessibility review. A person has to check the rest."] },
  );
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  return { filename: `third-party-content-${slug(site.name)}${options.content !== undefined ? `-${slug(known[0]!.title ?? known[0]!.name).slice(0, 60)}` : options.host === undefined ? "" : `-${slug(who({ host: options.host, name: supplierName(options.host) }))}`}-${now.toISOString().slice(0, 10)}.docx`, data: docx(title, blocks) };
}
