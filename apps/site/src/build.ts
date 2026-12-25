// Builds a11yblick.com: a few static pages, no framework and no packages.
//
//   node apps/site/src/build.ts      writes apps/site/dist
//
// Netlify runs exactly this (netlify.toml). The numbers on the pages are
// read from rule-map/proof.json, which the accuracy gates write, and the
// "What's new" page is CHANGELOG.md: nothing here is typed twice.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import config from "../../../a11yblick.config.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const ROOT = at("../../../");
const OUT = at("../dist/");
const REPO = config.instance.repository;
// What a11yblick is, in two sentences (a11yblick.config.ts): at the top of every page, so nobody has to work it out.
const PITCH = config.instance.pitch;
const NOT_FILES = config.instance.notFiles;
// A file in the public source, for rows that open onto the code or the test behind what they say.
const src = (path: string, commit?: string) => `${REPO}/blob/${commit ?? config.instance.sourceBranch}/${path.split("/").map(encodeURIComponent).join("/")}`;
const isFile = (file: string) => /^[\w@.\-\[\]/]+(\.[a-z]+|\/(Caddyfile|Dockerfile))$/i.test(file);
const SITE = "https://a11yblick.com";

interface EngineProof {
  rules: number;
  cases: number;
  correct: number;
  couldNotTell: number;
  missed: number;
  falsePositives: number;
}
interface Proof {
  countedOn: string;
  engines: { alfa: string; axe: string; ibm?: string };
  tests: { total: number; passed: number };
  act: { cases: number; run: number; alfa: EngineProof; axe: EngineProof; ibm?: EngineProof; lowTrustRules: number };
  traps: { total: number; held: number };
  recorded: { pages: number; runsEach: number; identical: number };
  selfScan: { screens: number; failures: number; toReview: number };
}
interface W3cException { rule: string; act: string; title: string; engineSays: string; w3cSays: string; example: string; link: string }
const { exceptions } = JSON.parse(readFileSync(`${ROOT}rule-map/exceptions.json`, "utf8")) as { exceptions: W3cException[] };
const proof = JSON.parse(readFileSync(`${ROOT}rule-map/proof.json`, "utf8")) as Proof;

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const int = (n: number) => new Intl.NumberFormat("en-US").format(n);

// One scan of the invented demonstration site (samples.json, written by the app): the home page's example and the sample reports are read from it, so no figure of either is typed.
interface SampleIssue {
  slug: string; title: string; foundBy: string; owner: string | null; pages: number; elements: number; scored: boolean;
  wrong: string; fix: string; helpUrl: string | null;
  criteria: { id: string; title: string; level: string; understanding: string }[];
  rules: string[]; act: string[]; occurrencesTotal: number;
  occurrences: { page: string | null; url: string; nodePath: string | null; snippet: string | null; foundBy: string[]; state: string }[];
}
interface SamplePage {
  slug: string; url: string; status: string | null; failedCriteria: number; openIssues: number; needsReview: number;
  criteria: { id: string; title: string; level: string; outcome: string }[];
  findings: { issue: string | null; title: string; nodePath: string | null; snippet: string | null; foundBy: string[]; scored: boolean }[];
}
interface Samples {
  madeOn: string;
  site: { name: string; address: string };
  score: { score: number | null; passed: number; failed: number; needsReview: number; pages: number };
  engines: { alfa: { score: number | null; passed: number; failed: number }; axe: { score: number | null; passed: number; failed: number } };
  findings: { total: number; groups: { criterion: string | null; title: string; level: string | null; understanding: string | null; pages: number; elements: number; issues: SampleIssue[] }[] };
  pages: SamplePage[];
  engineDetail: Record<"alfa" | "axe", { total: number; rows: { page: string | null; url: string; criterion: string; title: string; alfa: string; axe: string; reconciled: string }[] }>;
  csv: { file: string; rows: number };
  ledger: { entries: number; ok: boolean; page: { seq: number; at: string; hash: string; prevHash: string; entry: unknown } | null; scan: { seq: number; at: string; hash: string; prevHash: string; entry: unknown } };
}
const sample = JSON.parse(readFileSync(at("./samples.json"), "utf8")) as Samples;
// The front page's example: a real site's first score, not named, written from its database by scripts/site-example.mjs. Not typed.
interface Example {
  at: string;
  score: { score: number; pages: number; passed: number; failed: number };
  engines: Record<"alfa" | "axe", { score: number; passed: number; failed: number }>;
}
const example = JSON.parse(readFileSync(at("./example.json"), "utf8")) as Example;
const exampleDay = new Date(example.at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Chicago" });
// An issue that fails two criteria is listed under both: the rows then number more than the issues, and the page says so.
const listedTwice = sample.findings.groups.reduce((n, g) => n + g.issues.length, 0) - sample.findings.total;
const notAverage = `Not an average. Each figure is passed checks divided by checks settled. The two engines test different success criteria, so together they settle more checks (${int(sample.score.passed + sample.score.failed)}) than either alone (${int(sample.engines.alfa.passed + sample.engines.alfa.failed)} and ${int(sample.engines.axe.passed + sample.engines.axe.failed)})${sample.engines.alfa.failed === sample.score.failed && sample.engines.axe.failed === sample.score.failed ? `, and the same ${int(sample.score.failed)} failures weigh less among more checks` : ""}. Every failure either engine finds is counted.`;
const one = (n: number | null) => (n === null ? "—" : n.toFixed(1));
/** The colour a score is shown in, by the app's own rule (`scoreColours` in a11yblick.config.ts), judged on the figure as shown. */
const band = (n: number | null) => (n === null ? "none" : Number(one(n)) >= config.scoreColours.good ? "good" : Number(one(n)) >= config.scoreColours.caution ? "caution" : "bad");
const plural = (n: number, word: string) => `${int(n)} ${word}${n === 1 || word === "high" || word === "medium" ? "" : "s"}`;
const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

const NAV: [string, string][] = [
  ["/", "Home"],
  ["/samples/", "Sample reports"],
  ["/proof/", "Proof"],
  ["/trust/", "Can I trust this?"],
  ["/questions/", "Hard questions"],
  ["/technical/", "Technical details"],
  ["/security/", "Security"],
  ["/whats-new/", "What’s new"],
  ["/scanner/", "The scanner"],
];

const W = config.instance.what;
// The band at the top of every page. On the home page the heading is the page's own, so the band goes without it.
const what = (withHeading: boolean) => `<aside class="what" aria-label="What a11yblick is">
<p class="label">What this is</p>
${withHeading ? `<p class="what-h">${esc(W.heading)}</p>` : ""}
<ol class="what-steps">
${W.steps.map((step, i) => `<li><span class="what-n" aria-hidden="true">${i + 1}</span><strong>${esc(step.title)}</strong><span>${esc(step.text)}</span></li>`).join("\n")}
</ol>
<ul class="what-scope">
<li data-kind="yes"><span class="what-mark" aria-hidden="true">✓</span><span><strong>${esc(W.scans)}</strong></span></li>
<li data-kind="no"><span class="what-mark" aria-hidden="true">✕</span><span><strong>${esc(W.doesNot)}.</strong> ${esc(W.instead)} <a href="${NOT_FILES.url}" rel="noopener noreferrer">${esc(NOT_FILES.name)}</a>.</span></li>
</ul>
<p class="what-third"><span class="what-mark" aria-hidden="true">+</span><span><strong>${esc(W.third.title)}.</strong> ${esc(W.third.text)} <a href="${W.third.url}" rel="noopener noreferrer">${esc(W.third.name)}</a></span></p>
<p class="what-noai"><span class="what-mark" aria-hidden="true">⊘</span><span><strong>${esc(W.noAi.title)}.</strong> ${esc(W.noAi.text)}</span></p>
</aside>`;

function page(path: string, title: string, description: string, body: string, under: string = path): string {
  // The name at the left is the way home, so the row leaves "Home" to the folded menu.
  const nav = NAV.map(([href, label]) => `<li${href === "/" ? ' class="home"' : ""}><a href="${href}"${href === under ? (under === path ? ' aria-current="page"' : ' aria-current="true"') : ""}>${label}</a></li>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/archivo-black-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<script src="/theme.js"></script>${path === "/samples/" ? '<script src="/tour.js"></script>' : ""}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="page">
<header class="mast">
<a class="brand" href="/"><svg class="brandmark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="1" y="1" width="6" height="22" fill="currentColor"/><rect x="10" y="10" width="13" height="13" class="brandmark-accent"/></svg>a11yblick</a>
<button type="button" id="menu" class="menubutton" aria-expanded="false" aria-controls="links"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M3 5h18v3H3zm0 6h18v3H3zm0 6h18v3H3z" fill="currentColor"/></svg>Menu</button>
<nav id="links" aria-label="Main"><ul>${nav}<li><a href="${REPO}">GitHub</a></li><li><button type="button" class="themeswitch" id="theme" hidden>Light mode</button></li></ul></nav>
</header>
<main id="main">
${path === "/" ? "" : what(true)}
${body}
</main>
<footer>
<p>Automated checks find some accessibility problems, not all of them. The score counts what two rule engines can test on the pages that were scanned; it is not a statement that a site conforms to WCAG, and a person still has to check what a machine cannot.</p>
<p>a11yblick is open source under the MIT licence. Alfa is by Siteimprove (MIT); axe-core is by Deque (MPL 2.0); the Equal Access Checker is by IBM (Apache 2.0). a11yblick is not affiliated with any of them. This site sets no cookies and loads nothing from anyone else.</p>
</footer>
</div>
</body>
</html>
`;
}

// ------------------------------------------------------------------- pieces

const ENGINES = `
<div class="cols">
<div>
<h3>Alfa</h3>
<p class="label">by Siteimprove · MIT licence · version ${esc(proof.engines.alfa)}</p>
<p>Siteimprove’s own engine, published as open source. Siteimprove says of it: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">Siteimprove’s page on Alfa</a>; <a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">source</a>). a11yblick uses it unmodified. Its rules are named SIA-R1, SIA-R2 and so on, so its findings are recognizable to anyone who has used that product.</p>
<p>It does not run inside the page. It takes a copy of the finished page (the elements, their computed styles, their layout) and reasons about that copy. Its rules follow the W3C’s ACT rules closely. It is strict and broad, and when it cannot decide it says so.</p>
</div>
<div>
<h3>axe-core</h3>
<p class="label">by Deque · MPL 2.0 licence · version ${esc(proof.engines.axe)}</p>
<p>The most widely used accessibility engine there is. It is what runs when a developer opens the accessibility audit in Chrome’s Lighthouse, and it is built into many testing tools.</p>
<p>It runs inside the live page and asks the browser itself what is rendered. Its makers aim for no false alarms, so where it is unsure it reports “incomplete” and leaves the matter to a person.</p>
</div>
</div>`;

const RECONCILE = `
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">What each combination of the two engines’ results becomes</caption>
<thead><tr><th scope="col">Alfa says</th><th scope="col">axe-core says</th><th scope="col">Result</th><th scope="col">The test that holds it</th></tr></thead>
<tbody>
<tr><td>Failed</td><td>Failed</td><td><strong>Failed.</strong> Both engines agree.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">fail + fail = fail, both engines agree<span class="sr-only"> (row 1)</span></a></td></tr>
<tr><td>Failed</td><td>Passed, or has no rule</td><td><strong>Failed.</strong> Labelled “Alfa only”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">a failure outweighs the other engine’s pass (union policy)<span class="sr-only"> (row 2)</span></a></td></tr>
<tr><td>Passed, or has no rule</td><td>Failed</td><td><strong>Failed.</strong> Labelled “axe-core only”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">a failure outweighs the other engine’s pass (union policy)<span class="sr-only"> (row 3)</span></a></td></tr>
<tr><td>Failed</td><td>Cannot tell</td><td><strong>Failed.</strong> Labelled “Alfa failed, axe-core unsure”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">fail + can’t tell = fail, the other engine unsure<span class="sr-only"> (row 4)</span></a></td></tr>
<tr><td>Cannot tell</td><td>Failed</td><td><strong>Failed.</strong> Labelled “axe-core failed, Alfa unsure”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">fail + can’t tell = fail, the other engine unsure<span class="sr-only"> (row 5)</span></a></td></tr>
<tr><td>Cannot tell</td><td>Anything but failed</td><td><strong>Needs review.</strong> Not in the score.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">Alfa can’t tell + axe … = needs review<span class="sr-only"> (row 6)</span></a></td></tr>
<tr><td>Passed</td><td>Cannot tell</td><td><strong>Needs review.</strong> Not in the score.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">Alfa … + axe can’t tell = needs review<span class="sr-only"> (row 7)</span></a></td></tr>
<tr><td>Passed</td><td>Passed</td><td><strong>Passed.</strong></td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">pass + pass = pass, both engines agree<span class="sr-only"> (row 8)</span></a></td></tr>
</tbody>
</table>
</div>`;

const engineTile = (name: string, e: EngineProof) => `
<div><dt>${name}, the engine, graded on the W3C’s test pages</dt><dd class="n">${int(e.correct)} <span>of ${int(e.cases)}</span></dd>
<dd class="t">This grades the engine, not a website. ${name} gave the W3C’s answer on ${pct(e.correct, e.cases)} of the test pages for the ${e.rules} rules it covers. On the rest it was unsure (${e.couldNotTell}), missed a real problem (${e.missed}) or flagged a sound page (${e.falsePositives}). Those are its maker’s to fix; they are why a second engine checks every page.</dd></div>`;

const TILES = `
<dl class="tiles">
<div><dt>W3C test cases</dt><dd class="n">${int(proof.act.run)}</dd><dd class="t">Small test pages published by the W3C, each with the right answer. Both engines are run on them for every release, to see how often each engine is right.</dd></div>
${engineTile("Alfa", proof.act.alfa)}
${engineTile("axe-core", proof.act.axe)}
${proof.act.ibm ? engineTile("IBM Equal Access", proof.act.ibm).replace("Those are its maker’s to fix; they are why a second engine checks every page.", "It is the cross-check: it never makes a test passed or failed.") : ""}
<div><dt>trap pages</dt><dd class="n">${proof.traps.held} <span>of ${proof.traps.total}</span></dd><dd class="t">Pages built to fool a scanner: a firewall’s challenge page, a page that never stops loading, one defect repeated by a template. Each has a written truth the scanner must reach.</dd></div>
<div><dt>real pages, scanned ${proof.recorded.runsEach} times each</dt><dd class="n">${proof.recorded.identical} <span>of ${proof.recorded.pages}</span></dd><dd class="t">Recorded pages from real government sites, replayed. This many gave exactly the same result every time.</dd></div>
<div><dt>automated tests</dt><dd class="n">${int(proof.tests.passed)} <span>of ${int(proof.tests.total)}</span></dd><dd class="t">Including the ones that prove an issue is never reported fixed when its page could not be read.</dd></div>
<div><dt>a11yblick, scanned by itself</dt><dd class="n">${proof.selfScan.failures}</dd><dd class="t">Automated A or AA failures on its own ${proof.selfScan.screens} screens, in both themes. ${proof.selfScan.toReview} results on them need a person’s eye, as on any site.</dd></div>
</dl>`;

const WONT = `
<ul class="list">
<li><strong>Report a fix that did not happen.</strong> An issue is fixed only when a completed scan read its page and no longer found it. If a11yblick’s own tests changed between the two scans, that may be why it is gone, so it is called “no longer reported”, not fixed. If the page failed to load, was blocked or would not settle, the issue stays open.</li>
<li><strong>Score a firewall’s challenge page as the site.</strong></li>
<li><strong>Let a result be quietly changed.</strong> What every scan found on every page is written once to a ledger in which each entry carries a hash of the one before it; the database refuses to alter an entry, and it is kept for seven years. <a href="/technical/#ledger">How the ledger works</a></li>
<li><strong>Change a score silently.</strong> Engine, rule-map and formula versions are recorded on every scan, and a step in the trend caused by them is marked as such.</li>
<li><strong>Call a site compliant.</strong> It reports an automated score. Conformance is a claim only people can make.</li>
<li><strong>Send your pages anywhere.</strong> It runs on your server. Nothing is sent to its authors or to any engine’s maker.</li>
</ul>`;

const shot = (file: string, alt: string, caption: string) => (existsSync(`${ROOT}.github/assets/screens/${file}`) ? `<figure><img src="/screens/${file}" alt="${esc(alt)}" loading="lazy" width="1280" height="800"><figcaption>${caption}</figcaption></figure>` : "");

// -------------------------------------------------------------------- pages

// ------------------------------------------------- the newest of what's new

const inline = (text: string) =>
  esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');

/**
 * The home page's "What's new": the first entries under the changelog's
 * newest "Added", and the day the changelog last changed (git's date for the
 * file; the day of the build where there is no history to ask).
 */
function latest(markdown: string, count: number): { on: string; items: string[] } {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.startsWith("### Added"));
  const items: string[] = [];
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (line.startsWith("#")) break;
    const item = /^- (.+)$/.exec(line);
    if (item) items.push(item[1]!);
    else if (/^\s{2,}\S/.test(line) && items.length) items[items.length - 1] += ` ${line.trim()}`;
    if (items.length > count) break;
  }
  let on = new Date().toISOString().slice(0, 10);
  try {
    const said = execFileSync("git", ["log", "-1", "--format=%cs", "--", "CHANGELOG.md"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(said)) on = said;
  } catch {
    // No git here: the build's own day stands.
  }
  return { on, items: items.slice(0, count) };
}
const news = latest(readFileSync(`${ROOT}CHANGELOG.md`, "utf8"), 3);

const home = page(
  "/",
  "a11yblick: an accessibility scanner for websites, free and open source",
  `${PITCH} ${NOT_FILES.text} ${NOT_FILES.name}. Free, open source, self-hosted.`,
  `
<div class="hero">
<div class="block">
<p class="label"><span>Accessibility scanner for websites</span><span>WCAG 2.1 A/AA</span></p>
<h1>${esc(W.heading)}</h1>
<p class="tagline">${esc(W.tagline)}</p>
<p><strong>${esc(PITCH)}</strong></p>
<p>It runs the engine Siteimprove publishes, and a second one from Deque, on a schedule and on your own server. There is no license fee.</p>
<p><a href="/samples/"><strong>See sample reports</strong></a> · <a href="/trust/">Can I trust it?</a> · <a href="#install">How to install it</a></p>
</div>
<div class="outline" role="group" aria-label="An example: the first score of a real website">
<p class="label">Automated WCAG 2.1 AA score · a real website’s first</p>
<div>
<p class="big" data-band="${band(example.score.score)}">${one(example.score.score)}</p>
<p class="small muted">A government website, on ${exampleDay}. Of ${int(example.score.passed + example.score.failed)} checks, each of one requirement on one web page, ${int(example.score.passed)} passed and ${int(example.score.failed)} failed.</p>
</div>
<div class="alone">
<p class="label">How the two engines make it up</p>
<p><span>Combined, the score<br><small>${int(example.score.passed)} of ${int(example.score.passed + example.score.failed)} checks passed</small></span><strong>${one(example.score.score)}</strong></p>
<p><span>Alfa alone<br><small>${int(example.engines.alfa.passed)} of ${int(example.engines.alfa.passed + example.engines.alfa.failed)} checks passed</small></span><strong>${one(example.engines.alfa.score)}</strong></p>
<p><span>axe-core alone<br><small>${int(example.engines.axe.passed)} of ${int(example.engines.axe.passed + example.engines.axe.failed)} checks passed</small></span><strong>${one(example.engines.axe.score)}</strong></p>
<p class="small muted">Not an average. The two engines test different requirements, so together they settle more checks than either alone. A failure either one finds counts, except where only one reports it, by a rule that has been wrong on the W3C’s own test pages: a person looks at those, and they are not scored.</p>
</div>
<dl>
<div><dt>web pages</dt><dd>${int(example.score.pages)}</dd></div>
</dl>
</div>
</div>

${what(false)}

<div class="note"><span class="tag">Version ${esc(config.instance.version)}</span><p>The current release, running on a first server and monitoring real sites. Version 1.0 was released in December 2026 after that use; it has not yet run unattended for two weeks or been checked against pages judged by a person. <a href="/whats-new/">What’s new</a></p></div>

<section class="plain" aria-labelledby="new-h">
<div class="split">
<div><p class="label">What’s new · <time datetime="${news.on}">${day(news.on)}</time></p><h2 id="new-h" style="font-size:1.75rem">The latest changes</h2></div>
<div>
<ul class="list">
${news.items.map((item) => `<li>${inline(item)}</li>`).join("\n")}
</ul>
<p><a href="/whats-new/"><strong>Everything that has changed</strong></a></p>
</div>
</div>
</section>

<section class="plain" aria-labelledby="ent-h">
<p class="label">Built for scrutiny</p>
<h2 id="ent-h">What a commercial platform sells by the year, on a server you own.</h2>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">What you get with a11yblick</caption>
<thead><tr><th scope="col">What an organization needs</th><th scope="col">In a11yblick</th></tr></thead>
<tbody>
<tr><th scope="row">Whole-site monitoring</th><td>Scheduled crawls of every page, from ten pages to thousands, with quick scans of pages that changed.</td></tr>
<tr><th scope="row">Rule engines</th><td>Two on every page: Alfa, the open-source engine that powers the Siteimprove Accessibility product, and axe-core, the engine inside Google’s Lighthouse.</td></tr>
<tr><th scope="row">A score that means one thing</th><td>WCAG 2.1 A and AA only. No blended index, no best-practice padding.</td></tr>
<tr><th scope="row">Progress over time</th><td>Every score is kept, with the date and the cause of each change.</td></tr>
<tr><th scope="row">Work lists</th><td>Findings grouped by success criterion, marked content or code, with the fix, and a CSV of every page and element.</td></tr>
<tr><th scope="row">Evidence for auditors and counsel</th><td>A hash-chained ledger of every page result, kept seven years, verifiable on demand; a printable record for each site.</td></tr>
<tr><th scope="row">Accounts and oversight</th><td>Invited users, roles, sign-in limits, and an audit log of every change.</td></tr>
<tr><th scope="row">Security</th><td>Red-team and blue-team audits, published with every finding and what was done about it.</td></tr>
<tr><th scope="row">Your data</th><td>On your server. Nothing is sent to a vendor.</td></tr>
<tr><th scope="row">Price</th><td>Free. MIT-licensed source. The cost is a small server.</td></tr>
</tbody>
</table>
</div>
<p style="margin-top:1rem">What it leaves out, on purpose: the SEO, spelling and marketing modules that commercial suites bundle, and a support contract. It measures accessibility against WCAG 2.1 A and AA, and nothing else. No automated tool, at any price, tests all of WCAG; what a machine cannot settle is listed for a person to review.</p>
</section>

<section class="plain" aria-labelledby="what-h">
<p class="label">What it does</p>
<h2 id="what-h">One job: find what is broken, on which page, and say how to fix it.</h2>
<div class="cols">
<div><h3>Scans whole sites</h3><p>From the sitemap, or by following links. Full scans on a schedule, quick ones for pages that changed, and a single page on demand. Ten pages or two thousand.</p></div>
<div><h3>Checks a fix at once</h3><p>Beside every issue and every page is a Scan again button. It reads just those pages; what is fixed is marked fixed, and the score moves with it and is kept in the site’s record.</p></div>
<div><h3>Groups what it finds</h3><p>One defect in a template is one issue, not four hundred. Issues are listed under the WCAG success criterion they fail, each with the exact address of the pages it is on; click through to every element.</p></div>
<div><h3>Says whose it is</h3><p>Each issue is marked likely content (an editor can fix it) or likely code (a developer must), with what is wrong and how to fix it in plain words.</p></div>
<div><h3>Downloads as CSV</h3><p>One file for a site or for all of them: the success criterion, the page address, the element, the fix. Rows stand on their own, for people and for coding assistants.</p></div>
<div><h3>Keeps people in charge</h3><p>What neither engine can settle waits under Needs review. A reviewer’s verdict is recorded with a name and a reason, and never passes as a measurement.</p></div>
<div><h3>Stays private</h3><p>Your own server, sign-in required, accounts by invitation. No public sign-up, no tracking, and the scanner’s only way out is a proxy that refuses private addresses.</p></div>
</div>
${shot("overview.png", "A site’s overview in a11yblick: a large score of 79.3 in amber, the score over time, counts of results needing review and pages in the score, and the scan controls.", "A site’s overview. The score is a number, set large, with what it is made of written underneath.")}
</section>

<section aria-labelledby="engines-h">
<p class="label">Two engines</p>
<h2 id="engines-h">Every page is tested twice, by checkers built by different teams.</h2>
<p class="lede">Neither is a11yblick’s own. Both are open source, and anyone can read exactly what each rule does.</p>
${ENGINES}
<div class="split" style="margin-top:3rem">
<div><h3>One score, not two</h3></div>
<div>
<p>a11yblick reconciles the two engines’ results element by element and scores the result once. A failure from either engine counts, and every issue says which engine found it. One more test is a11yblick’s own: an image whose description is only its file name fails 1.1.1, as the W3C’s technique F30 says it should. What each engine reports alone is shown beside the score, never in its place: they test different sets of rules, so the higher figure would only mean that engine looked at less.</p>
<p><strong>Then a third engine checks the other two.</strong> IBM’s Equal Access Checker tests the same page after the score is settled. It cannot change the score. Its own figure, and how often it agrees, are shown beside it, and what only it reports goes to a person.</p>
<p><a href="/trust/#engines">Why they disagree, and exactly how they are reconciled</a></p>
</div>
</div>
${shot("issues.png", "The Issues screen: issues grouped under WCAG success criteria such as 1.1.1 Non-text Content, each with the address of the page it is on, its pages, elements, which engine found it and a Scan again button.", "Issues, grouped under the success criterion they fail, each with the page it is on, which engine found it, and a button to scan it again once it is fixed.")}
</section>

<section aria-labelledby="proof-h">
<p class="label">Can I trust this?</p>
<h2 id="proof-h">Built to be checked.</h2>
<p class="lede">These numbers are written by the test suite when it runs, not typed into this page.</p>
<div class="counted"><p class="label" style="margin:0">Every number below was counted on</p><p class="when">${day(proof.countedOn)}</p></div>
${TILES}
<div class="actions"><a class="button" href="/trust/">The whole case</a><a class="button ghost" href="/samples/?tour=start">Take the guided tour of a sample report</a></div>
</section>

<section aria-labelledby="wont-h">
<div class="split">
<div><p class="label">Promises</p><h2 id="wont-h">What it will not do</h2></div>
<div>${WONT}</div>
</div>
</section>

<section id="install" aria-labelledby="run-h">
<div class="split">
<div><p class="label">Run it</p><h2 id="run-h">Your server, one command to update.</h2></div>
<div>
<p>a11yblick runs with Docker Compose on any Linux server with Docker Engine 27.1 or later. A machine with 4 GB of memory and 2 CPUs is enough for about ten sites.</p>
<pre tabindex="0">git clone ${REPO}.git
cd a11yblick
cp deploy/.env.example deploy/.env    # set your address
./rebuild.sh</pre>
<p>The first start prints a one-time link for creating the admin account. The app answers on port ${config.ports.web.host} of the server itself; Caddy (included) or your own Nginx puts it on the web with a certificate.</p>
<div class="actions"><a class="button" href="${src("docs/install.md")}">Install guide</a><a class="button ghost" href="${REPO}">Source on GitHub</a></div>
</div>
</div>
</section>

<section aria-labelledby="one-h">
<div class="split">
<div><p class="label">One page</p><h2 id="one-h">Check a single page</h2></div>
<div>
<p>From a clone of the repository, one command tests one page with both engines and prints what each found:</p>
<pre tabindex="0">node packages/cli/src/main.ts scan https://example.org/</pre>
<p>Inside an instance, “Check a page” does the same from the browser for any page of a site you monitor. A public checker on this site, where anyone can paste an address, is planned and not built yet: it has to run a real browser for strangers, and that deserves its own server and its own limits.</p>
</div>
</div>
</section>
`,
);

// What does not score 100: the app's Proof page, from the same file.
interface Tally { score: number | null; passed: number; failed: number }
type Trio = Record<"combined" | "alfa" | "axe", Tally>;
interface Trap { trap: string; page: string; title: string; plain: string; fix: string | null; live: boolean; status: string; scores: Trio | null; repaired: Trio; fails: { id: string; title: string; level: string }[]; found: { snippet: string; by: string[] }[] }
const shown = JSON.parse(readFileSync(`${ROOT}rule-map/traps.json`, "utf8")) as { countedOn: string; engines: { alfa: string; axe: string }; traps: Trap[]; composite: { pages: number; broken: Trio; repaired: Trio } };
const WHO = [["alfa", "Alfa", "Siteimprove"], ["axe", "axe-core", "Deque"]] as const;
const FLYER = "27-flyer-no-description"; // the commonest real one, so it comes first
const faulty = shown.traps.filter((t) => t.fails.length).sort((a, b) => Number(b.trap === FLYER) - Number(a.trap === FLYER));
const unscored = shown.traps.filter((t) => !t.scores);
// No test failed, and something waits for a person: never 100.
const waiting = shown.traps.filter((t) => t.scores && !t.fails.length && t.scores.combined.score! < 100);
const flyer = faulty[0]!;
const figure = (n: number | null) => `<span class="fig" data-band="${band(n)}">${one(n)}</span>`;
const failsOf = (t: Trap) => t.fails.map((c) => `${c.id} ${esc(c.title)} (level ${c.level})`).join("; ");
const live = (t: Trap, name = t.page) => `/examples/${t.trap}/${name}.html`;
const named = (t: Trap) => `<span class="sr-only">: ${esc(t.title)}</span>`;
const wave = (t: Trap) => (t.live ? `<p><a class="button ghost" href="https://wave.webaim.org/report#/${SITE}${live(t)}" rel="noopener noreferrer">Not convinced? Cross-check with WebAIM${named(t)}</a></p>` : "");
const reportedBy = (by: string[]) => (by.length === 0 ? "a11yblick’s own check; neither engine" : by.length === 2 ? "both engines" : by[0] === "alfa" ? "Alfa only" : "axe-core only");
const card = (t: Trap, rest: string) => `<li class="trap"><img src="/trap-pages/${t.trap}-${t.page}.png" width="560" height="300" alt="" loading="lazy">
<div><h3>${esc(t.title)}</h3><p>${esc(t.plain)}</p>${t.fix ? `<p><strong>What to fix:</strong> ${esc(t.fix)}</p>` : ""}${rest}</div></li>`;
const pooled = (name: string, who: keyof Trio, last = false) => {
  const { broken, repaired } = shown.composite;
  const cells = (t: Tally) => `<td>${t.failed} of ${t.passed + t.failed}</td><td>${figure(t.score)}</td>`;
  return `<tr${last ? ' class="total"' : ""}><th scope="row">${name}</th>${cells(broken[who])}${cells(repaired[who])}</tr>`;
};
const proofPage = page(
  "/proof/",
  "Proof: what does not score 100 · a11yblick",
  "Pages broken on purpose, what each checker made of them, what to fix, and a way to cross-check every one with a checker a11yblick has no part in.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">a11yblick · Proof</p>
<h1 class="display">A 100 is earned.<br><span class="accent">Here is what doesn’t earn it.</span></h1>
<p class="lede" style="margin-top:1.5rem">If every site scored 100, you would be right to ask whether the scanner can find anything. So here are pages we broke on purpose, what it made of each, and a way to check them without us.</p>
</div>

<section aria-labelledby="how-h">
<div class="split">
<div><p class="label">One page, worked out</p><h2 id="how-h">How a page is scored</h2></div>
<div>
<p>Take the first page below, ${esc(flyer.title.charAt(0).toLowerCase() + flyer.title.slice(1))}. ${flyer.scores!.combined.passed + flyer.scores!.combined.failed} WCAG 2.1 A and AA requirements could be tested on it. It passed ${flyer.scores!.combined.passed} and failed ${flyer.scores!.combined.failed}.</p>
<p class="sum"><span class="sr-only">The sum: </span>${flyer.scores!.combined.passed} ÷ ${flyer.scores!.combined.passed + flyer.scores!.combined.failed} = ${figure(flyer.scores!.combined.score)}</p>
<p>That is the whole formula. A site’s score is the same sum over all its pages: every test passed, divided by every test settled. Nothing is weighted, and nobody can adjust it by hand.</p>
<p>These are very small pages, so one fault costs a lot and the score still looks high. What matters here is that no page with a planted A or AA fault reaches 100.</p>
</div>
</div>
</section>

<section aria-labelledby="all-h">
<p class="label">All together</p>
<h2 id="all-h">${shown.composite.pages} broken pages, scored as one site</h2>
<p>Each has at least one fault that breaks WCAG 2.1 level A or AA. Each also has a repaired copy: the same page with the fault put right.</p>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen"><table>
<caption class="sr-only">The broken pages and their repaired copies, by checker</caption>
<thead><tr><th scope="col">Tested by</th><th scope="col">Tests failed, broken</th><th scope="col">Score, broken</th><th scope="col">Tests failed, repaired</th><th scope="col">Score, repaired</th></tr></thead>
<tbody>
${WHO.map(([who, name, maker]) => pooled(`${name} alone <span class="muted">by ${maker}</span>`, who)).join("\n")}
${pooled("Combined: the score", "combined", true)}
</tbody></table></div>
</section>

<section aria-labelledby="each-h">
<p class="label">Page by page</p>
<h2 id="each-h">What is wrong, and what to fix</h2>
<p>The red outline is added to the picture to show where the fault is. The pages are plain because they are made for testing.</p>
<p><strong>Not convinced?</strong> The button under most of them opens the same page in WAVE, a free checker by WebAIM, which we have no part in. WAVE has a score of its own, out of 10 and worked out differently, so compare the faults and not the numbers. No checker tests everything: WAVE can miss a fault that is here, or raise a point we do not count. Then try the repaired copy.</p>
<ul class="traps">
${faulty
  .map((t) =>
    card(
      t,
      `<p class="small"><strong>Fails:</strong> ${failsOf(t)}</p>
<dl class="trap-scores">${WHO.map(([who, name]) => `<div><dt>${name}</dt><dd>${figure(t.scores![who].score)}</dd></div>`).join("")}<div><dt>Combined</dt><dd>${figure(t.scores!.combined.score)}</dd></div><div><dt>Repaired copy</dt><dd>${figure(t.repaired.combined.score)}</dd></div></dl>
${wave(t)}
<details class="small"><summary>The code at fault${named(t)}</summary>${t.found.map((f) => `<p><code>${esc(f.snippet)}</code><br>Reported by ${reportedBy(f.by)}</p>`).join("")}</details>
<p class="small">${t.live ? `<a href="${live(t)}">Open the broken page${named(t)}</a> · <a href="${live(t, "twin")}">Open the repaired copy${named(t)}</a> · ` : ""}<a href="${src(`corpus/traps/pages/${t.trap}/${t.page}.html`)}">Its code${named(t)}</a></p>`,
    ),
  )
  .join("\n")}
</ul>
</section>

<section aria-labelledby="none-h">
<p class="label">Not read, not scored</p>
<h2 id="none-h">Pages that get no score at all</h2>
<p>A page that could not be read properly is never given a number, good or bad.</p>
<ul class="traps">
${unscored.map((t) => card(t, `<p><strong>No score.</strong> ${t.status === "blocked" ? "Blocked: the real page was never seen." : "Unstable: the page never settled."}</p><p class="small"><a href="${src(`corpus/traps/pages/${t.trap}/${t.page}.html`)}">Its code${named(t)}</a></p>`)).join("\n")}
</ul>
</section>

<section aria-labelledby="ok-h">
<p class="label">The limits</p>
<h2 id="ok-h">Nothing failed, and still not 100</h2>
<p>100 is kept for a page with nothing left to do. Some things no machine can settle, so they are put on a list for a person. They are not counted as passed or as failed. Until a person has settled every one, the page stops at 99.9. Even a 100 is not a statement that a page conforms to WCAG: much of the standard can only be tested by a person using the page.</p>
<ul class="traps">
${waiting.map((t) => card(t, `<p><strong>Score:</strong> ${figure(t.scores!.combined.score)}</p>${wave(t)}<p class="small"><a href="${src(`corpus/traps/pages/${t.trap}/${t.page}.html`)}">Its code${named(t)}</a></p>`)).join("\n")}
</ul>
</section>

<section aria-labelledby="self-h">
<p class="label">Without us</p>
<h2 id="self-h">Check it yourself</h2>
<ul class="list">
<li><strong>The engines are not ours.</strong> Alfa ${esc(shown.engines.alfa)} is Siteimprove’s and axe-core ${esc(shown.engines.axe)} is Deque’s. Both are open source and used unmodified. Run either on any page here and compare. One scored test is ours, and it can only lower a score: an image described by nothing but its file name, which the W3C lists as a failure (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F30">technique F30</a>).</li>
<li><strong>A third engine already checks us.</strong> IBM’s <a href="https://www.ibm.com/able/toolkit/tools/">Equal Access Checker</a> tests every page after the other two. It cannot turn a failed test into a passed one. What only it reports goes to a person, and holds the page below 100 until that is settled. IBM gives it away as a browser extension, so you can run it on the same page.</li>
<li><strong>Ask a fourth.</strong> <a href="https://wave.webaim.org/">WAVE</a>, from WebAIM, is free, has an engine of its own and has no part in a11yblick.</li>
<li><strong>These figures cannot drift.</strong> Every release scans these pages again. If a fault is missed, or a figure here differs from the new run, the release’s tests fail.</li>
<li><strong>We did not write every test.</strong> Both engines are also run on test pages published by the W3C, which writes WCAG. Those results, misses included, are on <a href="/trust/">Can I trust this?</a></li>
</ul>
<p class="small muted">Last changed ${day(shown.countedOn)}. These pages show that the scanner finds the faults planted in them. They do not show that it finds every fault a page can have: no automated tool does.</p>
</section>
`,
);

const trust = page(
  "/trust/",
  "Can I trust this? · a11yblick",
  "How a11yblick's score is made, what Alfa and axe-core each are, why they disagree, how they are reconciled, and what the test suite measured.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">a11yblick · Automated WCAG 2.1 AA score</p>
<h1 class="display">Don’t take the score on trust.<br><span class="accent">Check it.</span></h1>
<p class="lede" style="margin-top:1.5rem">Every number on this page is written by the test suite when it runs. The method is published, the code is open, and the two engines doing the testing are not ours. One extra test is, and it can only lower a score: an image described by nothing but its file name.</p>
</div>

<div class="counted"><p class="label" style="margin:0">Every number below was counted on</p><p class="when">${day(proof.countedOn)}</p></div>
${TILES}
<p class="small muted" style="margin-top:1.5rem">The two engines’ rows are why both are used: each is right most of the time, each misses things, and they miss different things. Inside a running instance, this page also shows that instance’s own counts, read as you look at them.</p>

<section aria-labelledby="one-h">
<div class="split">
<div><p class="label">What it measures</p><h2 id="one-h">One number, and what it is made of</h2></div>
<div>
<p class="lede">The Automated WCAG 2.1 AA score is the share of checks that passed, out of 100.</p>
<p>A check is one WCAG 2.1 level A or AA success criterion on one scanned page. It passes or it fails. Best practices, AAA criteria and criteria new in WCAG 2.2 are recorded, and shown only for a site whose settings ask for them; they cannot move the number. 100 is shown only when nothing is left to do: every page was read, no test failed, and nothing waits for a person to check. Until then, the most a site can show is 99.9.</p>
<p>It is not a statement that a site conforms to WCAG. A machine can settle only part of the standard. Whether alternative text is meaningful, whether the page works by keyboard, whether captions are accurate: a person has to check those, and every site’s overview lists the criteria no automated check covers.</p>
</div>
</div>
</section>

<section id="engines" aria-labelledby="engines-h">
<p class="label">The two engines</p>
<h2 id="engines-h">Two checkers, built by different teams</h2>
<p class="lede">Every page is tested twice, by Alfa and by axe-core. Both are open source, and anyone can read exactly what each rule does.</p>
${ENGINES}
<div class="split" style="margin-top:3rem">
<div><h3>Why they give different opinions</h3></div>
<div>
<ul class="list">
<li><strong>They do not test the same things.</strong> Each has rules the other lacks. A failure only one of them has a rule for is found by one engine, and that is not a disagreement.</li>
<li><strong>They look at different things.</strong> Alfa reasons from a copy of the page; axe-core asks the live browser. Text over a background image, or an element hidden in an unusual way, can look different to each.</li>
<li><strong>They draw lines in different places.</strong> Which elements a rule applies to, and which criterion a failure belongs to, are decisions each team made separately.</li>
<li><strong>They give up at different points.</strong> Where one says “failed”, the other may say “I cannot tell”.</li>
</ul>
<p>Two honest tools disagreeing is information. It is where a page is unusual, and where a single tool would have been wrong without anyone knowing.</p>
</div>
</div>
<div class="split" id="third">
<div><h3>A third engine checks the other two</h3><p class="small muted">It never scores.</p></div>
<div>
<p>When a page’s score is settled, IBM’s <a href="https://github.com/IBMa/equal-access">Equal Access Checker</a> tests the same page. It is a different team’s work, with rules of its own, and it is used unmodified. One of its rules is switched off: it looks for a visible outline on whatever the keyboard has reached, it can only pass a page or ask a person to look, never fail it, and it is very slow on large style sheets.</p>
<ul class="list">
<li><strong>It cannot change a score, up or down.</strong> A test compares a page scanned with it and without it: the score and every finding must be the same.</li>
<li><strong>Its answer is shown beside the score,</strong> with how often the two agree and where they differ, whichever way that comes out.</li>
<li><strong>What only it reports goes to a person,</strong> under Needs review. It is not dropped and it is not counted.</li>
<li><strong>Why it does not count.</strong> Adding an engine to the score would move every score on the day it was added, with nothing on the websites having changed. Kept apart, it is a check on the score instead of a part of it.</li>
</ul>
<p class="small muted">Three engines agreeing is stronger evidence than two. It is not proof: no automated tool can test all of WCAG, and all three can miss the same thing.</p>
</div>
</div>
<div class="split">
<div><h3>How a11yblick reconciles them</h3><p class="small muted">Element by element, before anything is counted.</p></div>
<div>
${RECONCILE}
<p style="margin-top:1.25rem">The rule is: <strong>a failure from either engine counts.</strong> A monitor should lean toward finding problems, and every failure only one engine found says so on the issue, with each engine’s own rule name.</p>
<p><strong>One safeguard keeps that honest.</strong> Every engine rule is first run against the W3C’s own test cases, which say what the right answer is. A rule that reports a failure where the W3C says “passed” is marked low-trust, and from then on a failure it alone reports goes to Needs review instead of the score. Right now ${proof.act.lowTrustRules} ${proof.act.lowTrustRules === 1 ? "rule is" : "rules are"} held back this way.</p>
<p><strong>Where the W3C passes what an engine fails, the W3C decides.</strong> It is a short list, and <a href="/technical/#exceptions">every case is published with its reason</a>. It never applies when the other engine fails the element too.</p>
<p><strong>A site has one score: the combined one.</strong> What each engine reports by itself is shown beside it, and so is how many of the failed checks each engine found. Read those figures with care: the engines test different sets of rules, so “Alfa 81, axe-core 88” would not mean axe-core thinks better of the site; it would mean it looked at less. The combined score counts every failure either engine finds, over every check either could settle, so it can sit above or below either engine’s own figure.</p>
</div>
</div>
${shot("trust.png", "The “Can I trust this?” page inside a11yblick, with counts read from the running instance.", "Inside an instance, the same page counts that instance’s own pages, checks and disagreements while you look at it.")}
</section>

<section aria-labelledby="wont-h">
<div class="split">
<div><p class="label">Promises</p><h2 id="wont-h">What it will not do</h2></div>
<div>${WONT}
<p>Each of these is held by a test that fails if the promise is broken. <a href="${src("docs/design.md")}">The design document</a> says how; <a href="${REPO}/tree/${config.instance.sourceBranch}/corpus">the test pages and their expected results</a> are in the repository.</p></div>
</div>
</section>
`,
);

const scanner = page(
  "/scanner/",
  "The a11yblick scanner · a11yblick",
  "What the a11yblick scanner is, why it visited your site, and how to slow it down or keep it out.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">For site owners</p>
<h1 class="display">You found a11yblick in your logs.</h1>
<p class="lede" style="margin-top:1.5rem">a11yblick is open-source software that checks web pages for accessibility problems. Someone who runs their own copy asked it to check your site, most often the people who maintain the site.</p>
</div>
<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">What it does on your site</h2></div>
<div>
<ul class="list">
<li>It loads pages in a real browser, one site at a time and a few pages at once, the way a visitor would, and reads them. It submits no forms and signs in nowhere.</li>
<li>It identifies itself: its user agent names a11yblick and links to this page.</li>
<li>It reads <code>robots.txt</code> first and obeys it, including <code>Crawl-delay</code>. If <code>robots.txt</code> cannot be read, it does not crawl.</li>
<li>It comes from the server of whoever runs that copy. There is no central a11yblick service, and its authors do not see what any copy scans.</li>
</ul>
</div>
</div>
<div class="split">
<div><h2 style="font-size:1.75rem">To slow it down or keep it out</h2></div>
<div>
<p>Add a rule for it to your <code>robots.txt</code>:</p>
<pre tabindex="0">User-agent: a11yblick
Crawl-delay: 5

# or, to keep it out entirely
User-agent: a11yblick
Disallow: /</pre>
<p>If a copy ignores this, that is a bug: please <a href="${REPO}/issues">report it</a>. To find who is scanning, look at the address the requests come from; that server belongs to them.</p>
</div>
</div>
</section>
`,
);

// --------------------------------------------------------------- what's new

/** CHANGELOG.md as HTML: headings, lists, bold, code and links are all it uses. */
function changelog(markdown: string): string {
  const out: string[] = [];
  let list = false;
  const close = () => {
    if (list) out.push("</ul>");
    list = false;
  };
  // Nothing waiting for the next release: no empty "Unreleased" heading.
  for (const line of markdown.replace(/^## \[Unreleased\]\n+(?=## )/m, "").split("\n").slice(1)) {
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    const item = /^- (.+)$/.exec(line);
    if (heading) {
      close();
      const level = heading[1]!.length;
      // A release: "[0.1.0] - 2026-12-20" reads "Version 0.1.0, December 20, 2026".
      const release = /^\[(\d[^\]]*)\] - (\d{4}-\d{2}-\d{2})$/.exec(heading[2]!);
      out.push(`<h${level}>${release ? `Version ${esc(release[1]!)}, ${day(release[2]!)}` : inline(heading[2]!.replace(/^\[(.+)\]$/, "$1"))}</h${level}>`);
    } else if (item) {
      if (!list) out.push("<ul>");
      list = true;
      out.push(`<li>${inline(item[1]!)}</li>`);
    } else if (/^\s{2,}\S/.test(line) && list) out[out.length - 1] = out[out.length - 1]!.replace(/<\/li>$/, ` ${inline(line.trim())}</li>`);
    else if (line.trim()) {
      close();
      out.push(`<p>${inline(line.trim())}</p>`);
    }
  }
  close();
  return out.join("\n");
}

// -------------------------------------------------------------- sample reports

const foundBy = (who: string) => ({ both: "Alfa and axe-core", alfa: "Alfa", axe: "axe-core", mixed: "Alfa or axe-core, by page" })[who] ?? who;
const TW = 'class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen"';

const samples = page(
  "/samples/",
  "Sample reports · a11yblick",
  "What a11yblick produces, shown on a real scan of an invented library site with accessibility faults planted in it.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">What you get</p>
<h1 class="display">Sample reports</h1>
<p class="lede" style="margin-top:1.5rem">Everything below came out of a11yblick, from one scan of <strong>${esc(sample.site.name)}</strong>: an invented site of ${sample.score.pages} pages with accessibility faults planted in it, used to test the scanner. Nothing here is mocked up or typed. Made on ${day(sample.madeOn)}.</p>
<p>This site does not scan pages for you. a11yblick runs on your own server; <a href="/#install">installing it</a> takes about fifteen minutes.</p>
<div class="actions"><button type="button" class="button" id="tour-start" hidden>Show me around</button></div>
</div>

<section class="plain" aria-labelledby="guide-h">
<p class="label">New to this? Read these six lines first</p>
<h2 id="guide-h" style="font-size:1.75rem">What you are looking at</h2>
<ol id="tour-stops" class="list">
<li data-stop="score"><strong>Start with the score.</strong> <span>One number out of 100: the share of automated WCAG 2.1 A and AA checks that passed. Higher is better. 100 means every page was read, no check failed, and nothing is left waiting for a person. It does not mean that a person has tested the whole site.</span></li>
<li data-stop="engines"><strong>Two engines, one score.</strong> <span>Every page is tested twice, by Alfa (the engine behind Siteimprove’s product) and by axe-core (the engine inside Google’s Lighthouse). The top row is the site’s score. The other two rows show what each engine would say alone, so anyone can compare.</span></li>
<li data-stop="findings"><strong>What is wrong, and where it comes from.</strong> <span>Each heading is a rule in WCAG. Each row under it is one problem, how many pages it is on, and whether an editor or a developer has to fix it. One mistake in a shared template counts as one problem, not hundreds.</span></li>
<li data-stop="pages"><strong>Every page, by address.</strong> <span>The full list of pages that were scanned, and what was found on each. A page that could not be read is listed with the reason and is never counted as passing.</span></li>
<li data-stop="csv"><strong>The work list.</strong> <span>The same findings as a spreadsheet, one row for each element on each page, with how to fix it. This is the file to hand to whoever does the fixing.</span></li>
<li data-stop="ledger"><strong>The record that cannot be quietly changed.</strong> <span>Every result is written to a ledger the moment it is produced. Each entry carries a fingerprint of itself and of the entry before it, so altering or removing one breaks the chain and a check shows it. This is what an auditor or a lawyer can rely on.</span></li>
</ol>
</section>

<section class="plain" aria-labelledby="s-score">
<div class="split">
<div><p class="label">1 · The score</p><h2 id="s-score" style="font-size:1.75rem">One number, and what it is made of</h2></div>
<div>
<div class="outline" data-tour="score" style="padding:1.5rem"><p class="label">Automated WCAG 2.1 AA score</p><p class="big" data-band="${band(sample.score.score)}">${one(sample.score.score)}</p><p>${int(sample.score.passed + sample.score.failed)} checks of a success criterion on a page: ${int(sample.score.passed)} passed, ${int(sample.score.failed)} failed, on ${sample.score.pages} pages. ${int(sample.score.needsReview)} more could not be settled by a machine and wait for a person.</p></div>
</div>
</div>
<div ${TW} data-tour="engines" style="margin-top:1.5rem">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">The combined score, and what each engine reports alone</caption>
<thead><tr><th scope="col">Measured by</th><th scope="col">Score</th><th scope="col">Checks</th><th scope="col">Passed</th><th scope="col">Failed</th></tr></thead>
<tbody>
<tr class="go"><th scope="row"><a href="#s-find">Combined: the site’s score</a></th><td><strong>${one(sample.score.score)}</strong></td><td>${int(sample.score.passed + sample.score.failed)}</td><td>${int(sample.score.passed)}</td><td>${int(sample.score.failed)}</td></tr>
<tr class="go"><th scope="row"><a href="/samples/alfa/">Alfa alone (Siteimprove’s engine)</a></th><td>${one(sample.engines.alfa.score)}</td><td>${int(sample.engines.alfa.passed + sample.engines.alfa.failed)}</td><td>${int(sample.engines.alfa.passed)}</td><td>${int(sample.engines.alfa.failed)}</td></tr>
<tr class="go"><th scope="row"><a href="/samples/axe-core/">axe-core alone (Deque’s engine)</a></th><td>${one(sample.engines.axe.score)}</td><td>${int(sample.engines.axe.passed + sample.engines.axe.failed)}</td><td>${int(sample.engines.axe.passed)}</td><td>${int(sample.engines.axe.failed)}</td></tr>
</tbody>
</table>
</div>
<p style="margin-top:1rem">${notAverage}</p>
</section>

<section class="plain" aria-labelledby="s-find">
<p class="label">2 · The findings</p>
<h2 id="s-find" tabindex="-1" style="font-size:1.75rem">Open issues, under the success criterion each one fails</h2>
<p class="lede" style="margin-top:0.75rem">${sample.findings.total} open issues. Each row opens to the WCAG 2.1 rule it breaks, what each engine says, what is wrong, how to fix it, and every page and element it is on.${listedTwice ? ` ${listedTwice === 1 ? "One issue fails" : `${listedTwice} issues fail`} more than one success criterion and ${listedTwice === 1 ? "is" : "are"} listed under each, so the rows below number ${sample.findings.total + listedTwice}.` : ""}</p>
${sample.findings.groups
  .map(
    (g, n) => `<div${n === 0 ? ' data-tour="findings"' : ""}><h3 style="margin-top:2rem">${g.criterion && g.understanding ? `<a href="${esc(g.understanding)}">WCAG 2.1 · ${esc(g.criterion)} ${esc(g.title)}</a>` : esc(g.title)}${g.level ? ` <span style="font-weight:400;color:var(--muted)">· Level ${esc(g.level)}</span>` : ' <span style="font-weight:400;color:var(--muted)">· reported, not scored</span>'}</h3>
<div ${TW}>
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">${g.issues.length} ${g.issues.length === 1 ? "issue" : "issues"} on ${g.pages} ${g.pages === 1 ? "page" : "pages"}</caption>
<thead><tr><th scope="col">Finding</th><th scope="col">Found by</th><th scope="col">Whose</th><th scope="col">Pages</th><th scope="col">Elements</th></tr></thead>
<tbody>
${g.issues.map((i) => `<tr class="go"><th scope="row"><a href="/samples/${i.slug}/">${esc(i.title)}</a></th><td>${esc(foundBy(i.foundBy))}</td><td>${esc(i.owner ?? "")}</td><td>${i.pages}</td><td>${i.elements}</td></tr>`).join("\n")}
</tbody>
</table>
</div></div>`,
  )
  .join("\n")}
</section>

<section class="plain" aria-labelledby="s-pages">
<p class="label">3 · The pages</p>
<h2 id="s-pages" style="font-size:1.75rem">Every page, with its address and result</h2>
<div ${TW} data-tour="pages" style="margin-top:1.25rem">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">${sample.pages.length} pages, each at its latest result</caption>
<thead><tr><th scope="col">Address</th><th scope="col">Status</th><th scope="col">Criteria failing</th><th scope="col">Open issues</th><th scope="col">Needs review</th></tr></thead>
<tbody>
${sample.pages.map((p) => `<tr class="go"><th scope="row" style="font-weight:400;overflow-wrap:anywhere"><a href="/samples/${p.slug}/"><code>${esc(p.url)}</code></a></th><td>${esc(p.status ?? "not scanned")}</td><td>${p.failedCriteria}</td><td>${p.openIssues}</td><td>${p.needsReview}</td></tr>`).join("\n")}
</tbody>
</table>
</div>
<p style="margin-top:1rem">A page that fails to load, is blocked, or is a firewall’s challenge page is listed with the reason and never scored.</p>
</section>

<section class="plain" aria-labelledby="s-csv">
<div class="split" data-tour="csv">
<div><p class="label">4 · The spreadsheet</p><h2 id="s-csv" style="font-size:1.75rem">The full report, as CSV</h2></div>
<div>
<p>One row for each element on each page: the page’s address, the success criteria, what is wrong, how to fix it, whose it is to fix, the element, which engine found it, and when it was first seen. This is the file for whoever does the fixing.</p>
<p><a href="/samples/${esc(sample.csv.file)}" download><strong>Download the sample report</strong></a> (CSV, ${int(sample.csv.rows)} rows)</p>
</div>
</div>
</section>

<section class="plain" aria-labelledby="s-ledger">
<p class="label">5 · The record</p>
<h2 id="s-ledger" style="font-size:1.75rem">The ledger entry for one page, as written</h2>
<p class="lede" style="margin-top:0.75rem">Every page of every scan writes one entry like this, and every scan writes one when it ends. This scan wrote ${sample.ledger.entries}; the chain ${sample.ledger.ok ? "verified" : "did not verify"}. <a href="/technical/#ledger">How the ledger works</a></p>
${[sample.ledger.page, sample.ledger.scan]
  .filter((e): e is NonNullable<typeof e> => !!e)
  .map(
    (e, i) => `<div${i === 0 ? ' data-tour="ledger"' : ""}><h3 style="margin-top:2rem">${i === 0 && sample.ledger.page ? "A page’s result" : "The scan’s end, with the score it settled"} (entry ${e.seq})</h3>
<p style="overflow-wrap:anywhere">Hash: <code>${esc(e.hash)}</code><br>Hash of the entry before: <code>${esc(e.prevHash)}</code></p>
<pre tabindex="0"${i === 0 ? ' style="max-height:22rem;overflow:auto"' : ""}>${esc(JSON.stringify(e.entry, null, 2))}</pre></div>`,
  )
  .join("\n")}
<p style="margin-top:1rem">In a page’s entry, <code>criteria</code> gives each success criterion’s outcome (P passed, F failed, ? needs review), and <code>engines</code> gives, for each criterion, Alfa’s outcome and the elements it failed, then axe-core’s.</p>
</section>

<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">Run it on your own sites</h2></div>
<div>
<p class="lede">a11yblick is free, open source, and runs on a server you control.</p>
<div class="actions"><a class="button" href="/#install">How to install it</a> <a class="button ghost" href="${REPO}">Source on GitHub</a></div>
</div>
</div>
</section>
`,
);

// ---------------------------------------------------------- technical details

const technical = page(
  "/technical/",
  "Technical details · a11yblick",
  "What the a11yblick score is, how a page is scanned, how the software is built and the gates every release must pass.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">How it works</p>
<h1 class="display">Technical details</h1>
<p class="lede" style="margin-top:1.5rem">What the score is, how a page is scanned, how the software is built, and what every release has to pass before it ships.</p>
</div>
<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">The score</h2></div>
<div>
<p>One score for a site: the Automated WCAG 2.1 AA score. Each scanned page is tested against each WCAG 2.1 level A and AA success criterion that a machine can test. A page either passes a criterion or fails it. The score is the share of those checks that passed, out of 100, pooled over every scanned page.</p>
<p>100 means nothing is left to do: every page was read, no test failed, and nothing waits for a person to check. While even one of those remains, the score shows 99.9 at most. Only WCAG 2.1 A and AA failures can move it: best practices, AAA criteria and criteria new in WCAG 2.2 are recorded, shown only for a site whose settings ask for them, and left out.</p>
<p>It is not a statement that a site conforms to WCAG. A machine can settle only part of the standard.</p>
</div>
</div>
</section>
<section class="plain">
<h2 style="font-size:1.75rem">The engines</h2>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen" style="margin-top:1.25rem">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">The rule engines run on every page</caption>
<thead><tr><th scope="col">Engine</th><th scope="col">By</th><th scope="col">Licence</th><th scope="col">Version</th><th scope="col">How it tests</th></tr></thead>
<tbody>
<tr><th scope="row"><a href="https://github.com/Siteimprove/alfa">Alfa</a></th><td>Siteimprove</td><td>MIT</td><td>${esc(proof.engines.alfa)}</td><td>Outside the page, on a copy of the rendered page with its styles and layout. Rules named SIA-R1, SIA-R2 and so on. Siteimprove: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">source</a>).</td></tr>
<tr><th scope="row"><a href="https://github.com/dequelabs/axe-core">axe-core</a></th><td>Deque</td><td>MPL 2.0</td><td>${esc(proof.engines.axe)}</td><td>Inside the live page, in the browser. The engine behind the accessibility audit in Google’s Lighthouse and Chrome’s developer tools.</td></tr>
<tr><th scope="row"><a href="https://github.com/IBMa/equal-access">Equal Access Checker</a></th><td>IBM</td><td>Apache 2.0</td><td>${esc(proof.engines.ibm ?? "—")}</td><td>Inside the live page, after the score is settled. A cross-check only: it never scores.</td></tr>
</tbody>
</table>
</div>
<p style="margin-top:1rem">All three run on every page, unmodified; one of IBM’s rules, which can never fail a page and is very slow on large style sheets, is switched off. The score is made by the first two, and their results are reconciled element by element before anything is counted. <a href="/trust/">Why they differ, and how they are reconciled</a></p>
<p>A failure either engine finds counts, even when the other passes the element or cannot tell. There are two exceptions. The first is a short list of cases where the W3C’s own rule passes what an engine fails; <a href="#exceptions">every one is listed below</a>. The second is a rule the W3C’s own ACT test cases have shown to be wrong. The threshold is one: a rule that reports a failure on even one case, of an approved ACT rule, whose published answer is “passed” no longer decides alone. What only such rules report goes to Needs review, until a later engine version gets the case right. A rule the W3C has no cases for is taken at its word. Where neither engine reports a failure and at least one cannot tell, the result also goes to Needs review. Nothing in Needs review is in the score.</p>
<p>A large image with a lot of text that is not on the page is pointed out for a person and never scored. Its text is read by Tesseract (Apache 2.0), compiled to WebAssembly, on your server: the older engine, which compares letter shapes and has no neural network. The words are compared with the page and thrown away; only how many there were is kept.</p>
</section>
<section class="plain" id="exceptions">
<div class="split">
<div><h2 style="font-size:1.75rem">Where the W3C overrules an engine</h2><p class="small muted">The whole list, read from the file the scanner uses.</p></div>
<div>
<p>Sometimes an engine is stricter than the W3C, which writes the standard and publishes rules for testing it. In the cases below the W3C’s rule decides, unless the other engine fails the element too. The engine itself is not changed, and its own figure still counts the failure.</p>
${exceptions.map((e) => `<h3>${esc(e.title)}</h3>
<p>${esc(e.engineSays)} ${esc(e.w3cSays)}</p>
<p>For example: ${esc(e.example)}</p>
<p class="small muted">Engine rule ${esc(e.rule)} · <a href="${esc(e.link)}" rel="noopener noreferrer">W3C rule ${esc(e.act)}</a></p>`).join("\n")}
</div>
</div>
</section>
<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">How a page is scanned</h2></div>
<div>
<ol class="list" style="padding-left:1.2rem">
<li><strong>Found.</strong> From the site’s sitemap and by following its links, within the limits its owner set. robots.txt is obeyed.</li>
<li><strong>Loaded in a real browser.</strong> Chromium, at a fixed size, time zone and locale, with scripts running. A page that never settles is recorded as unstable and not scored. A number counting up in a line of text, such as a clock, is not such a change.</li>
<li><strong>Classified.</strong> A page that failed to load, was blocked, or is a firewall’s challenge page is recorded as such and never scored.</li>
<li><strong>Tested twice.</strong> Alfa and axe-core each run their rules; every result is tied to the element it concerns.</li>
<li><strong>Reconciled and mapped.</strong> The results are merged, and each rule is mapped to its WCAG success criteria by a written rule map. A rule the map does not know is flagged, never guessed.</li>
<li><strong>Recorded.</strong> An issue is fixed only when a later completed scan reads its page and no longer finds it. If a11yblick’s own tests changed between the two scans, that may be why it is gone, so it is called “no longer reported”, not fixed. Snippets are redacted when captured.</li>
<li><strong>Scored.</strong> With the engine, rule-map and formula versions stamped on the scan.</li>
</ol>
</div>
</div>
</section>
<section class="plain">
<h2 style="font-size:1.75rem">The gates every release must pass</h2>
<p class="lede" style="margin-top:0.75rem">Run on a developer’s machine and in the build pipeline. A failed gate stops the release. Results below were counted on ${day(proof.countedOn)}.</p>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen" style="margin-top:1.25rem">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Release gates and their latest results</caption>
<thead><tr><th scope="col">Gate</th><th scope="col">What it proves</th><th scope="col">Latest result</th></tr></thead>
<tbody>
<tr><th scope="row"><a href="${src("corpus/act/run.ts")}">W3C ACT test cases</a></th><td>Each engine’s answer on the W3C’s published test cases is unchanged, and no rule’s trust has moved.</td><td>${int(proof.act.run)} cases run</td></tr>
<tr><th scope="row"><a href="${src("corpus/traps/run.ts")}">Trap pages</a></th><td>Pages with a known right answer: a firewall challenge, a page that never settles, a template defect repeated on many pages, a late-loading app. The scanner must reach each written truth.</td><td>${proof.traps.held} of ${proof.traps.total}</td></tr>
<tr><th scope="row"><a href="${src("corpus/ledger.ts")}">Score ledger</a></th><td>Pinned results on the test corpus. Any change in a score needs a recorded reason.</td><td>0 differ</td></tr>
<tr><th scope="row"><a href="${src("corpus/recorded/run.ts")}">Determinism</a></th><td>Recorded real pages, replayed ${proof.recorded.runsEach} times each, give the same result every time.</td><td>${proof.recorded.identical} of ${proof.recorded.pages}</td></tr>
<tr><th scope="row"><a href="${src("packages/cli/test/lifecycle.test.ts")}">Lifecycle and grouping</a></th><td>An issue is never reported fixed when its page could not be read; one defect in a template is one issue.</td><td>pass</td></tr>
<tr><th scope="row"><a href="${src("corpus/legal-basis.ts")}">Legal basis</a></th><td>Every scored result maps to a WCAG 2.1 A or AA success criterion.</td><td>pass</td></tr>
<tr><th scope="row"><a href="${src("corpus/self-scan.ts")}">Self-scan</a></th><td>a11yblick’s own ${proof.selfScan.screens} screens, scanned by itself in both themes.</td><td>${proof.selfScan.failures} failures</td></tr>
<tr><th scope="row"><a href="${src("apps/web/test/access.test.ts")}">Automated tests</a></th><td>Units, the access rules for every kind of visitor, the egress policy, and each security fix.</td><td>${int(proof.tests.passed)} of ${int(proof.tests.total)}</td></tr>
</tbody>
</table>
</div>
</section>
<section class="plain" id="ledger">
<div class="split">
<div><h2 style="font-size:1.75rem">The record cannot be quietly changed</h2></div>
<div>
<p class="lede">Every page of every scan is written to a ledger when it is scanned, and never changed.</p>
<ul class="list">
<li><strong>What is written.</strong> The page’s address and status, what each success criterion came to, what each engine said, which checks failed and on how many elements, and the engine versions. A scan’s end is written too, with the score it settled.</li>
<li><strong>Chained by hash.</strong> Each entry carries a SHA-256 hash of its whole row and of the entry before it. Change, remove or insert an entry and every hash after it stops matching.</li>
<li><strong>Refused by the database.</strong> Triggers reject any change to an entry, and any deletion before the retention period is up.</li>
<li><strong>Checked against a second copy.</strong> As scans finish, the newest hash is copied into a second database the scanner cannot open. A verification recomputes every hash and compares the chain with those checkpoints.</li>
<li><strong>Kept for seven years</strong> by default, whatever happens to the site, page or scan it describes.</li>
<li><strong>What it is not.</strong> Tamper-evident, not tamper-proof: someone in control of the whole server could rewrite both. A hash kept elsewhere, such as the one on a printed record, exposes that.</li>
</ul>
</div>
</div>
</section>
<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">How it is built</h2></div>
<div>
<ul class="list">
<li><strong>Self-hosted.</strong> It runs on the organization’s own server, as containers. Nothing is sent to a11yblick’s authors or to any engine’s maker.</li>
<li><strong>The worker is treated as untrusted.</strong> It runs other people’s JavaScript, so it holds no keys, cannot open the accounts database, has a read-only file system and no capabilities, and reaches the internet only through a proxy. For every connection the proxy looks the name up itself, refuses it if any address it gives is not public, and connects to the address it checked, so a second lookup cannot answer differently. Refused are private networks (RFC 1918), loopback, link-local (which includes the cloud metadata address, 169.254.169.254), carrier-grade NAT and reserved ranges, their IPv6 counterparts, and every port but ${config.egressAllowedPorts.join(" and ")}. Only an exact host and port named by whoever runs the server is exempt.</li>
<li><strong>The web app</strong> holds the accounts: passwords hashed with Argon2id, sessions as hashed tokens, roles by site, every change in an audit log.</li>
<li><strong>Data</strong> is SQLite on the server’s disk, with forward-only migrations, backup and restore commands and a retention schedule.</li>
<li><strong>Stack:</strong> TypeScript on Node 24; Nuxt 4; Playwright and Chromium; Alfa and axe-core.</li>
<li><strong>Open source</strong>, MIT licence: <a href="${REPO}">the source</a>, <a href="${src("docs/design.md")}">the design document</a>, <a href="/whats-new/">every change</a>, <a href="/security/">every security audit</a>.</li>
</ul>
</div>
</div>
</section>
`,
);

// -------------------------------------------------------------------- security

interface Finding { id: string; severity: string; title: string; finding: string; mitigation: string; status: string; where: string }
interface Assessment { purpose: { lead: string; points: { title: string; what: string; where: string }[]; limit: string }; summary: string; strengths: { title: string; what: string; where: string }[]; concerns: { concern: string; answer: string }[]; watch: { title: string; now: string; next: string }[] }
interface Audit { id: string; date: string; number: number; title: string; audited: string; fixed: string | null; scope: string; method: string; result: string; findings: Finding[]; held: string[]; assessment?: Assessment }
const audits = [...(JSON.parse(readFileSync(`${ROOT}security/audits.json`, "utf8")) as { audits: Audit[] }).audits].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
const countOf = (a: Audit, severity: string) => a.findings.filter((f) => f.severity === severity).length;
const openOf = (a: Audit) => a.findings.filter((f) => f.status === "Open").length;

/** The files behind a finding or a strength, as links to the source it was fixed in. */
const filesOf = (where: string, a: Audit) => where.split(",").map((w) => w.trim()).filter(Boolean).map((w) => (isFile(w) ? `<a href="${src(w, a.fixed ?? undefined)}"><code>${esc(w)}</code></a>` : `<code>${esc(w)}</code>`)).join(", ");
/** What the app is built to do, for a reader who doubts it: above anything the audit found. */
const purposeOf = ({ purpose: p }: Assessment, a: Audit) => `<h2 style="margin-top:1.5rem;font-size:1.5rem">What a11yblick is built to do, and why it can be checked</h2>
<p>${esc(p.lead)}</p>
<ul class="list">
${p.points.map((s) => `<li><strong>${esc(s.title)}.</strong> ${esc(s.what)} <span class="small" style="overflow-wrap:anywhere">${filesOf(s.where, a)}</span></li>`).join("\n")}
</ul>
<p>${esc(p.limit)}</p>
<h2 style="margin-top:2rem;font-size:1.5rem">What this audit found</h2>`;
/** The audit's assessment of the whole app, for managers and auditors. */
const assessed = (x: Assessment, a: Audit) => `<h2 style="margin-top:2rem;font-size:1.5rem">Overall security assessment, for managers and auditors</h2>
<p>${esc(x.summary)}</p>
<h3>What is especially strong or unusual</h3>
<ul class="list">
${x.strengths.map((s) => `<li><strong>${esc(s.title)}.</strong> ${esc(s.what)} <span class="small" style="overflow-wrap:anywhere">${filesOf(s.where, a)}</span></li>`).join("\n")}
</ul>
<h3>Questions a careful reader asks</h3>
<ul class="list">
${x.concerns.map((c) => `<li><strong>${esc(c.concern)}</strong> ${esc(c.answer)}</li>`).join("\n")}
</ul>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Safe today, and worth looking into, ${day(a.date)}</caption>
<thead><tr><th scope="col">What</th><th scope="col">How it stands</th><th scope="col">What would make it better</th></tr></thead>
<tbody>
${x.watch.map((w) => `<tr><th scope="row">${esc(w.title)}</th><td>${esc(w.now)}</td><td>${esc(w.next)}</td></tr>`).join("\n")}
</tbody>
</table>
</div>`;

const security = page(
  "/security/",
  "Security audits · a11yblick",
  "Every red team and blue team audit of a11yblick, newest first, with each finding and what was done about it.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">Red team and blue team</p>
<h1 class="display">Security audits</h1>
<p class="lede" style="margin-top:1.5rem">Each week in which the code has changed, a11yblick is attacked and then repaired, and the result is written down here: every finding, how severe it was, and what was done about it. Nothing critical or high may be left open in a release.</p>
<p>The red team reads the code as an adversary would and reports what it can break. The blue team fixes each finding, and adds a test that fails on the old code wherever one can be written. To report a problem yourself, see <a href="${src("SECURITY.md")}">SECURITY.md</a>.</p>
</div>
${audits
  .map(
    (a, i) => `<details class="audit"${i === 0 ? " open" : ""}>
<summary><span class="label">${day(a.date)}</span><span class="audit-title">${esc(a.title)}</span><span class="audit-tally">${countOf(a, "Critical")} critical · ${countOf(a, "High")} high · ${countOf(a, "Medium")} medium · ${countOf(a, "Low")} low · ${countOf(a, "Informational")} informational · ${openOf(a)} open</span></summary>
<div class="audit-body">
${a.assessment ? purposeOf(a.assessment, a) : ""}
<p class="lede">${esc(a.result)}</p>
<ul class="list">
<li><strong>Audited:</strong> commit <a href="${REPO}/commit/${esc(a.audited)}"><code>${esc(a.audited)}</code></a>${a.fixed ? `; fixes in <a href="${REPO}/commit/${esc(a.fixed)}"><code>${esc(a.fixed)}</code></a>` : ""}</li>
<li><strong>Scope:</strong> ${esc(a.scope)}</li>
<li><strong>Method:</strong> ${esc(a.method)}</li>
</ul>
${a.assessment ? assessed(a.assessment, a) : ""}
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Findings and mitigations, audit of ${day(a.date)}</caption>
<thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Finding</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead>
<tbody>
${a.findings.map((f) => `<tr><td>${esc(f.id)}</td><td>${esc(f.severity)}</td><th scope="row"><strong>${esc(f.title)}.</strong> <span style="font-weight:400">${esc(f.finding)}</span><div class="small" style="font-weight:400;overflow-wrap:anywhere">${(f.where ?? "").split(",").map((w) => w.trim()).filter(Boolean).map((w) => (isFile(w) ? `<a href="${src(w, a.fixed ?? undefined)}"><code>${esc(w)}</code></a>` : `<code>${esc(w)}</code>`)).join(", ")}</div></th><td>${esc(f.mitigation)}</td><td class="finding-status" data-status="${esc(f.status)}">${esc(f.status)}</td></tr>`).join("\n")}
</tbody>
</table>
</div>
<h2 style="margin-top:2rem;font-size:1.5rem">What was attacked and held</h2>
<ul class="list">
${a.held.map((line) => `<li>${esc(line)}</li>`).join("\n")}
</ul>
</div>
</details>`,
  )
  .join("\n")}
`,
);

// The questions of somebody who doubts it, each answered in a few sentences and
// with a way to check the answer. No figure is typed: they are read from the
// files the gates and the audits write. What has not been shown is said here
// too (design §19), and changes only when it has been.
const design = src("docs/design.md");
const wrongOn = (e: EngineProof) => `${int(e.missed)} missed and ${int(e.falsePositives)} false ${e.falsePositives === 1 ? "alarm" : "alarms"} in ${int(e.cases)}`;
const auditTally = (severity: string) => audits.reduce((n, a) => n + countOf(a, severity), 0);
const ASKED: { id: string; q: string; a: string; check: string }[] = [
  {
    id: "home-made",
    q: "You built this yourselves. Why should anyone believe it?",
    a: `<p>Don’t believe us. Most of the testing is not ours. Two published engines do it: Alfa, by Siteimprove, and axe-core, by Deque. Both are used unmodified. We wrote what is around them: the part that visits the pages, combines the two answers, counts, and keeps the record. One scored test is ours, and it can only lower a score.</p>`,
    check: `Run either engine yourself on any page we scored, and compare. All of <a href="${REPO}">our code</a> can be read too.`,
  },
  {
    id: "own-homework",
    q: "Isn’t this marking your own homework?",
    a: `<p>Yes, whenever an organization scans its own websites. That is a fair objection, and nothing we say about ourselves can answer it. What answers it is that somebody else can repeat the test. The pages are public, the engines are free, and the rules are published.</p>
<p>A third engine, by IBM, also tests every page after its score is settled. It cannot change the score. Where it disagrees, the disagreement is shown beside the score to the people who work on the site.</p>`,
    check: `Test the same page with <a href="https://wave.webaim.org/">WAVE</a> or with <a href="https://www.ibm.com/able/toolkit/tools/">IBM’s checker</a>. Neither takes anything from us.`,
  },
  {
    id: "high-scores",
    q: "Why are the scores so high?",
    a: `<p>Because of what is counted. Each page is tested against each WCAG 2.1 A and AA requirement a machine can settle, and each of those is one pass or one fail. An ordinary page passes most of them even when it has a real problem. So 95 is not “nearly perfect”: it can mean a failure on many pages. Read the number of failed checks, not only the score.</p>
<p>A score of 100 is shown only when every page was read, nothing failed, and nothing is left for a person to check. Until then, the most a site can show is 99.9.</p>`,
    check: `<a href="/proof/">Proof</a> has pages we broke on purpose, with the low scores they got.`,
  },
  {
    id: "legal",
    q: "Does 100 mean the site is accessible, or meets the law?",
    a: `<p>No. It means the automated tests found no failure on the pages that were read. A machine cannot tell whether a description of a picture is true, whether captions are right, or whether a form makes sense when it is read aloud. People have to check those. a11yblick never says that a site conforms to WCAG, and nobody should quote it as saying so.</p>`,
    check: `<a href="/trust/">Can I trust this?</a> says what is measured and what is not.`,
  },
  {
    id: "misses",
    q: "How often is it wrong?",
    a: `<p>Every engine is wrong sometimes, and we publish how often. The W3C, which writes WCAG, also publishes small test pages with the right answer for each. On the ones each engine has a rule for:</p>
<ul class="list">
<li><strong>Alfa:</strong> ${wrongOn(proof.act.alfa)}.</li>
<li><strong>axe-core:</strong> ${wrongOn(proof.act.axe)}.</li>
${proof.act.ibm ? `<li><strong>IBM’s, which does not score:</strong> ${wrongOn(proof.act.ibm)}.</li>\n` : ""}</ul>
<p>That is why two engines score every page: they miss different things. All of them can still miss the same thing. These figures are for test pages, and do not say how often a result on a real website is wrong.</p>`,
    check: `The <a href="https://www.w3.org/WAI/standards-guidelines/act/rules/">W3C’s rules and test cases</a> are public. So is <a href="${src("corpus/act/run.ts")}">the program that runs them here</a>.`,
  },
  {
    id: "other-tool",
    q: "Another tool gives a different score. Which one is right?",
    a: `<p>Possibly both. There is no standard way to turn accessibility into one number. One tool may count elements, another pages, another may give some problems more weight or add advice that WCAG does not require. Comparing two scores tells you little. Comparing what each tool found on the same page tells you a lot.</p>`,
    check: `Pick one page and one failure from the other tool, and look for it in the list here. If it is a WCAG 2.1 A or AA failure and we do not have it, <a href="${REPO}/issues">tell us</a>.`,
  },
  {
    id: "hide",
    q: "Could somebody hide a bad result?",
    a: `<p>A person can take something out of the score in three ways, and each leaves a trace. A failure can be marked a false positive: the name, the reason and the date are kept. A single page can be set aside. A part of a website can be left out of the scan. The public summary says how many pages were set aside and how many parts were left out.</p>
<p>What each scan found is also written to a ledger in which every entry is tied to the one before. Changing an old entry breaks the chain, and a check shows it. There is a limit to this: somebody in control of the whole server could rewrite all of it. A copy of the last entry’s code kept elsewhere, such as on a printed record, would show that.</p>`,
    check: `<a href="/technical/">Technical details</a> explains the ledger and how to verify it.`,
  },
  {
    id: "fixed",
    q: "How do you know that something was really fixed?",
    a: `<p>A problem counts as fixed only when a later scan has read the same page and no longer finds it. If a11yblick’s own tests changed between the two scans, that may be why it is gone, so it is called “no longer reported”, not fixed. If the page would not load, was blocked, or never settled, the problem stays open. A firewall’s “are you human?” page is never scored as the website.</p>`,
    check: `Two of our <a href="/proof/">test pages</a> are of this kind, and get no score.`,
  },
  {
    id: "ai",
    q: "Does AI decide any of this?",
    a: `<p>No. Every scored result comes from a fixed, published rule, so the same page should give the same answer each time. We test that: ${proof.recorded.identical} of ${proof.recorded.pages} recorded real pages gave exactly the same result in ${proof.recorded.runsEach} scans each. One program, which runs on the same server, reads the words in pictures, to point out images full of text. It can misread, so it only asks a person to look. Until someone has, the page cannot score 100.</p>`,
    check: `<a href="${src("corpus/recorded/run.ts")}">The test that scans the same pages again and again</a> is in the source.`,
  },
  {
    id: "security",
    q: "Is it secure, and who says so?",
    a: `<p>We attack it ourselves, and publish what we find. ${audits.length} audits so far have found ${plural(auditTally("Critical"), "critical problem")}, ${plural(auditTally("High"), "high")} and ${plural(auditTally("Medium"), "medium")}; ${audits.reduce((n, a) => n + openOf(a), 0) === 0 ? "none is open" : `${audits.reduce((n, a) => n + openOf(a), 0)} are still open`}. These are the project’s own audits. No outside firm has tested it.</p>`,
    check: `<a href="/security/">Every finding</a> is listed, with what was done about it.`,
  },
  {
    id: "not-shown",
    q: "What have you not shown yet?",
    a: `<ul class="list">
<li>No outside organization has reviewed a11yblick, its method or its security.</li>
<li>Nobody but its maker is known to have installed it from the instructions alone.</li>
<li>It has not yet finished its first test of two weeks without anyone stepping in.</li>
<li>No person has yet gone through a set of real pages by hand to compare every result with their own judgement.</li>
</ul>
<p>These were goals for version 1.0, and it was released without them. Until they are met, we will not say they are.</p>`,
    check: `They are written down in <a href="${design}">the design document</a>, section 19.`,
  },
];
const questions = page(
  "/questions/",
  "Hard questions · a11yblick",
  "What a sceptical manager, auditor or lawyer asks about a home-made accessibility checker, answered plainly, each with a way to check the answer.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">a11yblick · For the sceptic</p>
<h1 class="display">You have doubts.<br><span class="accent">Good. Start here.</span></h1>
<p class="lede" style="margin-top:1.5rem">These are the questions we would ask about a checker somebody else had built. Each answer is short, and each ends with a way to check it without taking our word.</p>
</div>

<nav aria-labelledby="asked-h">
<h2 id="asked-h">The questions</h2>
<ol class="list">
${ASKED.map((x) => `<li><a href="#${x.id}">${esc(x.q)}</a></li>`).join("\n")}
</ol>
</nav>

${ASKED.map((x) => `<section aria-labelledby="${x.id}">
<div class="split asked">
<h2 id="${x.id}">${esc(x.q)}</h2>
<div>
${x.a}
<p class="check"><strong>Check it:</strong> ${x.check}</p>
</div>
</div>
</section>`).join("\n\n")}

<section aria-labelledby="ten-h">
<p class="label">Ten minutes, without us</p>
<h2 id="ten-h">Check one score yourself</h2>
<ol class="list">
<li>Open any page of a website that has a score here.</li>
<li>Test it with <a href="https://wave.webaim.org/">WAVE</a>: type in the page’s address. It is free, and needs no account.</li>
<li>Or open Chrome’s developer tools, choose Lighthouse, and run its accessibility audit. That is axe-core, one of the two engines used here, run by you.</li>
<li>Compare what each one found with the failures listed for that page, not the two scores.</li>
<li>If either finds a WCAG 2.1 A or AA failure that is missing here, and the page has not changed since our scan, you may have found a fault in a11yblick. <a href="${REPO}/issues">Please report it.</a></li>
</ol>
<p class="small muted">Figures on this page were last counted on ${day(proof.countedOn)}.</p>
</section>
`,
);

const whatsNew = page(
  "/whats-new/",
  "What’s new · a11yblick",
  "Every change to a11yblick, newest first. A change that moves scores says so, with the reason.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">Changelog</p>
<h1 class="display">What’s new</h1>
<p class="lede" style="margin-top:1.5rem">Every change, newest first. This page is the project’s <a href="${src("CHANGELOG.md")}">CHANGELOG.md</a>, as it stood when the site was built.</p>
</div>
<div class="log">
${changelog(readFileSync(`${ROOT}CHANGELOG.md`, "utf8"))}
</div>
`,
);

// -------------------------------------------------------------------- write

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(at("../static/"), OUT, { recursive: true });
writeFileSync(`${OUT}style.css`, readFileSync(at("./style.css")));
cpSync(`${ROOT}.github/assets/og-image.png`, `${OUT}og-image.png`);
// The Proof page's examples, for anyone to open or to give to another checker:
// the very files the scanner was run on (rule-map/traps.json says which stand alone).
cpSync(`${ROOT}apps/web/public/trap-pages/`, `${OUT}trap-pages/`, { recursive: true });
for (const trap of new Set(shown.traps.filter((t) => t.live).map((t) => t.trap)))
  cpSync(`${ROOT}corpus/traps/pages/${trap}/`, `${OUT}examples/${trap}/`, { recursive: true, filter: (from) => !from.endsWith("truth.json") });
// Two of them ask for pictures at the top of their site; what is in the picture does not matter.
for (const file of ["logo.gif", "photos/office.gif", "photos/director.gif"]) {
  mkdirSync(`${OUT}${file}`.replace(/[^/]+$/, ""), { recursive: true });
  writeFileSync(`${OUT}${file}`, Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
}
const screens = `${ROOT}.github/assets/screens/`;
if (existsSync(screens)) cpSync(screens, `${OUT}screens/`, { recursive: true });
// What each row of the sample reports opens onto: one page for each finding,
// each page of the site, and each engine, all read from samples.json.
const who = (found: string[]) => (found.includes("alfa") && found.includes("axe") ? "Alfa and axe-core" : found.includes("alfa") ? "Alfa" : found.includes("axe") ? "axe-core" : found.join(", "));
// An engine's own page for one of its rules. axe-core's is the address the engine itself gives with each result.
const axeDocs = proof.engines.axe.split(".").slice(0, 2).join(".");
const ruleLink = (rule: string) => {
  const [engine, id] = rule.split(":") as [string, string];
  return engine === "alfa" ? `<a href="https://alfa.siteimprove.com/rules/${esc(id)}"><code>${esc(id.toUpperCase())}</code></a>` : `<a href="https://dequeuniversity.com/rules/axe/${esc(axeDocs)}/${esc(id)}"><code>${esc(id)}</code></a>`;
};
const engineRow = (i: SampleIssue, engine: "alfa" | "axe") => {
  const rules = i.rules.filter((rule) => rule.startsWith(`${engine}:`));
  const reported = i.foundBy === "both" || i.foundBy === "mixed" || i.foundBy === engine;
  const name = engine === "alfa" ? "Alfa <span class=\"muted\" style=\"font-weight:400\">· Siteimprove</span>" : "axe-core <span class=\"muted\" style=\"font-weight:400\">· Deque</span>";
  return `<tr><th scope="row">${name}</th><td>${rules.length ? rules.map(ruleLink).join(", ") : "No rule for this"}</td><td>${!rules.length ? "—" : reported ? "<strong>Yes</strong>" : "No: it did not report this here"}</td></tr>`;
};
const back = '<p class="label" style="padding-top:3rem"><a href="/samples/">Sample reports</a> · Harbor County Library, an invented site</p>';
const element = (o: { nodePath: string | null; snippet: string | null }) => `${o.snippet ? `<pre class="snip" tabindex="0"><code>${esc(o.snippet)}</code></pre>` : ""}${o.nodePath ? `<p class="small muted" style="margin:0;overflow-wrap:anywhere">Where in the page: <code>${esc(o.nodePath)}</code></p>` : ""}`;
const sampleIssues = sample.findings.groups.flatMap((g) => g.issues.map((i) => ({ g, i })));
const detailPages: [string, string][] = [
  ...sampleIssues.map(({ g, i }): [string, string] => [
    `samples/${i.slug}/index.html`,
    page(
      `/samples/${i.slug}/`,
      `${i.title} · Sample reports · a11yblick`,
      `A finding from the sample scan: what is wrong, how to fix it, and every element it is on.`,
      `${back}
<h1 class="display" style="font-size:clamp(2rem,4.5vw,3.25rem)">${esc(i.title)}</h1>
<dl class="tiles" style="margin-top:2rem">
<div><dt>pages</dt><dd class="n">${int(i.pages)}</dd></div>
<div><dt>elements</dt><dd class="n">${int(i.elements)}</dd></div>
<div><dt>found by</dt><dd class="t" style="font-weight:700">${esc(foundBy(i.foundBy))}</dd></div>
<div><dt>counts toward the score</dt><dd class="t" style="font-weight:700">${i.scored ? "Yes" : "No: reported, not scored"}</dd></div>
</dl>
<section class="plain"><div class="split"><div><h2 style="font-size:1.75rem">The WCAG 2.1 rule it breaks</h2></div><div>
${i.criteria.length ? i.criteria.map((c) => `<p style="font-size:1.25rem;font-weight:700;max-width:none"><a href="${esc(c.understanding)}">Success criterion ${esc(c.id)} ${esc(c.title)}</a> <span class="muted" style="font-weight:400">· Level ${esc(c.level)}</span></p>`).join("") + `<p class="small muted">The link is the W3C’s own explanation of the criterion: what it requires, who it is for, and how to meet it.</p>` : `<p>This check belongs to no WCAG 2.1 level A or AA success criterion. It is reported and does not count toward the score.</p>`}
</div></div></section>
<section class="plain"><div class="split"><div><h2 style="font-size:1.75rem">What each engine says</h2></div><div>
<div ${TW}><table>
<caption class="label" style="text-align:left;padding:0 0 0.25rem">Both engines test every page; here is each one’s rule for this, and whether it reported it on this site</caption>
<thead><tr><th scope="col">Engine</th><th scope="col">Its rule</th><th scope="col">Reported it here</th></tr></thead>
<tbody>
${engineRow(i, "alfa")}
${engineRow(i, "axe")}
</tbody></table></div>
${i.act.length ? `<p class="small muted" style="margin-top:0.75rem">W3C ACT rule: ${i.act.map((a) => `<a href="https://www.w3.org/WAI/standards-guidelines/act/rules/${esc(a)}/"><code>${esc(a)}</code></a>`).join(", ")}, the W3C’s shared definition that both engines’ rules are checked against.</p>` : ""}
</div></div></section>
<section class="plain"><div class="split"><div><h2 style="font-size:1.75rem">What is wrong</h2></div><div><p>${esc(i.wrong)}</p></div></div></section>
<section class="plain"><div class="split"><div><h2 style="font-size:1.75rem">How to fix it</h2></div><div><p>${esc(i.fix)}</p>${i.helpUrl ? `<p><a href="${esc(i.helpUrl)}">The rule’s own documentation</a></p>` : ""}</div></div></section>
<section class="plain"><h2 style="font-size:1.75rem">Every element it is on</h2>
<p class="lede" style="margin-top:0.75rem">${i.occurrences.length < i.occurrencesTotal ? `The first ${i.occurrences.length} of ${int(i.occurrencesTotal)}; the <a href="/samples/${esc(sample.csv.file)}" download>CSV report</a> has them all.` : `${int(i.occurrencesTotal)} in all.`} Form values, email addresses and phone numbers are removed when a snippet is stored.</p>
<div ${TW} style="margin-top:1.25rem"><table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Where this finding is</caption>
<thead><tr><th scope="col">Page</th><th scope="col">The element</th><th scope="col">Found by</th></tr></thead>
<tbody>
${i.occurrences.map((o) => `<tr><th scope="row" style="font-weight:400;overflow-wrap:anywhere">${o.page ? `<a href="/samples/${o.page}/"><code>${esc(o.url)}</code></a>` : `<code>${esc(o.url)}</code>`}</th><td>${element(o) || "The whole page"}</td><td>${esc(who(o.foundBy))}</td></tr>`).join("\n")}
</tbody></table></div></section>`,
      "/samples/",
    ),
  ]),
  ...sample.pages.map((p): [string, string] => [
    `samples/${p.slug}/index.html`,
    page(
      `/samples/${p.slug}/`,
      `${p.url} · Sample reports · a11yblick`,
      `One page of the sample scan: every success criterion tested on it, and every finding.`,
      `${back}
<p class="label">A page</p>
<h1 style="font-family:var(--mono);font-size:clamp(1.25rem,2.6vw,1.75rem);overflow-wrap:anywhere;max-width:none">${esc(p.url)}</h1>
<dl class="tiles" style="margin-top:2rem">
<div><dt>result</dt><dd class="t" style="font-weight:700">${esc(p.status ?? "not scanned")}</dd></div>
<div><dt>criteria failing</dt><dd class="n">${int(p.failedCriteria)}</dd></div>
<div><dt>open issues</dt><dd class="n">${int(p.openIssues)}</dd></div>
<div><dt>need review</dt><dd class="n">${int(p.needsReview)}</dd></div>
</dl>
<section class="plain"><h2 style="font-size:1.75rem">Every success criterion tested on this page</h2>
<div ${TW} style="margin-top:1.25rem"><table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">${p.criteria.length} criteria, each with this page’s result</caption>
<thead><tr><th scope="col">Success criterion</th><th scope="col">Level</th><th scope="col">Result on this page</th></tr></thead>
<tbody>
${p.criteria.map((c) => `<tr><th scope="row">${esc(c.id)} ${esc(c.title)}</th><td>${esc(c.level)}</td><td>${c.outcome === "failed" ? "<strong>failed</strong>" : esc(c.outcome)}</td></tr>`).join("\n")}
</tbody></table></div></section>
<section class="plain"><h2 style="font-size:1.75rem">Every finding on this page</h2>
${p.findings.length ? `<div ${TW} style="margin-top:1.25rem"><table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">${p.findings.length} open ${p.findings.length === 1 ? "finding" : "findings"}</caption>
<thead><tr><th scope="col">Finding</th><th scope="col">The element</th><th scope="col">Found by</th><th scope="col">Counts</th></tr></thead>
<tbody>
${p.findings.map((f) => `<tr><th scope="row">${f.issue ? `<a href="/samples/${f.issue}/">${esc(f.title)}</a>` : esc(f.title)}</th><td>${element(f) || "The whole page"}</td><td>${esc(who(f.foundBy))}</td><td>${f.scored ? "Yes" : "No"}</td></tr>`).join("\n")}
</tbody></table></div>` : '<p class="lede" style="margin-top:0.75rem">No open finding on this page.</p>'}
</section>`,
      "/samples/",
    ),
  ]),
  ...(["alfa", "axe"] as const).map((engine): [string, string] => {
    const name = engine === "alfa" ? "Alfa" : "axe-core";
    const slug = engine === "alfa" ? "alfa" : "axe-core";
    const d = sample.engineDetail[engine];
    const said = (o: string) => ({ failed: "failed", passed: "passed", cantTell: "could not tell", inapplicable: "not applicable", none: "no rule" })[o] ?? o;
    return [
      `samples/${slug}/index.html`,
      page(
        `/samples/${slug}/`,
        `What ${name} alone failed · Sample reports · a11yblick`,
        `Every check ${name} reported as failed on the sample scan, with what the other engine said and what the score counted.`,
        `${back}
<p class="label">${name} alone · ${one(sample.engines[engine].score)}</p>
<h1 class="display" style="font-size:clamp(2rem,4.5vw,3.25rem)">What ${name} alone failed</h1>
<p class="lede" style="margin-top:1.5rem">${int(d.total)} checks, each one success criterion on one page. Beside each: what the other engine said about the same check, and what the site’s score counted it as once the two were reconciled.</p>
<div ${TW} style="margin-top:1.25rem"><table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">${d.rows.length < d.total ? `The first ${d.rows.length} of ${int(d.total)}` : `${int(d.total)} checks`}</caption>
<thead><tr><th scope="col">Page</th><th scope="col">Success criterion</th><th scope="col">Alfa</th><th scope="col">axe-core</th><th scope="col">Counted as</th></tr></thead>
<tbody>
${d.rows.map((row) => `<tr class="go"><th scope="row" style="font-weight:400;overflow-wrap:anywhere">${row.page ? `<a href="/samples/${row.page}/"><code>${esc(row.url)}</code></a>` : `<code>${esc(row.url)}</code>`}</th><td>${esc(row.criterion)} ${esc(row.title)}</td><td>${esc(said(row.alfa))}</td><td>${esc(said(row.axe))}</td><td>${esc(said(row.reconciled))}</td></tr>`).join("\n")}
</tbody></table></div>`,
        "/samples/",
      ),
    ];
  }),
];
const pages: [string, string][] = [
  ...detailPages,
  ["index.html", home],
  ["proof/index.html", proofPage],
  ["trust/index.html", trust],
  ["questions/index.html", questions],
  ["samples/index.html", samples],
  ["technical/index.html", technical],
  ["security/index.html", security],
  ["scanner/index.html", scanner],
  ["whats-new/index.html", whatsNew],
];
for (const [file, html] of pages) {
  mkdirSync(`${OUT}${file}`.replace(/[^/]+$/, ""), { recursive: true });
  writeFileSync(`${OUT}${file}`, html);
}
writeFileSync(`${OUT}robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
writeFileSync(`${OUT}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${NAV.map(([path]) => `  <url><loc>${SITE}${path}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`a11yblick.com: ${pages.length} pages and ${readdirSync(OUT).length} top-level files in apps/site/dist`);
