// Builds a11yblick.com: a few static pages, no framework and no packages.
//
//   node apps/site/src/build.ts      writes apps/site/dist
//
// Netlify runs exactly this (netlify.toml). The numbers on the pages are
// read from rule-map/proof.json, which the accuracy gates write, and the
// "What's new" page is CHANGELOG.md: nothing here is typed twice.
import { ACCOUNT, addendumTitle, BRIEF, fixedIn, standing } from "../../../security/account.ts";
import type { Account, Addendum, Between } from "../../../security/account.ts";
import { TWO_STEP_RULE } from "../../../security/two-step.ts";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import config from "../../../a11yblick.config.ts";
import { CURRENT_FORMULA, FORMULAS, FORMULA_EXAMPLES, FORMULA_EXAMPLE_NOTE, FORMULA_WHY, formulaDay } from "../../web/app/utils/formulas.ts";
import { BAR_LABEL, STATUS_WORDS, barLinks } from "../../web/app/utils/bar.ts";
import { BUILT_LEDE, BUILT_TITLE, built, builtPieces } from "../../web/app/utils/built.ts";
import { numberRows } from "./tables.ts";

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
const notAverage = `Not an average. Each figure is the checks passed, as a share of the checks it counts. The two engines test different success criteria, so together they settle more checks (${int(sample.score.passed + sample.score.failed)}) than either alone (${int(sample.engines.alfa.passed + sample.engines.alfa.failed)} and ${int(sample.engines.axe.passed + sample.engines.axe.failed)})${sample.engines.alfa.failed === sample.score.failed && sample.engines.axe.failed === sample.score.failed ? `, and the same ${int(sample.score.failed)} failures are a smaller share of the larger total` : ""}.`;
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
  ["/questions/", "Questions"],
  ["/technical/", "Technical details"],
  ["/compare/", "How it compares"],
  ["/built/", "How this was built"],
  ["/security/", "Security"],
  ["/whats-new/", "What’s new"],
  ["/scanner/", "The scanner"],
];

const W = config.instance.what;
const HELP = config.instance.homepageHelp;

// The bar at the foot of every window, the same as the app's (apps/web/app/utils/bar.ts). static/bar.js keeps the version and the status up to date.
const newest = execFileSync("git", ["log", "-1", "--format=%H %cI"], { cwd: ROOT, encoding: "utf8" }).trim().split(" ") as [string, string];
const newestAt = new Date(newest[1]).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", timeZoneName: "short" });
const BAR = `<nav class="bottombar" aria-label="${BAR_LABEL}" data-version="${esc(config.instance.version)}">
<ul>
<li>a11yblick <span id="bar-version">${esc(config.instance.version)}</span></li>
<li id="bar-commit">Last commit <a href="${REPO}/commit/${newest[0]}"><time datetime="${esc(newest[1])}">${newestAt}</time></a></li>
<li><a class="statusdot" id="bar-status" href="${config.instance.homepageApp}status"><span class="dot" aria-hidden="true"></span><span class="sr-only">Status: </span><span id="bar-word">${STATUS_WORDS.unknown}</span></a></li>
${barLinks("/", REPO).map((l) => `<li><a href="${l.href}">${l.label}</a></li>`).join("\n")}
<li class="totop"><a href="#top"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 1h20v4H2zM12 7l10 10h-6.5v6h-7v-6H2z" /></svg><span><span class="sr-only">Back to </span>top</span></a></li>
</ul>
</nav>`;

// Search engines cut a title at about 60 characters and a description at about 160 (test/head.test.ts).
const HOME_TITLE = "a11yblick: open-source website accessibility scanner";
const HOME_DESCRIPTION = "Tests whole websites against WCAG 2.1 A and AA with Siteimprove’s Alfa and Deque’s axe-core, and reports one score. Free, open source, self-hosted.";

/** What each page is, for search engines and AI tools (schema.org). The project is the author: no person is named. */
function about(path: string, title: string, description: string): string {
  const project = { "@type": "Organization", "@id": `${SITE}/#project`, name: "The a11yblick project", url: `${SITE}/`, sameAs: [REPO] };
  const graph: object[] = [
    project,
    { "@type": "WebSite", "@id": `${SITE}/#site`, name: "a11yblick", url: `${SITE}/`, inLanguage: "en", publisher: { "@id": project["@id"] } },
    { "@type": "WebPage", "@id": `${SITE}${path}`, url: `${SITE}${path}`, name: title, description, inLanguage: "en", isPartOf: { "@id": `${SITE}/#site` }, author: { "@id": project["@id"] }, dateModified: newest[1] },
  ];
  if (path === "/")
    graph.push({
      "@type": "SoftwareApplication",
      name: "a11yblick",
      description,
      url: `${SITE}/`,
      image: `${SITE}/og-image.png`,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Linux (Docker)",
      softwareVersion: config.instance.version,
      releaseNotes: `${SITE}/whats-new/`,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      author: { "@id": project["@id"] },
    });
  // "<" is escaped so that no text can end the element early.
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
}

/** Each page's address, title and description, for llms.txt. */
const described = new Map<string, [string, string]>();

function page(path: string, title: string, description: string, body: string, under: string = path): string {
  described.set(path, [title, description]);
  // The name at the left is the way home, so the row leaves "Home" to the folded menu.
  const nav = NAV.map(([href, label]) => `<li${href === "/" ? ' class="home"' : ""}><a href="${href}"${href === under ? (under === path ? ' aria-current="page"' : ' aria-current="true"') : ""}>${label}</a></li>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="author" content="The a11yblick project">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
${about(path, title, description)}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/archivo-black-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<script src="/theme.js"></script><script src="/bar.js" defer></script>${path === "/" ? '<script src="/figures.js" defer></script>' : ""}${path === "/samples/" ? '<script src="/tour.js"></script>' : ""}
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
${body}
</main>
<footer>
<p><strong>Questions, concerns, bugs, or access:</strong> file a ticket with ${esc(HELP)}. ${esc(config.notices.help)}</p>
<p>Automated tests detect some accessibility faults, not all of them. The score reports the results of automated tests on the pages that were scanned. It is not a determination that a site conforms to WCAG or complies with any law. A person must evaluate what automated tests cannot.</p>
<p>a11yblick is open source under the MIT license. Alfa is by Siteimprove (MIT); axe-core is by Deque (MPL 2.0); the Equal Access Checker is by IBM (Apache 2.0). a11yblick is not affiliated with any of them. This site sets no cookies and loads nothing from anyone else. The version and the status at the foot of the window, and the totals on the home page, are those of the project’s own installation, passed on by this site.</p>
</footer>
${BAR}
</div>
</body>
</html>
`;
}

// ------------------------------------------------------------------- pieces

// Automated testing is only part of a review: the app's own notice (HumanReview.vue), from the same words and the same counts.
const coverage = JSON.parse(readFileSync(`${ROOT}rule-map/coverage.json`, "utf8")) as { criteria: number; tested: number; untested: { id: string; title: string; level: string }[] };
const H = W.human;
const HUMAN_BRIEF = `<p class="human-brief"><span class="human-mark" aria-hidden="true">⚠</span><span><strong>${esc(H.heading)}</strong> Of ${coverage.criteria} WCAG 2.1 A and AA requirements, ${coverage.untested.length} are not addressed by the automated tests behind this score, and most of the others are tested only in part. Review by a person includes listening to the pages with a screen reader, such as NVDA or JAWS. <a href="/trust/#human">What a person must review</a></span></p>`;
const HUMAN = `<section id="human" class="human" aria-labelledby="human-h">
<h2 id="human-h" class="human-h"><span class="human-mark" aria-hidden="true">⚠</span><span>${esc(H.heading)}</span></h2>
<div class="human-body">
<p>${esc(H.text)}</p>
<div class="human-bar" aria-hidden="true"><span style="flex-grow:${coverage.tested}"></span><span style="flex-grow:${coverage.untested.length}"></span></div>
<div class="human-parts">
<div data-kind="tested"><p class="human-n">${coverage.tested} of ${coverage.criteria} requirements</p><p><strong>${esc(H.testedTitle)}</strong></p><p>${esc(H.tested)}</p></div>
<div data-kind="untested"><p class="human-n">${coverage.untested.length} of ${coverage.criteria} requirements</p><p><strong>${esc(H.untestedTitle)}</strong></p><p>${esc(H.untested)}</p></div>
</div>
<p>${esc(H.judgment)}</p>
<div class="human-reader"><p><strong>${esc(H.reader.title)}</strong></p><p>${esc(H.reader.text)}</p><p>${esc(H.reader.voicecap)} <a href="${H.reader.url}" rel="noopener noreferrer">${esc(H.reader.name)}</a></p></div>
<details><summary>The ${coverage.untested.length} requirements that a person must evaluate in full</summary>
<ul class="human-list small">${coverage.untested.map((c) => `<li>${c.id} ${esc(c.title)} (${c.level})</li>`).join("")}</ul></details>
<p class="small">A requirement is one WCAG 2.1 Level A or AA success criterion. 4.1.1 Parsing is not counted: the W3C now considers it always satisfied for HTML.</p>
<ul class="human-src small">${H.sources.map((s) => `<li>${esc(s.text)} <a href="${s.url}" rel="noopener noreferrer">${esc(s.name)}</a></li>`).join("")}</ul>
</div>
</section>`;

const ENGINES = `
<div class="cols">
<div>
<h3>Alfa</h3>
<p class="label">by Siteimprove · MIT license · version ${esc(proof.engines.alfa)}</p>
<p>Siteimprove’s own engine, published as open source. Siteimprove says of it: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">Siteimprove’s page on Alfa</a>; <a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">source</a>). a11yblick uses it unmodified. Its rules are named SIA-R1, SIA-R2 and so on, and those names are shown with its findings.</p>
<p>Alfa does not run inside the page. It tests a copy of the rendered page: its elements, computed styles and layout. Its rules are written in the W3C’s ACT Rules Format. It has rules that axe-core does not have. Where it cannot decide, it reports that it cannot tell.</p>
</div>
<div>
<h3>axe-core</h3>
<p class="label">by Deque · MPL 2.0 license · version ${esc(proof.engines.axe)}</p>
<p>axe-core is the engine that Deque develops and publishes as open source. Google’s Lighthouse uses it for its accessibility audit (<a href="https://developer.chrome.com/docs/lighthouse/accessibility/scoring" rel="noopener noreferrer">Google’s documentation</a>).</p>
<p>It runs inside the page, in the browser, and uses the browser’s own information about what is rendered. It has rules that Alfa does not have. Where it cannot decide, it reports the result as “incomplete”, for a person to review.</p>
</div>
</div>`;

const RECONCILE = `
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">What each combination of the two engines’ results becomes</caption>
<thead><tr><th scope="col">Alfa says</th><th scope="col">axe-core says</th><th scope="col">Result</th><th scope="col">The test that holds it</th></tr></thead>
<tbody>
<tr><td>Failed</td><td>Failed</td><td><strong>Failed.</strong> Both engines agree.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">fail + fail = fail, both engines agree<span class="sr-only"> (row 1)</span></a></td></tr>
<tr><td>Failed</td><td>Passed, or has no rule</td><td><strong>Failed.</strong> Labeled “Alfa only”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">a failure outweighs the other engine’s pass (union policy)<span class="sr-only"> (row 2)</span></a></td></tr>
<tr><td>Passed, or has no rule</td><td>Failed</td><td><strong>Failed.</strong> Labeled “axe-core only”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">a failure outweighs the other engine’s pass (union policy)<span class="sr-only"> (row 3)</span></a></td></tr>
<tr><td>Failed</td><td>Cannot tell</td><td><strong>Failed.</strong> Labeled “Alfa failed, axe-core unsure”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">fail + can’t tell = fail, the other engine unsure<span class="sr-only"> (row 4)</span></a></td></tr>
<tr><td>Cannot tell</td><td>Failed</td><td><strong>Failed.</strong> Labeled “axe-core failed, Alfa unsure”.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">fail + can’t tell = fail, the other engine unsure<span class="sr-only"> (row 5)</span></a></td></tr>
<tr><td>Cannot tell</td><td>Anything but failed</td><td><strong>Needs review.</strong> Not a failure. Counted as not yet passed.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">Alfa can’t tell + axe … = needs review<span class="sr-only"> (row 6)</span></a></td></tr>
<tr><td>Passed</td><td>Cannot tell</td><td><strong>Needs review.</strong> Not a failure. Counted as not yet passed.</td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">Alfa … + axe can’t tell = needs review<span class="sr-only"> (row 7)</span></a></td></tr>
<tr><td>Passed</td><td>Passed</td><td><strong>Passed.</strong></td><td class="small"><a href="${src("packages/scan-core/test/merge.test.ts")}">pass + pass = pass, both engines agree<span class="sr-only"> (row 8)</span></a></td></tr>
</tbody>
</table>
</div>`;

const engineTile = (name: string, e: EngineProof) => `
<div><dt>${name}, the engine, measured on the W3C’s test pages</dt><dd class="n">${int(e.correct)} <span>of ${int(e.cases)}</span></dd>
<dd class="t">This measures the engine, not a website. ${name} gave the W3C’s expected result on ${pct(e.correct, e.cases)} of the test pages for the ${e.rules} rules it covers. On the rest it could not tell (${e.couldNotTell}), missed an expected failure (${e.missed}) or reported a failure where none was expected (${e.falsePositives}). These limits are one reason that a second engine tests every page.</dd></div>`;

const TILES = `
<dl class="tiles">
<div><dt>W3C test cases</dt><dd class="n">${int(proof.act.run)}</dd><dd class="t">Test pages published by the W3C, each with an expected result. The engines are run on them before each release, to measure how often each gives the expected result.</dd></div>
${engineTile("Alfa", proof.act.alfa)}
${engineTile("axe-core", proof.act.axe)}
${proof.act.ibm ? engineTile("IBM Equal Access", proof.act.ibm).replace("These limits are one reason that a second engine tests every page.", "It is the cross-check: it makes no check pass or fail.") : ""}
<div><dt>pages with a known condition</dt><dd class="n">${proof.traps.held} <span>of ${proof.traps.total}</span></dd><dd class="t">Test pages built with a known condition, such as a firewall’s challenge page, a page that never finishes loading, or one defect repeated by a template. The expected result of each is written down, and the scanner must produce it.</dd></div>
<div><dt>real pages, scanned ${proof.recorded.runsEach} times each</dt><dd class="n">${proof.recorded.identical} <span>of ${proof.recorded.pages}</span></dd><dd class="t">Recorded pages from real government sites, replayed. This many gave exactly the same result every time.</dd></div>
<div><dt>automated tests</dt><dd class="n">${int(proof.tests.passed)} <span>of ${int(proof.tests.total)}</span></dd><dd class="t">They include tests that an issue is not recorded as fixed when its page could not be read.</dd></div>
<div><dt>a11yblick, scanned by itself</dt><dd class="n">${proof.selfScan.failures}</dd><dd class="t">Automated A or AA failures on its own ${proof.selfScan.screens} screens, in both themes. ${proof.selfScan.toReview} results on them need a person’s decision.</dd></div>
</dl>`;

const WONT = `
<ul class="list">
<li><strong>Record a fix without confirming it.</strong> An issue is recorded as fixed only when a completed scan has read its page and no longer finds it. If the tests themselves changed between the two scans, or if a dialog box had covered or uncovered the page, it is recorded as “no longer reported” instead. If the page failed to load, was blocked or kept changing, the issue stays open.</li>
<li><strong>Score a page that it recognizes as a firewall’s challenge page.</strong></li>
<li><strong>Alter a recorded result.</strong> What each scan found on each page is entered in a ledger in which each entry carries a hash of the one before it. The database refuses to alter an entry, and entries are kept for seven years by default. A person with full control of the server could replace the ledger; a hash kept elsewhere would reveal it. <a href="/technical/#ledger">How the ledger works</a></li>
<li><strong>Change a score without recording the cause.</strong> Engine, rule-map and formula versions are recorded on every scan, and a step in the trend caused by them is marked as such.</li>
<li><strong>State that a site conforms to WCAG or complies with a law.</strong> It reports an automated score. A determination of conformance requires evaluation by a person.</li>
<li><strong>Send findings to its developer.</strong> It runs on the server of the organization that uses it. Findings are not sent to its developer, to the engines’ publishers or to an AI service. If email is turned on, messages such as alerts pass through an outside mail service.</li>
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

interface Finding { id: string; severity: string; title: string; finding: string; mitigation: string; status: string; where: string }
interface Assessment { purpose: { lead: string; points: { title: string; what: string; where: string }[]; limit: string }; summary: string; strengths: { title: string; what: string; where: string }[]; concerns: { concern: string; answer: string }[]; watch: { title: string; now: string; next: string }[] }
interface Audit { id: string; date: string; number: number; title: string; audited: string; fixed: string | null; fixedAt?: string; brief: string[]; account: Account; addendum?: Addendum; scope: string; method: string; result: string; findings: Finding[]; held: string[]; assessment?: Assessment }
const audits = [...(JSON.parse(readFileSync(`${ROOT}security/audits.json`, "utf8")) as { audits: Audit[] }).audits].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
const between = (JSON.parse(readFileSync(`${ROOT}security/audits.json`, "utf8")) as { between: Between<Finding>[] }).between;
const countOf = (a: Audit, severity: string) => a.findings.filter((f) => f.severity === severity).length;
const openOf = (a: { findings: Finding[] }) => a.findings.filter((f) => f.status === "Open").length;
/** Of the audits and of what was found between them. */
const openNow = [...audits, ...between].reduce((n, a) => n + openOf(a), 0);

const WRAP = 'class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen"';
const CAPTION = 'class="label" style="text-align:left;padding:0.75rem 0 0.25rem"';
const SEVERITIES = ["Critical", "High", "Medium", "Low", "Informational"] as const;
/** The newest audits, in numbers; every word of them is on the Security page. */
const recentAudits = `<section class="plain" id="audits" aria-labelledby="audits-h">
<p class="label">Security</p>
<h2 id="audits-h">Recent security audits</h2>
<p class="lede" style="margin-top:1rem">The project has audited its own security ${audits.length} times since ${day(audits.at(-1)!.date)}. ${openNow === 0 ? "No finding is open." : `${plural(openNow, "finding")} open.`} No outside firm has audited the software.</p>
<div ${WRAP} style="margin-top:1.25rem">
<table data-uncounted="numbered">
<caption ${CAPTION}>The ${Math.min(5, audits.length)} newest audits, and the findings of each by severity</caption>
<thead><tr><th scope="col">Audit</th><th scope="col">Date</th>${SEVERITIES.map((x) => `<th scope="col">${x}</th>`).join("")}<th scope="col">Still open</th></tr></thead>
<tbody>
${audits.slice(0, 5).map((a) => `<tr><th scope="row">${a.number}</th><td>${day(a.date)}</td>${SEVERITIES.map((x) => `<td>${countOf(a, x)}</td>`).join("")}<td>${openOf(a)}</td></tr>`).join("\n")}
</tbody>
</table>
</div>
<div class="split" style="margin-top:2rem">
<div><h3>The newest audit, ${day(audits[0]!.date)}</h3></div>
<div>
<p><strong>Examined.</strong> ${esc(audits[0]!.scope)}</p>
<p><strong>Result.</strong> ${esc(audits[0]!.result)}</p>
<p><a href="/security/"><strong>Every audit, with each finding and the action taken</strong></a></p>
</div>
</div>
</section>`;

const files = `<section class="plain" id="files" aria-labelledby="files-h">
<div class="split">
<div><p class="label">Files</p><h2 id="files-h" style="font-size:1.75rem">Linked files are listed and graded, and are never in the score</h2></div>
<div>
<p>The score is about web pages only. Beside it, a11yblick keeps a list of the PDF, Word, Excel and PowerPoint files that a site’s pages visibly link to.</p>
<ul class="list">
<li><strong>The list</strong> gives each file’s name, the pages that link to it, and the date and size its server gives. A file that is no longer found is marked.</li>
<li><strong>The grade</strong> comes from a separate open-source program by the same developer, the File Accessibility Audit, where an instance of it is connected. Each file that can be graded gets a letter grade and a score out of 100, with a link to the full report. A file that cannot be graded shows the reason.</li>
<li><strong>Whose file it is.</strong> A file on the organization’s own servers is told apart from one on another organization’s server, which only that organization can correct.</li>
</ul>
<p>No grade and no number of files changes a site’s score. A file is known by the ending of its address, so a file without such an ending is not listed. To check one file, use <a href="${NOT_FILES.url}" rel="noopener noreferrer">${esc(NOT_FILES.name)}</a>.</p>
</div>
</div>
</section>`;

const roles = `<section class="plain" id="roles" aria-labelledby="roles-h">
<p class="label">Accounts</p>
<h2 id="roles-h">Four access levels</h2>
<p class="lede" style="margin-top:1rem">Accounts are by invitation. Each has one of four levels, and the server checks the level at every request. Two-step sign-in is required of everyone, at every level, and no setting turns it off: until a person has set it up, only their own account page opens. The access of an editor or an auditor ends by itself 30 days after the invitation is accepted, unless a superadmin chooses another period, from 3 to 365 days, or no end. Admins and superadmins have no end date.</p>
<div ${WRAP} style="margin-top:1.25rem">
<table>
<caption ${CAPTION}>What each access level can see and do</caption>
<thead><tr><th scope="col">Level</th><th scope="col">Sees</th><th scope="col">Can do</th><th scope="col">Cannot do</th></tr></thead>
<tbody>
<tr><th scope="row">Superadmin</th><td>Everything</td><td>Everything, including people and their access, the public summary, settings of the whole app, and deleting a site</td><td>Change or delete an entry in the scan ledger, or a note: the app offers no way to do it</td></tr>
<tr><th scope="row">Admin</th><td>Every site, and the admin screens</td><td>Add sites, change their settings, start full scans, rebuild a site, mark a finding as a false positive, and invite, change and remove editors and auditors</td><td>Invite, change or remove an admin or a superadmin, reset a password, change the public summary or settings of the whole app, or delete a site</td></tr>
<tr><th scope="row">Editor</th><td>The sites they are given</td><td>Scan what changed or single pages, decide what waits for a person, write notes, and download and share reports</td><td>Start full scans or rebuilds, change settings, or mark a finding as a false positive</td></tr>
<tr><th scope="row">Auditor</th><td>Every site: scores, issues, files, settings, evidence and the ledger</td><td>Read, print and download reports</td><td>Change or start anything</td></tr>
</tbody>
</table>
</div>
</section>`;

const planned = `<section class="plain" id="planned" aria-labelledby="planned-h">
<div class="split">
<div><p class="label">In progress</p><h2 id="planned-h" style="font-size:1.75rem">Planned, and not built yet</h2></div>
<div>
<p>a11yblick is still being developed. Two further audits are planned for every monitored site. <strong>Neither exists today,</strong> and no date is set for either.</p>
<ul class="list">
<li><strong>Content quality audit (planned).</strong> The reading level of the text, likely misspellings, links that lead nowhere, and pages that have not changed for a long time, each with the pages concerned.</li>
<li><strong>Performance audit (planned).</strong> How fast pages load, as measured by Google’s open-source Lighthouse and shown under Lighthouse’s name.</li>
</ul>
<p>Neither will change the accessibility score, which remains about WCAG 2.1 A and AA only.</p>
</div>
</div>
</section>`;

// How it compares. Every statement about another product is from its maker's
// own pages, read on COMPARED and linked under the table. What they do not
// say is "Not stated", never "No".
const COMPARED = "2026-12-28";
const NS = "Not stated";
const PRODUCTS = [
  { name: "a11yblick", by: "One developer, open source" },
  { name: "Siteimprove", by: "" },
  { name: "Axe Monitor", by: "By Deque" },
  { name: "Silktide", by: "" },
  { name: "Pope Tech", by: "" },
  { name: "Pa11y Dashboard", by: "The Pa11y project, open source" },
];
const COMPARISON: [string, string, string, string, string, string, string][] = [
  ["Testing engine", "Alfa and axe-core on every page, with IBM’s Equal Access as a cross-check", "Alfa", "axe-core", "Its own catalog of checks", "WAVE", "HTML_CodeSniffer by default; the Pa11y tool it uses also supports axe-core"],
  ["Repeated scans", "Scheduled; finds the pages of a site from its sitemap or links", "Yes: monitors sites as they change", "Site-wide scanning, with progress over time", "Yes, on a schedule", "Weekly, monthly or quarterly", "On a schedule, for the addresses entered"],
  ["PDF files", "Listed. Graded by a separate program where one is connected. Never in the score", "Yes", "Yes", "Yes", "Optional add-on", NS],
  ["Pages that need a sign-in", "No", "Yes", NS, NS, "Yes, from the Business Plus plan", NS],
  ["Content quality, such as spelling or broken links", "Planned, not built", "Yes", NS, "Yes", "Broken links: “Coming Soon”", NS],
  ["Page speed", "Planned, not built", "Yes, in its website report", NS, "Yes", NS, NS],
  ["Access levels", "Four: superadmin, admin, editor, auditor", NS, NS, "Role-based permissions", "Yes: for example view only, scan and review, admin", "A read-only setting for the whole dashboard"],
  ["Testing or training by the maker’s own experts", "No", "Yes", "Yes, as services", "Training", "Training and consultation, by plan", NS],
  ["Can run on the organization’s own server", "Yes; there is no hosted version", NS, NS, NS, NS, "Yes"],
  ["Source code", "Public, MIT license", "The engine is public; the product: not stated", "The engine is public; the product: not stated", NS, NS, "Public, GPL 3.0 license"],
  ["Price", "No license fee. The organization provides the server and staff time", NS, NS, "By quote", "Free for 25 pages; paid plans from $25 a month, billed annually", "No license fee. The organization provides the server and staff time"],
];
const SOURCES: [string, [string, string][]][] = [
  ["Siteimprove", [["Accessibility", "https://www.siteimprove.com/platform/accessibility/"], ["Platform", "https://www.siteimprove.com/platform/"], ["Website report", "https://www.siteimprove.com/digital-insights-report/"], ["About Alfa", "https://alfa.siteimprove.com/code-checker/faq"]]],
  ["Deque", [["Axe Monitor", "https://www.deque.com/axe/monitor/"], ["Axe-core", "https://www.deque.com/axe/axe-core/"]]],
  ["Silktide", [["Governance", "https://silktide.com/governance/"], ["Pricing", "https://silktide.com/pricing/"]]],
  ["Pope Tech", [["Features", "https://www.pope.tech/websites/features"], ["Pricing", "https://www.pope.tech/websites/pricing"]]],
  ["Pa11y", [["Pa11y Dashboard", "https://github.com/pa11y/pa11y-dashboard"], ["Pa11y Webservice", "https://github.com/pa11y/pa11y-webservice"], ["Pa11y", "https://github.com/pa11y/pa11y"]]],
];
const compare = page(
  "/compare/",
  "How a11yblick compares with similar products · a11yblick",
  "a11yblick beside Siteimprove, Axe Monitor, Silktide, Pope Tech and Pa11y Dashboard: what each maker says its product does, with sources.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">Similar products</p>
<h1 class="display">How it compares</h1>
<p class="lede" style="margin-top:1.5rem">a11yblick is narrower than a commercial platform such as Siteimprove or Silktide. It tests web pages against WCAG 2.1 A and AA, keeps the evidence, and runs on the organization’s own server without a license fee. It does not scan pages that need a sign-in, and has no support contract.</p>
</div>
<section class="plain" aria-labelledby="cmp-h">
<h2 id="cmp-h" style="font-size:1.75rem">What each maker says its product does</h2>
<p>Read on ${day(COMPARED)}, on the makers’ own pages listed below the table. “Not stated” means that those pages do not say; it does not mean that the product lacks the function. The products were not tested side by side, and the table ranks none of them. It is a selection: other products exist.</p>
<div ${WRAP} style="margin-top:1.25rem">
<table class="compare">
<caption ${CAPTION}>a11yblick and five similar products, ${day(COMPARED)}</caption>
<thead><tr><th scope="col">Function</th>${PRODUCTS.map((p) => `<th scope="col">${esc(p.name)}${p.by ? `<br><span class="muted" style="font-weight:400">${esc(p.by)}</span>` : ""}</th>`).join("")}</tr></thead>
<tbody>
${COMPARISON.map(([what, ...cells]) => `<tr><th scope="row">${esc(what)}</th>${cells.map((c) => `<td${c === NS ? ' class="muted"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("\n")}
</tbody>
</table>
</div>
</section>
<section class="plain" aria-labelledby="src-h">
<div class="split">
<div><h2 id="src-h" style="font-size:1.75rem">Sources, and how to check</h2></div>
<div>
<ul class="list">
${SOURCES.map(([who, links]) => `<li><strong>${esc(who)}:</strong> ${links.map(([t, u]) => `<a href="${u}" rel="noopener noreferrer">${esc(t)}</a>`).join(", ")}</li>`).join("\n")}
</ul>
<p>Products and prices change. Before a decision, ask each maker. To report an error in this table, <a href="${REPO}/issues">open an issue</a>.</p>
<p>Scores from different products are not comparable, because each calculates its score differently. <a href="/built/#check">How to compare results on one page</a></p>
<p>a11yblick is not affiliated with any of these companies or projects. The product names are the trademarks of their owners.</p>
</div>
</div>
</section>`,
);
const compared = `<section class="plain" id="compared" aria-labelledby="compared-h">
<div class="split">
<div><p class="label">Similar products</p><h2 id="compared-h" style="font-size:1.75rem">How it compares</h2></div>
<div>
<p>A table sets a11yblick beside Siteimprove, Axe Monitor, Silktide, Pope Tech and Pa11y Dashboard, function by function. Each statement about another product is from its maker’s own pages, which are linked. It also shows what a11yblick does not do.</p>
<p><a href="/compare/"><strong>See the comparison table</strong></a></p>
</div>
</div>
</section>`;

// The totals of the project's own installation, as they are while this is built, with the time they were counted;
// static/figures.js keeps them up to date. Without an answer the site is built all the same, and the section waits for the script.
interface Totals { at: string; since: string; checks: number; pages: number; files: number }
async function totals(): Promise<Totals | null> {
  try {
    const now = (await (await fetch(`${config.instance.homepageApp}api/public/figures`, { signal: AbortSignal.timeout(8000) })).json()) as Totals;
    const whole = [now.checks, now.pages, now.files].every((n) => Number.isSafeInteger(n) && n >= 0);
    return whole && !Number.isNaN(Date.parse(now.at)) && !Number.isNaN(Date.parse(now.since)) ? now : null;
  } catch {
    return null;
  }
}
const now = await totals();
if (!now) console.log("The installation gave no totals: the home page shows them once its script gets an answer.");
const when = (iso: string | undefined, how: Intl.DateTimeFormatOptions) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: config.instance.timeZone, ...how }) : "");
const time = (id: string, iso: string | undefined, how: Intl.DateTimeFormatOptions = {}) => `<time id="${id}"${iso ? ` datetime="${esc(new Date(iso).toISOString())}"` : ""}>${when(iso, how)}</time>`;
const figures = `<section class="figures" id="figures" aria-labelledby="figures-h" data-zone="${esc(config.instance.timeZone)}"${now ? "" : " hidden"}>
<h2 id="figures-h">a11yblick in numbers</h2>
<p class="figures-lede">Totals of the project’s own installation, which monitors live websites. <strong>Last updated ${time("figures-at", now?.at, { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}.</strong> While this page is open they are brought up to date once a minute.</p>
<ul>
<li><p class="big" id="figures-checks">${now ? int(now.checks) : ""}</p><h3>Accessibility checks made</h3><p>Each check asks whether one web page meets one requirement of WCAG 2.1 A or AA. It ends as passed, failed, or referred to a person.</p></li>
<li><p class="big" id="figures-pages">${now ? int(now.pages) : ""}</p><h3>Web pages tested</h3><p>One website can have thousands of pages, and each page is tested on its own. Counted since ${time("figures-since", now?.since)}. A page that is tested again counts again.</p></li>
<li><p class="big" id="figures-files">${now ? int(now.files) : ""}</p><h3>Documents found</h3><p>PDF, Word, Excel and PowerPoint files that the web pages link to. They are listed, and are never in a website’s score.</p></li>
<li><p class="big"><span class="sr-only">${proof.traps.held} of ${proof.traps.total}</span><span aria-hidden="true">${proof.traps.held}<span class="of">/</span>${proof.traps.total}</span></p><h3>Trap pages judged correctly</h3><p>Test pages built with a known condition, such as a planted fault. The expected result of each is written down, and the scanner must produce it. <a href="/proof/">See the proof</a></p></li>
<li><p class="big">${int(proof.tests.passed)}</p><h3>Tests of the software itself</h3><p>${proof.tests.passed === proof.tests.total ? "All of them passed" : `${int(proof.tests.passed)} of ${int(proof.tests.total)} passed`} when they were last counted, on ${day(proof.countedOn.slice(0, 10))}. They are run before each release. <a href="/technical/">How it is tested</a></p></li>
<li><p class="big">100%</p><h3>Open source</h3><p>All of a11yblick’s code is on <a href="${REPO}">GitHub</a>. Anyone can read it, or run it on a server of their own.</p></li>
</ul>
</section>`;

const home = page(
  "/",
  HOME_TITLE,
  HOME_DESCRIPTION,
  `
<div class="hero">
<div class="block">
<p class="label"><span>Accessibility scanner for websites</span><span>WCAG 2.1 A/AA</span></p>
<h1>Two engines, cross-checked by a third. One score.</h1>
<p class="tagline">${esc(W.tagline)}</p>
<p><strong>${esc(PITCH)}</strong></p>
<p>It runs two open-source engines, Alfa by Siteimprove and axe-core by Deque, on a schedule and on the organization’s own server. There is no license fee.</p>
<p><a href="/samples/"><strong>See sample reports</strong></a> · <a href="/trust/">How the score is made</a> · <a href="/built/">How this was built</a> · <a href="#install">How to install it</a></p>
</div>
<div class="outline" role="group" aria-label="An example: the first score of a real website">
<p class="label">Automated WCAG 2.1 AA score · a real website’s first</p>
<div>
<p class="big" data-band="${band(example.score.score)}">${one(example.score.score)}</p>
<p class="small muted">A government website, on ${exampleDay}, by the formula used on that date, which left out checks waiting for a person. Of ${int(example.score.passed + example.score.failed)} checks, each of one requirement on one web page, ${int(example.score.passed)} passed and ${int(example.score.failed)} failed.</p>
</div>
<div class="alone">
<p class="label">The combined score, and each engine alone</p>
<p><span>Combined, the score<br><small>${int(example.score.passed)} of ${int(example.score.passed + example.score.failed)} checks passed</small></span><strong>${one(example.score.score)}</strong></p>
<p><span>Alfa alone<br><small>${int(example.engines.alfa.passed)} of ${int(example.engines.alfa.passed + example.engines.alfa.failed)} checks passed</small></span><strong>${one(example.engines.alfa.score)}</strong></p>
<p><span>axe-core alone<br><small>${int(example.engines.axe.passed)} of ${int(example.engines.axe.passed + example.engines.axe.failed)} checks passed</small></span><strong>${one(example.engines.axe.score)}</strong></p>
<p class="small muted">Not an average. The two engines test different requirements, so together they settle more checks than either alone. A failure reported by either engine is counted, subject to two published exceptions.</p>
</div>
<dl>
<div><dt>web pages</dt><dd>${int(example.score.pages)}</dd></div>
</dl>
</div>
</div>

${figures}

${HUMAN}

<div class="note"><span class="tag">In progress · version ${esc(config.instance.version)}</span><p>a11yblick is still being developed. This is the current release, in use on one server to monitor live websites. Version 1.0 was released in December 2026. The software has not yet completed two weeks of unattended operation, and its results have not yet been compared with a full evaluation of real pages by a person. <a href="/whats-new/">What’s new</a></p></div>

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
<p class="label">Functions</p>
<h2 id="ent-h">What the software provides</h2>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Requirements, and how a11yblick addresses each</caption>
<thead><tr><th scope="col">Requirement</th><th scope="col">In a11yblick</th></tr></thead>
<tbody>
<tr><th scope="row">Whole-site monitoring</th><td>Scheduled scans of the pages found from a site’s sitemap or links, with quick scans of pages that changed.</td></tr>
<tr><th scope="row">Rule engines</th><td>Two on every page: Alfa, the open-source engine that powers the Siteimprove Accessibility product, and axe-core, the engine that Google’s Lighthouse uses for its accessibility audit.</td></tr>
<tr><th scope="row">A defined score</th><td>WCAG 2.1 Levels A and AA only. Best practices and other advice are not counted.</td></tr>
<tr><th scope="row">Progress over time</th><td>Every score is kept, with the date and the cause of each change.</td></tr>
<tr><th scope="row">Work lists</th><td>Findings grouped by success criterion, marked content or code, with the fix, and a CSV of every page and element.</td></tr>
<tr><th scope="row">Evidence for auditors and counsel</th><td>A hash-chained ledger of page results, kept for seven years by default, which can be verified on demand; a printable record for each site.</td></tr>
<tr><th scope="row">Linked files</th><td>A list of the PDF, Word, Excel and PowerPoint files that pages link to, each graded where a File Accessibility Audit instance is connected. Never in the score. <a href="#files">Files</a></td></tr>
<tr><th scope="row">Accounts and oversight</th><td>Accounts by invitation, <a href="#roles">four access levels</a>, two-step sign-in for everyone, sign-in limits, and an audit log of changes.</td></tr>
<tr><th scope="row">Security</th><td>The project’s own security audits, published with every finding and the action taken. No outside firm has audited it. <a href="#audits">Recent audits</a></td></tr>
<tr><th scope="row">Custody of data</th><td>Findings are kept on the organization’s own server and are not sent to the developer or to the engines’ publishers.</td></tr>
<tr><th scope="row">Price</th><td>No license fee; the source is under the MIT license. The organization provides the server and the staff time.</td></tr>
</tbody>
</table>
</div>
<p style="margin-top:1rem">a11yblick does not include search-engine or marketing tools, or a support contract. Audits of content quality and of performance are <a href="#planned">planned, and not built yet</a>. No automated tool tests all of WCAG. Questions that the engines raise and cannot settle are listed for a person to review.</p>
</section>

${planned}

${compared}

<section class="plain" aria-labelledby="what-h">
<p class="label">What it does</p>
<h2 id="what-h">It identifies faults, the pages they are on, and how to correct them</h2>
<div class="cols">
<div><h3>Scans whole sites</h3><p>From the sitemap, or by following links. Full scans on a schedule, quick ones for pages that changed, and a single page on demand. </p></div>
<div><h3>Verifies a correction</h3><p>Beside every issue and every page is a Scan again button. It reads just those pages; an issue no longer found is recorded as fixed, the score is updated, and the change is kept in the site’s record.</p></div>
<div><h3>Groups what it finds</h3><p>One defect repeated by a template is recorded as one issue. Issues are listed under the WCAG success criterion they fail, each with the exact address of the pages it is on; each affected element is listed.</p></div>
<div><h3>Indicates who can correct it</h3><p>Each issue is marked likely content (an editor can fix it) or likely code (a developer must), with what is wrong and how to fix it in plain words.</p></div>
<div><h3>Downloads as CSV</h3><p>One file for a site or for all of them: the success criterion, the page address, the element, the fix. Rows stand on their own, for people and for coding assistants.</p></div>
<div><h3>Separates tests from judgment</h3><p>What the engines raise and cannot settle is listed under Needs review. A reviewer’s decision is recorded with that person’s identity and the date, and is not presented as a test result.</p></div>
<div><h3>Restricts access</h3><p>Detailed findings require a sign-in, and accounts are by invitation. There is no public sign-up. The scanner reaches the internet only through a proxy that refuses private addresses.</p></div>
</div>
${shot("overview-real.png", "The overview of the site Accessibility File Auditor in a11yblick: a score of 100.0 in green, the 12 pages and 131 checks it is made of, no result waiting for review, and one part of the address left out by the site’s settings.", "The overview of a real site, <a href=\"https://audit.icjia.app/\">audit.icjia.app</a>, as it stood on December 27, 2026. The score is a number, set large, with what it is made of written underneath.")}
</section>

${files}

${roles}

${recentAudits}

<section aria-labelledby="engines-h">
<p class="label">Two engines</p>
<h2 id="engines-h">Each page is tested by two engines from separate organizations</h2>
<p class="lede">Neither was written by a11yblick’s developer. Both are open source, and their rules are public.</p>
${ENGINES}
<div class="split" style="margin-top:3rem">
<div><h3>One score, not two</h3></div>
<div>
<p>a11yblick combines the two engines’ results element by element and calculates one score. A failure reported by either engine is counted, subject to two published exceptions, and each issue states which engine found it. Two additional tests were written for a11yblick: an image whose description is only its file name fails 1.1.1, as the W3C’s technique F30 says it should, and a page that sets only one of text color and background color fails 1.4.3, as technique F24 says. What each engine reports alone is shown beside the score, never in its place. The two engines test different sets of rules, so their figures are not comparable with each other.</p>
<p><strong>A third engine is used as a cross-check.</strong> IBM’s Equal Access Checker tests the same page after the results of Alfa and axe-core have been combined, and cannot make a check pass or fail. What it alone reports about Level A or AA is referred to a person. Until that person has decided, the check concerned is counted as not yet passed, which lowers the score, and not as failed.</p>
<p><a href="/trust/#engines">Why the engines’ results can differ, and how they are combined</a></p>
</div>
</div>
${shot("issues.png", "The Issues screen: issues grouped under WCAG success criteria such as 1.1.1 Non-text Content, each with the address of the page it is on, its pages, elements, which engine found it and a Scan again button.", "Issues, grouped under the success criterion they fail, each with the page it is on, which engine found it, and a button to scan it again once it is fixed. The site in this picture is invented, with faults planted in it.")}
</section>

<section aria-labelledby="proof-h">
<p class="label">Can I trust this?</p>
<h2 id="proof-h">Measured results of the software’s own tests</h2>
<p class="lede">These figures are written by the software’s tests when they run; none is entered by hand.</p>
<div class="counted"><p class="label" style="margin:0">The figures below were recorded on</p><p class="when">${day(proof.countedOn)}</p></div>
${TILES}
<div class="actions"><a class="button" href="/trust/">How the score is made</a><a class="button ghost" href="/samples/?tour=start">Take the guided tour of a sample report</a></div>
</section>

<section aria-labelledby="wont-h">
<div class="split">
<div><p class="label">Design constraints</p><h2 id="wont-h">What the software is designed not to do</h2></div>
<div>${WONT}</div>
</div>
</section>

<section id="install" aria-labelledby="run-h">
<div class="split">
<div><p class="label">Run it</p><h2 id="run-h">Installation</h2></div>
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
interface Tally { score: number | null; passed: number; failed: number; /** checks that wait for a person: not failed, and counted as not yet passed. An engine alone has none */ waiting?: number }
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
const wave = (t: Trap) => (t.live ? `<p><a class="button ghost" href="https://wave.webaim.org/report#/${SITE}${live(t)}" rel="noopener noreferrer">Cross-check with WebAIM’s WAVE${named(t)}</a></p>` : "");
const reportedBy = (by: string[]) => (by.length === 0 ? "a11yblick’s own check; neither engine" : by.length === 2 ? "both engines" : by[0] === "alfa" ? "Alfa only" : "axe-core only");
const card = (t: Trap, rest: string) => `<li class="trap"><img src="/trap-pages/${t.trap}-${t.page}.png" width="560" height="300" alt="" loading="lazy">
<div><h3>${esc(t.title)}</h3><p>${esc(t.plain)}</p>${t.fix ? `<p><strong>What to fix:</strong> ${esc(t.fix)}</p>` : ""}${rest}</div></li>`;
const pooled = (name: string, who: keyof Trio, last = false) => {
  const { broken, repaired } = shown.composite;
  const cells = (t: Tally) => `<td>${t.failed} of ${t.passed + t.failed + (t.waiting ?? 0)}</td><td>${figure(t.score)}</td>`;
  return `<tr${last ? ' class="total"' : ""}><th scope="row">${name}</th>${cells(broken[who])}${cells(repaired[who])}</tr>`;
};
const proofPage = page(
  "/proof/",
  "Proof: results on pages with known faults · a11yblick",
  "Test pages with deliberate accessibility faults, the result from each engine, the correction, and a way to verify each result with an unrelated checker.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">a11yblick · Proof</p>
<h1 class="display">Results on pages<br><span class="accent">with known faults</span></h1>
<p class="lede" style="margin-top:1.5rem">This page shows how the scanner performs on faults that are known to be present. Each test page contains a deliberate fault. The result from each engine is given with it, and so is a way to verify it independently.</p>
</div>

${HUMAN_BRIEF}

<section aria-labelledby="how-h">
<div class="split">
<div><p class="label">One page, worked out</p><h2 id="how-h">How a page is scored</h2></div>
<div>
<p>Take the first page below, ${esc(flyer.title.charAt(0).toLowerCase() + flyer.title.slice(1))}. ${flyer.scores!.combined.passed + flyer.scores!.combined.failed} WCAG 2.1 A and AA requirements could be tested on it. It passed ${flyer.scores!.combined.passed} and failed ${flyer.scores!.combined.failed}.</p>
<p class="sum"><span class="sr-only">The sum: </span>${flyer.scores!.combined.passed} ÷ ${flyer.scores!.combined.passed + flyer.scores!.combined.failed} = ${figure(flyer.scores!.combined.score)}</p>
<p>A site’s score is calculated in the same way over all its pages: the tests passed, divided by the tests passed, failed and waiting for a person. No test is weighted. A test that waits for a person is not a failure, and counts as not yet passed. A person cannot enter a score. A reviewer can mark a reported failure as incorrect, with a written reason, and a test counts as passed when every failure behind it has been marked in this way and no question about it is open.</p>
<p>These pages are small, and most contain one fault, so a page with a fault can still have a high score. No page with a deliberate Level A or AA fault received a combined score of 100.</p>
</div>
</div>
</section>

<section aria-labelledby="all-h">
<p class="label">All together</p>
<h2 id="all-h">${shown.composite.pages} test pages, scored together as one site</h2>
<p>Each page contains at least one deliberate failure of WCAG 2.1 Level A or AA. Each also has a repaired copy, in which that fault has been corrected.</p>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen"><table data-uncounted="figures">
<caption class="sr-only">The pages with faults and their repaired copies, by checker</caption>
<thead><tr><th scope="col">Tested by</th><th scope="col">Tests failed, with fault</th><th scope="col">Score, with fault</th><th scope="col">Tests failed, repaired</th><th scope="col">Score, repaired</th></tr></thead>
<tbody>
${WHO.map(([who, name, maker]) => pooled(`${name} alone <span class="muted">by ${maker}</span>`, who)).join("\n")}
${pooled("Combined: the score", "combined", true)}
</tbody></table></div>
</section>

<section aria-labelledby="each-h">
<p class="label">Page by page</p>
<h2 id="each-h">What is wrong, and what to fix</h2>
<p>The red outline is added to the picture to show where the fault is. The pages were made for testing and have no other content.</p>
<p><strong>Independent verification.</strong> Most entries have a button that opens the same page in WAVE, a free checker from WebAIM that is not connected with a11yblick. WAVE has its own score, out of 10 and calculated differently, so the faults should be compared and not the scores. No checker tests everything: WAVE may miss a fault shown here, or report a point that is not counted here. The repaired copy can be tested in the same way.</p>
<ul class="traps">
${faulty
  .map((t) =>
    card(
      t,
      `<p class="small"><strong>Fails:</strong> ${failsOf(t)}</p>
<dl class="trap-scores">${WHO.map(([who, name]) => `<div><dt>${name}</dt><dd>${figure(t.scores![who].score)}</dd></div>`).join("")}<div><dt>Combined</dt><dd>${figure(t.scores!.combined.score)}</dd></div><div><dt>Repaired copy</dt><dd>${figure(t.repaired.combined.score)}</dd></div></dl>
${wave(t)}
<details class="small"><summary>The code at fault${named(t)}</summary>${t.found.map((f) => `<p><code>${esc(f.snippet)}</code><br>Reported by ${reportedBy(f.by)}</p>`).join("")}</details>
<p class="small">${t.live ? `<a href="${live(t)}">Open the page with the fault${named(t)}</a> · <a href="${live(t, "twin")}">Open the repaired copy${named(t)}</a> · ` : ""}<a href="${src(`corpus/traps/pages/${t.trap}/${t.page}.html`)}">Its code${named(t)}</a></p>`,
    ),
  )
  .join("\n")}
</ul>
</section>

<section aria-labelledby="none-h">
<p class="label">Not read, not scored</p>
<h2 id="none-h">Pages that receive no score</h2>
<p>No score is calculated for a page that could not be read.</p>
<ul class="traps">
${unscored.map((t) => card(t, `<p><strong>No score.</strong> ${t.status === "blocked" ? "Blocked: the real page was never seen." : "Unstable: the page never settled."}</p><p class="small"><a href="${src(`corpus/traps/pages/${t.trap}/${t.page}.html`)}">Its code${named(t)}</a></p>`)).join("\n")}
</ul>
</section>

<section aria-labelledby="ok-h">
<p class="label">The limits</p>
<h2 id="ok-h">No failure, but a question unresolved</h2>
<p>Some questions cannot be settled by automated tests and are referred to a person. A test with such a question is not counted as failed. It counts as not yet passed, so the page’s score is lower until a person has settled it. A score of 100 is not a determination that a page conforms to WCAG, because much of the standard can be evaluated only by a person.</p>
<ul class="traps">
${waiting.map((t) => card(t, `<p><strong>Score:</strong> ${figure(t.scores!.combined.score)}</p>${wave(t)}<p class="small"><a href="${src(`corpus/traps/pages/${t.trap}/${t.page}.html`)}">Its code${named(t)}</a></p>`)).join("\n")}
</ul>
</section>

<section aria-labelledby="self-h">
<p class="label">Independent verification</p>
<h2 id="self-h">How to verify these results</h2>
<ul class="list">
<li><strong>The engines were developed by other organizations.</strong> Alfa ${esc(shown.engines.alfa)} is Siteimprove’s and axe-core ${esc(shown.engines.axe)} is Deque’s. Both are open source and used unmodified. Either can be run on the same page, and the results compared. Two scored tests were written for a11yblick, and they can only add failures: an image whose only description is its file name (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F30">technique F30</a>), and a page that sets only one of text color and background color (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F24">technique F24</a>). The W3C lists both as failures.</li>
<li><strong>A third engine is used as a cross-check.</strong> IBM’s <a href="https://www.ibm.com/able/toolkit/tools/">Equal Access Checker</a> tests every page after the other two. It cannot make a test pass or fail. What it alone reports about Level A or AA is referred to a person. Until that person has decided, the check concerned is counted as not yet passed, and the page cannot score 100. IBM also offers it as a free browser extension.</li>
<li><strong>An unrelated checker is available.</strong> <a href="https://wave.webaim.org/">WAVE</a>, from WebAIM, is free, has an engine of its own and has no part in a11yblick.</li>
<li><strong>The figures are verified before each release.</strong> The test pages are scanned again. If a fault is missed, or a figure on this page differs from the new run, the release checks fail.</li>
<li><strong>The W3C’s test cases are also used.</strong> Both engines are also run on test pages published by the W3C, which publishes WCAG. Those results, including the errors, are on <a href="/trust/">Can I trust this?</a></li>
</ul>
<p class="small muted">Last changed ${day(shown.countedOn)}. These pages show that the scanner detects the faults placed in them. They do not show that it detects every fault that a page can have. No automated tool does.</p>
</section>
`,
);

const trust = page(
  "/trust/",
  "Can I trust this? · a11yblick",
  "How a11yblick's score is made, what Alfa and axe-core each are, why their results can differ, how they are combined, and what the software’s tests measured.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">a11yblick · Automated WCAG 2.1 AA score</p>
<h1 class="display">How the score is made,<br><span class="accent">and how to verify it.</span></h1>
<p class="lede" style="margin-top:1.5rem">The figures on this page are written by the software’s own tests when they run; none is entered by hand. The method and the source code are public. The two engines that produce the score were developed by other organizations. Two additional tests were written for a11yblick, and they can only add failures: an image whose only description is its file name, and a page that sets only one of text color and background color.</p>
</div>

<div class="counted"><p class="label" style="margin:0">The figures below were recorded on</p><p class="when">${day(proof.countedOn)}</p></div>
${TILES}
<p class="small muted" style="margin-top:1.5rem">Each engine gave the expected result in most cases, and none did so in every case. In an installed copy, this page also shows that installation’s own counts.</p>

${HUMAN}

<section aria-labelledby="one-h">
<div class="split">
<div><p class="label">What it measures</p><h2 id="one-h">Definition of the score</h2></div>
<div>
<p class="lede">The Automated WCAG 2.1 AA score is the percentage of checks confirmed as passed.</p>
<p>A check is one WCAG 2.1 level A or AA success criterion on one scanned page. Each check is counted as passed, as failed, or as waiting for a person while a question about it is open. A check that waits is not a failure. It counts as not yet passed, so the score rises when a person settles it as passed. Best practices, AAA criteria and criteria new in WCAG 2.2 are recorded, and shown only for a site whose settings ask for them; they do not affect the score. A score of 100 is shown only when every page in scope has been read, no page opened with a dialog box that left the rest of it partly untested, no counted check failed, no reported Level A or AA question remains unresolved, and no third-party content that the site links to or shows still needs a person. Otherwise the score is 99.9 at most, however small the share that is left.</p>
<p>The score is not a determination that a site conforms to WCAG. Automated tests can evaluate only part of the standard. A person must evaluate, for example, whether alternative text is meaningful, whether the page can be operated by keyboard, and whether captions are accurate. Each site’s overview lists the criteria that no automated check covers.</p>
</div>
</div>
</section>

<section id="engines" aria-labelledby="engines-h">
<p class="label">The two engines</p>
<h2 id="engines-h">Two testing engines from separate organizations</h2>
<p class="lede">Every page is tested by Alfa and by axe-core. Neither was written by a11yblick’s developer. Both are open source, and their rules are public.</p>
${ENGINES}
<div class="split" style="margin-top:3rem">
<div><h3>Why their results can differ</h3></div>
<div>
<ul class="list">
<li><strong>They have different rules.</strong> A failure that only one engine has a rule for is reported by that engine alone.</li>
<li><strong>They examine the page differently.</strong> Alfa tests a copy of the page; axe-core tests the page in the browser. Text over a background image, for example, may be evaluated differently.</li>
<li><strong>They interpret the requirements separately.</strong> Each organization decides which elements a rule applies to, and which criterion a failure is assigned to.</li>
<li><strong>They differ in when they decline to decide.</strong> One may report a failure where the other reports that it cannot tell.</li>
</ul>
<p>Where the engines differ, the difference is recorded with the result, so that a reviewer can examine it.</p>
</div>
</div>
<div class="split" id="third">
<div><h3>A third engine, used as a cross-check</h3><p class="small muted">It makes no check pass or fail.</p></div>
<div>
<p>After Alfa and axe-core have tested a page, IBM’s <a href="https://github.com/IBMa/equal-access">Equal Access Checker</a> tests the same page. IBM develops it separately, with its own rules, and it is used unmodified. One of its rules, which looks for a visible keyboard focus outline, is switched off. That rule cannot report a failure, and it is very slow on large style sheets.</p>
<ul class="list">
<li><strong>It cannot make a check pass or fail.</strong> It runs after the results of Alfa and axe-core have been combined. While a problem about Level A or AA that it alone reports is undecided, the check concerned is counted as not yet passed, which lowers the score, and not as failed. An automated test compares a page scanned with it and without it: the failed checks must be the same, and a check may leave the passed ones only while a question about it is open.</li>
<li><strong>Its results are shown beside the score</strong> to signed-in users, with how often they agree with the score and where they differ.</li>
<li><strong>What it alone reports is referred to a person,</strong> under Needs review. The check concerned is not failed by it, and counts as not yet passed until the person decides.</li>
<li><strong>Why it is kept separate.</strong> Adding an engine to the score would change scores although nothing on the websites had changed. Kept separate, it serves as a check on the score.</li>
</ul>
<p class="small muted">Agreement between the engines does not prove that a page has no faults. No automated tool can test all of WCAG, and all three engines can miss the same fault.</p>
</div>
</div>
<div class="split">
<div><h3>How the results are combined</h3><p class="small muted">Element by element, before anything is counted.</p></div>
<div>
${RECONCILE}
<p style="margin-top:1.25rem"><strong>A failure reported by either engine is counted,</strong> subject to the two exceptions below. Where only one engine reported a failure, the issue says so and gives the engine’s own rule name.</p>
<p><strong>First exception: rules shown to be unreliable.</strong> Engine rules are run against the W3C’s published test cases, where cases exist for them. A rule that reports a failure where the W3C’s published answer is “passed” is marked low-trust. A failure that only such rules report is referred to a person instead of being counted. At present ${proof.act.lowTrustRules} ${proof.act.lowTrustRules === 1 ? "rule is" : "rules are"} treated in this way.</p>
<p><strong>Second exception: the W3C’s own rule passes the element.</strong> The list is public, and <a href="/technical/#exceptions">every case is published with its reason</a>. It does not apply when the other engine also fails the element.</p>
<p><strong>A site has one score: the combined one.</strong> What each engine reports by itself is shown beside it, and so is how many of the failed checks each engine found. The two engines’ figures are not comparable with each other, because the engines test different sets of rules. The combined score is calculated over every check counted as passed or as failed once the two engines’ results are combined, so it can be higher or lower than either engine’s own figure.</p>
</div>
</div>
${shot("trust.png", "The “Can I trust this?” page inside a11yblick, with counts read from the running instance.", "Inside an instance, the same page counts that instance’s own pages, checks and disagreements while you look at it.")}
</section>

<section aria-labelledby="wont-h">
<div class="split">
<div><p class="label">Design constraints</p><h2 id="wont-h">What the software is designed not to do</h2></div>
<div>${WONT}
<p><a href="${src("docs/design.md")}">The design document</a> describes how each is implemented; <a href="${REPO}/tree/${config.instance.sourceBranch}/corpus">the test pages and their expected results</a> are in the repository.</p></div>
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
<h1 class="display">Why a11yblick visited your website</h1>
<p class="lede" style="margin-top:1.5rem">a11yblick is open-source software that checks web pages for accessibility problems. Someone who runs their own copy asked it to check your site, most often the people who maintain the site.</p>
</div>
<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">What it does on your site</h2></div>
<div>
<ul class="list">
<li>It loads pages in a real browser, one site at a time and a few pages at once, the way a visitor would, and reads them. It submits no forms and signs in nowhere.</li>
<li>It identifies itself: its user agent names a11yblick and links to this page.</li>
<li>By default it reads <code>robots.txt</code> first and follows it, including <code>Crawl-delay</code>. If the server does not answer, or answers with an error of its own, a scan asks for the file up to three more times over about two minutes. If <code>robots.txt</code> still cannot be read, it does not crawl. The administrator of a copy can set <code>robots.txt</code> aside for a site, and must record a written reason.</li>
<li>It comes from the server of whoever runs that copy. There is no central a11yblick service, and its developer does not receive what any copy scans.</li>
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
<p>If a copy does not follow this, its administrator has set <code>robots.txt</code> aside, or the software is at fault. A fault can be <a href="${REPO}/issues">reported</a>. The address that the requests come from identifies the server on which that copy runs.</p>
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
<p class="lede" style="margin-top:1.5rem">The reports below were produced by a11yblick from one scan of <strong>${esc(sample.site.name)}</strong>: an invented site of ${sample.score.pages} pages with accessibility faults planted in it, used to test the scanner. The figures and findings are the scan’s own output. Produced on ${day(sample.madeOn)}.</p>
<p>This site does not scan pages for you. a11yblick runs on your own server; <a href="/#install">installing it</a> takes about fifteen minutes.</p>
<div class="actions"><button type="button" class="button" id="tour-start" hidden>Show me around</button></div>
</div>

<section class="plain" aria-labelledby="guide-h">
<p class="label">Guide to the report</p>
<h2 id="guide-h" style="font-size:1.75rem">The six parts of the report</h2>
<ol id="tour-stops" class="list">
<li data-stop="score"><strong>Start with the score.</strong> <span>The percentage of settled WCAG 2.1 Level A and AA checks that passed. A score of 100 is shown only when every page in scope has been read, no page opened with a dialog box that left the rest of it partly untested, no counted check failed, no reported question remains unresolved, and no third-party content that the site links to or shows still needs a person. It does not mean that a person has evaluated the whole site.</span></li>
<li data-stop="engines"><strong>Two engines, one score.</strong> <span>Each page is tested by Alfa, published by Siteimprove, and by axe-core, published by Deque. The top row is the site’s score. The other two rows show what each engine reports alone.</span></li>
<li data-stop="findings"><strong>What is wrong, and where it comes from.</strong> <span>Each heading is a rule in WCAG. Each row under it is one problem, how many pages it is on, and whether an editor or a developer has to fix it. A fault repeated by a shared template is listed as one problem.</span></li>
<li data-stop="pages"><strong>Every page, by address.</strong> <span>The full list of pages that were scanned, and what was found on each. A page that could not be read is listed with the reason and is not counted as passing.</span></li>
<li data-stop="csv"><strong>The work list.</strong> <span>The same findings as a spreadsheet, one row for each element on each page, with how to fix it. It is intended for the people who make the corrections.</span></li>
<li data-stop="ledger"><strong>The scan ledger.</strong> <span>Each page’s result is entered in a ledger when it is produced. Each entry carries a hash of its own contents and of the entry before it, so that a verification can detect an entry that was altered or removed. A person with full control of the server could replace the whole ledger; a hash kept elsewhere would reveal that.</span></li>
</ol>
</section>

${HUMAN_BRIEF}

<section class="plain" aria-labelledby="s-score">
<div class="split">
<div><p class="label">1 · The score</p><h2 id="s-score" style="font-size:1.75rem">Definition of the score</h2></div>
<div>
<div class="outline" data-tour="score" style="padding:1.5rem"><p class="label">Automated WCAG 2.1 AA score</p><p class="big" data-band="${band(sample.score.score)}">${one(sample.score.score)}</p><p>${int(sample.score.passed + sample.score.failed)} checks of a success criterion on a page: ${int(sample.score.passed)} passed, ${int(sample.score.failed)} failed, on ${sample.score.pages} pages. ${int(sample.score.needsReview)} more could not be settled by automated testing and are referred to a person.</p></div>
</div>
</div>
<div ${TW} data-tour="engines" style="margin-top:1.5rem">
<table data-uncounted="figures">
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

// ---------------------------------------------------------- how this was built

// The app's own page (apps/web/app/pages/built.vue), from the same words.
const words = (text: string) => builtPieces(text).map((p) => (p.href ? `<a href="${esc(p.href.startsWith("/") ? `${p.href}/` : p.href)}"${p.href.startsWith("/") ? "" : ' rel="noopener noreferrer"'}>${esc(p.text)}</a>` : p.strong ? `<strong>${esc(p.text)}</strong>` : esc(p.text))).join("");
const howBuilt = page(
  "/built/",
  `${BUILT_TITLE} · a11yblick`,
  "Who made each part of a11yblick, what it shares with Siteimprove, what it does not cover, how to check it independently, and the use of AI in writing it.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">Who made it</p>
<h1 class="display">${BUILT_TITLE}</h1>
<p class="lede" style="margin-top:1.5rem">${esc(BUILT_LEDE)}</p>
</div>
${built(proof, day)
    .map(
      (s) => `<section class="plain" id="${s.id}" aria-labelledby="b-${s.id}">
<div class="split">
<div><h2 id="b-${s.id}" style="font-size:1.75rem">${esc(s.title)}</h2></div>
<div>
${(s.paragraphs ?? []).map((t) => `<p>${words(t)}</p>`).join("\n")}
${s.table ? `<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">${esc(s.table.caption)}</caption>
<thead><tr>${s.table.head.map((t) => `<th scope="col">${esc(t)}</th>`).join("")}</tr></thead>
<tbody>
${s.table.rows.map(([part, by, does]) => `<tr><th scope="row">${words(part)}</th><td>${esc(by)}</td><td>${esc(does)}</td></tr>`).join("\n")}
</tbody></table></div>` : ""}
${s.list ? `<ul class="list">${s.list.map((t) => `<li>${words(t)}</li>`).join("\n")}</ul>` : ""}
${s.steps ? `<ol>${s.steps.map((t) => `<li>${words(t)}</li>`).join("\n")}</ol>` : ""}
${(s.after ?? []).map((t) => `<p style="margin-top:1rem">${words(t)}</p>`).join("\n")}
</div>
</div>
</section>`,
    )
    .join("\n")}`,
);

// ---------------------------------------------------------- technical details

const technical = page(
  "/technical/",
  "Technical details · a11yblick",
  "What the a11yblick score is, how a page is scanned, how the software is built and which checks are run before each release.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">How it works</p>
<h1 class="display">Technical details</h1>
<p class="lede" style="margin-top:1.5rem">What the score is, how a page is scanned, how the software is built, and which checks are run before each release.</p>
</div>
${HUMAN_BRIEF}

<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">The score</h2></div>
<div>
<p>One score for a site: the Automated WCAG 2.1 AA score. Each scanned page is tested against each WCAG 2.1 level A and AA success criterion that a machine can test. Each such check is counted as passed, as failed, or as waiting for a person. A check waits when a question about it has not been judged a pass by a person and no result makes it fail. The score is the checks passed, divided by the checks passed, failed and waiting for a person, out of 100, pooled over every scanned page. A check that waits is not a failure. It counts as not yet passed, so the score is the share of the checks that is confirmed as passed.</p>
<p>A score of 100 is shown only when every page in scope has been read, no page opened with a dialog box that left the rest of it partly untested, no counted test failed, no reported Level A or AA question remains unresolved, and no third-party content that the site links to or shows still needs a person. Otherwise the score is 99.9 at most, however small the share that is left. Only WCAG 2.1 A and AA can move it: best practices, AAA criteria and criteria new in WCAG 2.2 are recorded, shown only for a site whose settings ask for them, and left out.</p>
<p>The score is not a determination that a site conforms to WCAG. Automated tests can evaluate only part of the standard.</p>
</div>
</div>
</section>
<section class="plain" id="formulas">
<h2 style="font-size:1.75rem">The formulas</h2>
${FORMULA_WHY.map((w) => `<h3>${esc(w.title)}</h3>\n<p>${esc(w.text)}</p>`).join("\n")}
<h3>Each formula, and the reason for it</h3>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen"><table data-uncounted="numbered">
<thead><tr><th scope="col">Formula</th><th scope="col">Since</th><th scope="col">Rule</th><th scope="col">Reason</th></tr></thead>
<tbody>${FORMULAS.map((f) => `<tr id="formula-${f.id}"><th scope="row" style="white-space:nowrap">Formula ${f.id}${f.id === CURRENT_FORMULA.id ? '<div class="small">In use</div>' : ""}</th><td>${formulaDay(f.since)}<div class="small muted">${esc(f.release)}</div></td><td>${esc(f.rule)}</td><td>${esc(f.why)}</td></tr>`).join("")}</tbody>
</table></div>
<h3 style="margin-top:2rem">The same results under each formula</h3>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen"><table data-uncounted="numbered">
<thead><tr><th scope="col">Formula</th>${FORMULA_EXAMPLES.map((e) => `<th scope="col">${esc(e.name)}</th>`).join("")}</tr></thead>
<tbody>${FORMULAS.map((f) => `<tr><th scope="row" style="white-space:nowrap">Formula ${f.id}</th>${FORMULA_EXAMPLES.map((e) => `<td>${f.score(e.tally).toFixed(1)}</td>`).join("")}</tr>`).join("")}</tbody>
</table></div>
<p class="small muted">${esc(FORMULA_EXAMPLE_NOTE)}</p>
</section>
<section class="plain">
<h2 style="font-size:1.75rem">The engines</h2>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen" style="margin-top:1.25rem">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">The rule engines run on every page</caption>
<thead><tr><th scope="col">Engine</th><th scope="col">By</th><th scope="col">License</th><th scope="col">Version</th><th scope="col">How it tests</th></tr></thead>
<tbody>
<tr><th scope="row"><a href="https://github.com/Siteimprove/alfa">Alfa</a></th><td>Siteimprove</td><td>MIT</td><td>${esc(proof.engines.alfa)}</td><td>Outside the page, on a copy of the rendered page with its styles and layout. Rules named SIA-R1, SIA-R2 and so on. Siteimprove: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">source</a>).</td></tr>
<tr><th scope="row"><a href="https://github.com/dequelabs/axe-core">axe-core</a></th><td>Deque</td><td>MPL 2.0</td><td>${esc(proof.engines.axe)}</td><td>Inside the live page, in the browser. The engine behind the accessibility audit in Google’s Lighthouse and Chrome’s developer tools.</td></tr>
<tr><th scope="row"><a href="https://github.com/IBMa/equal-access">Equal Access Checker</a></th><td>IBM</td><td>Apache 2.0</td><td>${esc(proof.engines.ibm ?? "—")}</td><td>Inside the live page, after the other two. A cross-check only: it makes no test pass or fail.</td></tr>
</tbody>
</table>
</div>
<p style="margin-top:1rem">All three run on every page, unmodified; one of IBM’s rules, which can never fail a page and is very slow on large style sheets, is switched off. The score is made by the first two, and their results are reconciled element by element before anything is counted. <a href="/trust/">Why they differ, and how they are reconciled</a></p>
<p>A failure either engine finds counts, even when the other passes the element or cannot tell. There are two exceptions. The first is a short list of cases where the W3C’s own rule passes what an engine fails; <a href="#exceptions">every one is listed below</a>. The second is a rule that the W3C’s own ACT test cases have shown to be unreliable. The threshold is one case: a rule that reports a failure on even one case, of an approved ACT rule, whose published answer is “passed” is no longer sufficient alone. What only such rules report goes to Needs review, until a later engine version gets the case right. A rule for which the W3C has no cases is not affected. Where neither engine reports a failure and at least one cannot tell, the result also goes to Needs review. A check with a result in Needs review that no person has judged a pass is counted as not yet passed, unless another result makes it fail. It lowers the score until it is settled, and is not reported as a failure.</p>
<p>A large image containing a lot of text that is not on the page is referred to a person. Its text is read by Tesseract (Apache 2.0), compiled to WebAssembly, on your server: the older engine, which compares letter shapes and has no neural network. The words are compared with the page and discarded; only the number of words is kept.</p>
</section>
<section class="plain" id="exceptions">
<div class="split">
<div><h2 style="font-size:1.75rem">Where the W3C’s rule is applied instead of an engine’s</h2><p class="small muted">The whole list, read from the file the scanner uses.</p></div>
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
<li><strong>Found.</strong> From the site’s sitemap and by following its links, within the limits its owner set. robots.txt is followed unless an administrator sets it aside for a site, with a written reason.</li>
<li><strong>Loaded in a real browser.</strong> Chromium, at a fixed size, time zone and locale, with scripts running. A page that never settles is recorded as unstable and not scored. A number counting up in a line of text, such as a clock, is not such a change.</li>
<li><strong>Classified.</strong> A page that failed to load, was blocked, or is a firewall’s challenge page is recorded as such and never scored.</li>
<li><strong>Tested twice.</strong> Alfa and axe-core each run their rules; every result is tied to the element it concerns.</li>
<li><strong>Reconciled and mapped.</strong> The results are merged, and each rule is mapped to its WCAG success criteria by a written rule map. A rule that is not in the map is reported to an administrator and is not scored.</li>
<li><strong>Recorded.</strong> An issue is recorded as fixed only when a later completed scan has read its page and no longer finds it. If the tests themselves changed between the two scans, or if a dialog box had covered or uncovered the page, it is recorded as “no longer reported” instead. Snippets are redacted when captured.</li>
<li><strong>Scored.</strong> With the engine, rule-map and formula versions stamped on the scan.</li>
</ol>
</div>
</div>
</section>
<section class="plain">
<h2 style="font-size:1.75rem">Checks before each release</h2>
<p class="lede" style="margin-top:0.75rem">These checks are run before each release, on a developer’s machine and in the build pipeline. Under the project’s rules, a version that fails a check is not released. The results below were counted on ${day(proof.countedOn)}.</p>
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen" style="margin-top:1.25rem">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Release gates and their latest results</caption>
<thead><tr><th scope="col">Check</th><th scope="col">What it tests</th><th scope="col">Latest result</th></tr></thead>
<tbody>
<tr><th scope="row"><a href="${src("corpus/act/run.ts")}">W3C ACT test cases</a></th><td>Each engine’s answer on the W3C’s published test cases is unchanged, and no rule’s trust has moved.</td><td>${int(proof.act.run)} cases run</td></tr>
<tr><th scope="row"><a href="${src("corpus/traps/run.ts")}">Trap pages</a></th><td>Pages with a known expected result: a firewall challenge, a page that keeps changing, a template defect repeated on many pages, a late-loading app. The scanner must produce each expected result.</td><td>${proof.traps.held} of ${proof.traps.total}</td></tr>
<tr><th scope="row"><a href="${src("corpus/ledger.ts")}">Score ledger</a></th><td>Pinned results on the test corpus. Any change in a score needs a recorded reason.</td><td>0 differ</td></tr>
<tr><th scope="row"><a href="${src("corpus/recorded/run.ts")}">Determinism</a></th><td>Recorded real pages, replayed ${proof.recorded.runsEach} times each, give the same result every time.</td><td>${proof.recorded.identical} of ${proof.recorded.pages}</td></tr>
<tr><th scope="row"><a href="${src("packages/cli/test/lifecycle.test.ts")}">Lifecycle and grouping</a></th><td>An issue is not recorded as fixed when its page could not be read; one defect in a template is one issue.</td><td>pass</td></tr>
<tr><th scope="row"><a href="${src("corpus/legal-basis.ts")}">Legal basis</a></th><td>Every scored result maps to a WCAG 2.1 A or AA success criterion.</td><td>pass</td></tr>
<tr><th scope="row"><a href="${src("corpus/self-scan.ts")}">Self-scan</a></th><td>a11yblick’s own ${proof.selfScan.screens} screens, scanned by itself in both themes.</td><td>${proof.selfScan.failures} failures</td></tr>
<tr><th scope="row"><a href="${src("apps/web/test/access.test.ts")}">Automated tests</a></th><td>Units, the access rules for every kind of visitor, the egress policy, and each security fix.</td><td>${int(proof.tests.passed)} of ${int(proof.tests.total)}</td></tr>
</tbody>
</table>
</div>
</section>
<section class="plain" id="ledger">
<div class="split">
<div><h2 style="font-size:1.75rem">The scan ledger</h2></div>
<div>
<p class="lede">The result of every page of every scan is entered in a ledger when it is produced. The software has no function that changes an entry.</p>
<ul class="list">
<li><strong>What is written.</strong> The page’s address and status, what each success criterion came to, what each engine said, which checks failed and on how many elements, and the engine versions. A scan’s end is written too, with the score it settled.</li>
<li><strong>Chained by hash.</strong> Each entry carries a SHA-256 hash of its whole row and of the entry before it. Change, remove or insert an entry and every hash after it stops matching.</li>
<li><strong>Refused by the database.</strong> Triggers reject any change to an entry, and any deletion before the retention period is up.</li>
<li><strong>Checked against a second copy.</strong> As scans finish, the newest hash is copied into a second database the scanner cannot open. A verification recomputes every hash and compares the chain with those checkpoints.</li>
<li><strong>Kept for seven years</strong> by default, whatever happens to the site, page or scan it describes.</li>
<li><strong>Its limit.</strong> The ledger is tamper-evident, not tamper-proof: someone in control of the whole server could rewrite both. A hash kept elsewhere, such as the one on a printed record, would reveal that.</li>
</ul>
</div>
</div>
</section>
<section class="plain">
<div class="split">
<div><h2 style="font-size:1.75rem">How it is built</h2></div>
<div>
<ul class="list">
<li><strong>Self-hosted.</strong> It runs on the organization’s own server, as containers. Findings are not sent to a11yblick’s developer or to the engines’ publishers.</li>
<li><strong>The worker is treated as untrusted.</strong> It runs other people’s JavaScript, so it holds no keys, cannot open the accounts database, has a read-only file system and no capabilities, and reaches the internet only through a proxy. For every connection the proxy looks the name up itself, refuses it if any address it gives is not public, and connects to the address it checked, so a second lookup cannot answer differently. Refused are private networks (RFC 1918), loopback, link-local (which includes the cloud metadata address, 169.254.169.254), carrier-grade NAT and reserved ranges, their IPv6 counterparts, and every port but ${config.egressAllowedPorts.join(" and ")}. Only an exact host and port named by whoever runs the server is exempt.</li>
<li><strong>The web app</strong> holds the accounts: passwords hashed with Argon2id, sessions as hashed tokens, a second step at sign-in (a code from an authenticator app, RFC 6238), required of everyone, roles by site, every change in an audit log.</li>
<li><strong>Data</strong> is SQLite on the server’s disk, with forward-only migrations, backup and restore commands and a retention schedule.</li>
<li><strong>Stack:</strong> TypeScript on Node 24; Nuxt 4; Playwright and Chromium; Alfa and axe-core.</li>
<li><strong>Open source</strong>, MIT license: <a href="${REPO}">the source</a>, <a href="${src("docs/design.md")}">the design document</a>, <a href="/whats-new/">every change</a>, <a href="/security/">every security audit</a>.</li>
</ul>
</div>
</div>
</section>
`,
);

// -------------------------------------------------------------------- security

/** The files behind a finding or a strength, as links to the source it was fixed in. */
const filesOf = (where: string, a: Audit) => where.split(",").map((w) => w.trim()).filter(Boolean).map((w) => (isFile(w) ? `<a href="${src(w, a.fixed ?? undefined)}"><code>${esc(w)}</code></a>` : `<code>${esc(w)}</code>`)).join(", ");
/** Three short paragraphs, first in an audit's block. */
const briefOf = (a: Audit) => `<h2 style="margin-top:0;font-size:1.5rem">Summary of the audit of ${day(a.date)}</h2>
<p><strong>${standing(a.findings)}</strong></p>
${a.brief.map((text, n) => `<p><strong>${BRIEF[n]}.</strong> ${esc(text)}</p>`).join("\n")}
${a.addendum ? `<h3>${esc(addendumTitle(a.addendum, a.findings))}</h3>\n${a.addendum.brief.map((text) => `<p>${esc(text)}</p>`).join("\n")}` : ""}`;
const rowsOf = (findings: Finding[], commit: (id: string) => string | undefined) => findings.map((f) => `<tr><td>${esc(f.id)}</td><td>${esc(f.severity)}</td><th scope="row"><strong>${esc(f.title)}.</strong> <span style="font-weight:400">${esc(f.finding)}</span><div class="small" style="font-weight:400;overflow-wrap:anywhere">${(f.where ?? "").split(",").map((w) => w.trim()).filter(Boolean).map((w) => (isFile(w) ? `<a href="${src(w, commit(f.id))}"><code>${esc(w)}</code></a>` : `<code>${esc(w)}</code>`)).join(", ")}</div></th><td>${esc(f.mitigation)}</td><td class="finding-status" data-status="${esc(f.status)}">${esc(f.status)}</td></tr>`).join("\n");
/** The audit's own account, in its full record. */
const accountOf = (a: Audit) => `<div class="twocol">
${ACCOUNT.map(({ part, title }) => `<div><h3>${title}</h3>\n<p>${esc(a.account[part])}</p></div>`).join("\n")}
${a.account.since ? `<div><h3>Since then</h3>\n<p>${esc(a.account.since)}</p></div>` : ""}
</div>
<p class="small">Written on ${day(a.account.written)}${a.account.written === a.date ? "" : ", from the record of this audit"}. “Unusual” is the project’s own judgment; it has made no survey of similar software.</p>`;
/** What the app is built to do, for a reader who doubts it: above anything the audit found. */
const purposeOf = ({ purpose: p }: Assessment, a: Audit) => `<h2 style="margin-top:1.5rem;font-size:1.5rem">Purpose, evidence and limits of the score</h2>
<div class="flow2">
<p>${esc(p.lead)}</p>
<ul class="list">
${p.points.map((s) => `<li><strong>${esc(s.title)}.</strong> ${esc(s.what)} <span class="small" style="overflow-wrap:anywhere">${filesOf(s.where, a)}</span></li>`).join("\n")}
</ul>
<p>${esc(p.limit)}</p>
</div>
<h2 style="margin-top:2rem;font-size:1.5rem">What this audit found</h2>`;
/** The audit's assessment of the whole app, for managers and auditors. */
const assessed = (x: Assessment, a: Audit) => `<h2 style="margin-top:2rem;font-size:1.5rem">Overall security assessment, for managers and auditors</h2>
<div class="flow2"><p>${esc(x.summary)}</p></div>
<h3>What is especially strong or unusual</h3>
<ul class="list flow2">
${x.strengths.map((s) => `<li><strong>${esc(s.title)}.</strong> ${esc(s.what)} <span class="small" style="overflow-wrap:anywhere">${filesOf(s.where, a)}</span></li>`).join("\n")}
</ul>
<h3>Questions a careful reader asks</h3>
<ul class="list flow2">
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
<div class="flow2" style="margin-top:1.5rem">
<p>Each week in which the code has changed, the project audits the security of a11yblick, and the results are published here: each finding, its severity and the action taken. These are the project’s own audits; no outside firm has audited the software. Under the project’s rules, no version is released with a critical or high finding open.</p>
<p>In the first part of an audit (the “red team”), the code is examined as an attacker would examine it, and each weakness is recorded. In the second (the “blue team”), each finding is corrected, mitigated or accepted with a reason, and where practicable a test is added that fails on the earlier code. To report a vulnerability, see <a href="${src("SECURITY.md")}">SECURITY.md</a>.</p>
</div>
</div>
<section aria-labelledby="two-step-rule" style="padding:1rem 0 2rem">
<h2 id="two-step-rule">${esc(TWO_STEP_RULE.title)}</h2>
<p class="lede" style="margin-top:1rem">${esc(TWO_STEP_RULE.lead)}</p>
${TWO_STEP_RULE.points.map((p) => `<p>${esc(p)}</p>`).join("\n")}
<p>${esc(TWO_STEP_RULE.limit)}</p>
</section>
<section aria-labelledby="between-h" style="padding:1rem 0 2rem">
<h2 id="between-h">Security fixes between audits</h2>
<p>Faults found outside a red team and blue team audit, for example by an automated review of new code, with what was done about each and where it stands.</p>
${between.map((b) => `<h3 style="margin-top:1.5rem">${day(b.date)}: ${esc(b.title)}</h3>
<p class="small">Version ${esc(b.version)}, <a href="${REPO}/commit/${esc(b.fixed)}">commit <code>${esc(b.fixed)}</code></a></p>
<p><strong>${standing(b.findings)}</strong></p>
${[...b.brief, ...(b.added ? [b.added] : [])].map((text) => `<p>${esc(text)}</p>`).join("\n")}
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table data-uncounted="numbered">
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Findings and mitigations, ${day(b.date)}, outside an audit</caption>
<thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Finding</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead>
<tbody>
${rowsOf(b.findings, () => b.fixed)}
</tbody>
</table>
</div>`).join("\n")}
</section>
<h2 style="margin-bottom:1rem">Red team and blue team audits</h2>
${audits
  .map(
    (a, i) => `<details class="audit"${i === 0 ? " open" : ""}>
<summary><span class="label">${day(a.date)}</span><span class="audit-title">${esc(a.title)}</span><span class="audit-tally">${countOf(a, "Critical")} critical · ${countOf(a, "High")} high · ${countOf(a, "Medium")} medium · ${countOf(a, "Low")} low · ${countOf(a, "Informational")} informational · ${openOf(a)} open</span></summary>
<div class="audit-body">
${briefOf(a)}
<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
<table data-uncounted="numbered">
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">Findings and mitigations, audit of ${day(a.date)}</caption>
<thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Finding</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead>
<tbody>
${rowsOf(a.findings, (id) => fixedIn(a, id))}
</tbody>
</table>
</div>
<details style="margin-top:1.5rem">
<summary style="cursor:pointer;font-weight:700;padding:0.75rem 0">Full record of this audit: scope, method, assessment and the attacks that did not succeed</summary>
${accountOf(a)}
${a.assessment ? purposeOf(a.assessment, a) : ""}
<div class="flow2">
<p>${esc(a.result)}</p>
<ul class="list">
<li><strong>Audited:</strong> commit <a href="${REPO}/commit/${esc(a.audited)}"><code>${esc(a.audited)}</code></a>${a.fixed ? `; fixes in <a href="${REPO}/commit/${esc(a.fixed)}"><code>${esc(a.fixed)}</code></a>${a.fixedAt ? `, committed ${day(a.fixedAt.slice(0, 10))} at ${a.fixedAt.slice(11, 16)} UTC` : ""}` : ""}</li>
<li><strong>Scope:</strong> ${esc(a.scope)}</li>
<li><strong>Method:</strong> ${esc(a.method)}</li>
</ul>
</div>
${a.assessment ? assessed(a.assessment, a) : ""}
<h2 style="margin-top:2rem;font-size:1.5rem">Attacks that did not succeed</h2>
<ul class="list flow2">
${a.held.map((line) => `<li>${esc(line)}</li>`).join("\n")}
</ul>
${a.addendum ? `<h2 style="margin-top:2rem;font-size:1.5rem">${esc(addendumTitle(a.addendum, a.findings))}</h2>
<ul class="list">
<li><strong>Audited:</strong> commit <a href="${REPO}/commit/${esc(a.addendum.audited)}"><code>${esc(a.addendum.audited)}</code></a>; fixes in <a href="${REPO}/commit/${esc(a.addendum.fixed)}"><code>${esc(a.addendum.fixed)}</code></a>, committed ${day(a.addendum.fixedAt.slice(0, 10))} at ${a.addendum.fixedAt.slice(11, 16)} UTC, version ${esc(a.addendum.version)}</li>
<li><strong>Scope:</strong> ${esc(a.addendum.scope)}</li>
<li><strong>Method:</strong> ${esc(a.addendum.method)}</li>
</ul>
<h3>Attacks that did not succeed</h3>
<ul class="list flow2">
${a.addendum.held.map((line) => `<li>${esc(line)}</li>`).join("\n")}
</ul>` : ""}
</details>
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
    q: "Who wrote the tests that produce the score?",
    a: `<p>Most of them were written by two other organizations. Alfa is published by Siteimprove, and axe-core by Deque. Both engines are used unmodified. The software written for a11yblick visits the pages, combines the two engines’ results, calculates the score and keeps the record. Two scored tests were also written for a11yblick. They can only add failures: an image whose only description is its file name, and a page that sets only one of text color and background color.</p>`,
    check: `Either engine can be run on a page that a11yblick has scored, and the results compared. <a href="${REPO}">The source code of a11yblick</a> is public.`,
  },
  {
    id: "own-homework",
    q: "Is the result independent when an organization tests its own websites?",
    a: `<p>No. An organization that scans its own websites is not an independent assessor, and a11yblick does not make it one. The results can, however, be repeated by others: the pages of a public website are open to anyone, the engines are free, and their rules are published.</p>
<p>A third engine, by IBM, also tests the pages after the results of the first two have been combined. It cannot make a check pass or fail. Its results, including any disagreement, are shown beside the score to the people who work on the site. While a problem about Level A or AA that it alone reports is undecided, the check concerned is counted as not yet passed, which lowers the score, and not as failed.</p>`,
    check: `The same page can be tested with <a href="https://wave.webaim.org/">WAVE</a> or with <a href="https://www.ibm.com/able/toolkit/tools/">IBM’s checker</a>. Neither receives anything from a11yblick.`,
  },
  {
    id: "high-scores",
    q: "Why are scores often high?",
    a: `<p>Because of what is counted. Each page is tested against each WCAG 2.1 Level A and AA criterion that an automated test covers, and each of those is one check. A typical page passes most of them even when it contains a serious fault. A score of 95 therefore does not mean that a site has almost no faults. It can represent a failure on many pages. The number of failed checks should be read together with the score.</p>
<p>A score of 100 is shown only when every page in scope has been read, no page opened with a dialog box that left the rest of it partly untested, no counted check failed, no reported Level A or AA question remains unresolved, and no third-party content that the site links to or shows still needs a person. Otherwise the score is 99.9 at most, however small the share that is left.</p>`,
    check: `<a href="/proof/">Proof</a> shows test pages with deliberate faults, and the score each received.`,
  },
  {
    id: "legal",
    q: "Does a score of 100 mean that a site is accessible, or complies with the law?",
    a: `<p>No. It means that the automated tests found no counted failure on the pages that were read, and that no reported question remained unresolved. Automated tests cannot determine whether the description of a picture is accurate, whether captions are correct, or whether a form can be understood when it is read aloud. A person must evaluate those.</p>
<p>a11yblick does not determine that a site conforms to WCAG or complies with any law, and a score should not be cited as such a determination.</p>`,
    check: `<a href="/trust/">Can I trust this?</a> states what is measured and what is not.`,
  },
  {
    id: "misses",
    q: "How often are the engines wrong?",
    a: `<p>Each engine is sometimes wrong, and the measured results are published here. The W3C, which publishes WCAG, also publishes test cases with an expected result for each. On the cases for which each engine has a rule, the results were:</p>
<ul class="list">
<li><strong>Alfa:</strong> ${wrongOn(proof.act.alfa)}.</li>
<li><strong>axe-core:</strong> ${wrongOn(proof.act.axe)}.</li>
${proof.act.ibm ? `<li><strong>IBM’s engine, the cross-check:</strong> ${wrongOn(proof.act.ibm)}.</li>\n` : ""}</ul>
<p>These figures concern the W3C’s test cases. They are not an error rate for real websites. All of the engines can miss the same fault.</p>`,
    check: `The <a href="https://www.w3.org/WAI/standards-guidelines/act/rules/">W3C’s rules and test cases</a> are public, as is <a href="${src("corpus/act/run.ts")}">the program that runs them here</a>.`,
  },
  {
    id: "other-tool",
    q: "Another tool gives a different score. Which one is correct?",
    a: `<p>Each may be correct by its own method. WCAG does not define a numerical score. One tool may count elements and another pages. Some give certain faults more weight, or include advice that WCAG does not require. Two scores from different tools are therefore not directly comparable. The faults that each tool reports on the same page are.</p>`,
    check: `Choose one page and one failure reported by the other tool, and look for it in a11yblick’s list. If it is a WCAG 2.1 Level A or AA failure that a11yblick does not list, please <a href="${REPO}/issues">report it</a>.`,
  },
  {
    id: "hide",
    q: "Can a person remove an unfavorable result?",
    a: `<p>A person can affect what is counted in the following ways, and each is recorded:</p>
<ul class="list">
<li><strong>Marking a reported failure as incorrect</strong> (a “false positive”). The reviewer’s identity, the written reason and the date are kept.</li>
<li><strong>Deciding a question</strong> that automated testing could not settle. This never makes a check fail and never turns a failed check into a passed one. While a question about a check is open, the check is counted as not yet passed, and not as failed. When every question about a check that an engine passed has been judged a pass, the check is counted as passed.</li>
<li><strong>Setting aside a page</strong> that could not be read. The public summary states how many were set aside.</li>
<li><strong>Excluding part of a website</strong> from its scans. The public summary states how many parts were excluded.</li>
</ul>
<p>What each scan found is also entered in a ledger in which each entry carries a hash of the one before it, so that a change to an earlier entry can be detected. A person with full control of the server could rewrite the whole ledger. A hash kept elsewhere, such as on a printed record, would reveal that.</p>`,
    check: `<a href="/technical/#ledger">Technical details</a> describes the ledger and how it is verified.`,
  },
  {
    id: "fixed",
    q: "How is it established that an issue was fixed?",
    a: `<p>An issue is recorded as fixed only when a later completed scan has read the same page and no longer finds it. If the tests themselves changed between the two scans, or if a dialog box had covered or uncovered the page, it is recorded as “no longer reported” instead. If the page did not load, was blocked or kept changing, the issue stays open. A page that is recognized as a firewall’s challenge page is not scored.</p>`,
    check: `Two of the <a href="/proof/">test pages</a> are of this kind, and receive no score.`,
  },
  {
    id: "ai",
    q: "Is artificial intelligence used to decide results?",
    a: `<p>No AI system is used to test pages or decide results. Each scored result comes from a fixed, published rule. In the latest test of repeatability, ${proof.recorded.identical} of ${proof.recorded.pages} recorded real pages gave exactly the same result in ${proof.recorded.runsEach} scans each.</p>
<p>One supporting program looks for text in pictures. It is the older engine of Tesseract, which compares letter shapes and has no neural network, and it runs on the same server. It can misread, so it only refers a picture to a person. Until that person has decided, the check counts as not yet passed. No page or finding is sent to an AI service.</p>
<p>The software itself was written by one developer with the help of an AI coding assistant. <a href="/built/#ai">How this was built</a></p>`,
    check: `<a href="${src("corpus/recorded/run.ts")}">The repeatability test</a> is in the source code.`,
  },
  {
    id: "security",
    q: "Has its security been tested, and by whom?",
    a: `<p>It has been tested by the project itself, not by an outside firm. The ${audits.length} audits to date recorded ${plural(auditTally("Critical"), "critical finding")}, ${plural(auditTally("High"), "high")} and ${plural(auditTally("Medium"), "medium")}, as well as lesser ones. ${openNow === 0 ? "No finding is open" : `Findings still open: ${openNow}`}.</p>`,
    check: `<a href="/security/">Every finding</a> is published, with the action taken.`,
  },
  {
    id: "not-shown",
    q: "What has not yet been demonstrated?",
    a: `<ul class="list">
<li>No outside organization has reviewed a11yblick, its method or its security.</li>
<li>No one other than its developer is known to have installed it from the instructions alone.</li>
<li>It has not yet completed its first test of two weeks of operation without intervention.</li>
<li>No person has yet evaluated a set of real pages by hand and compared every result with a11yblick’s.</li>
</ul>
<p>These were criteria for version 1.0, which was released before they were met.</p>`,
    check: `The criteria are listed in section 19 of <a href="${design}">the design document</a>.`,
  },
];
const questions = page(
  "/questions/",
  "Questions and answers · a11yblick",
  "Questions that auditors, managers and lawyers ask about a11yblick and its score, each with an answer and a way to verify it.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">a11yblick · For auditors, managers and counsel</p>
<h1 class="display">Questions<br><span class="accent">and answers</span></h1>
<p class="lede" style="margin-top:1.5rem">This page answers questions that an auditor, a manager or a lawyer may ask about a11yblick and its score. Each answer states its limits and ends with a way to verify it independently.</p>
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
<p class="check"><strong>To verify:</strong> ${x.check}</p>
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
<div ${TW}><table data-uncounted="figures">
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
      `${new URL(p.url).pathname}${new URL(p.url).search} · Sample page · a11yblick`,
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
  ["built/index.html", howBuilt],
  ["compare/index.html", compare],
  ["security/index.html", security],
  ["scanner/index.html", scanner],
  ["whats-new/index.html", whatsNew],
];
for (const [file, html] of pages) {
  mkdirSync(`${OUT}${file}`.replace(/[^/]+$/, ""), { recursive: true });
  writeFileSync(`${OUT}${file}`, numberRows(html));
}
writeFileSync(`${OUT}robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
// For AI tools (llmstxt.org): what this is, and where each thing is said.
writeFileSync(
  `${OUT}llms.txt`,
  `# a11yblick

> ${PITCH} Free, open source, self-hosted.

- The score is an automated WCAG 2.1 AA score. A score of 100 reports the results of automated tests only: it does not show that a site is accessible or that it meets a law.
- ${W.human.heading}
- ${NOT_FILES.text} [${NOT_FILES.name}](${NOT_FILES.url}).

## Pages

${NAV.map(([path, label]) => `- [${label}](${SITE}${path}): ${described.get(path)![1]}`).join("\n")}

## Source

- [Source code](${REPO}): the software, its tests and its documents.
- [Installation](${REPO}/blob/main/docs/install.md): how to install it with Docker.
`,
);
writeFileSync(`${OUT}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${NAV.map(([path]) => `  <url><loc>${SITE}${path}</loc><lastmod>${newest[1]}</lastmod></url>`).join("\n")}\n</urlset>\n`);
console.log(`a11yblick.com: ${pages.length} pages and ${readdirSync(OUT).length} top-level files in apps/site/dist`);
