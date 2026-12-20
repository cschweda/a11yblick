// Builds a11yblick.com: a few static pages, no framework and no packages.
//
//   node apps/site/src/build.ts      writes apps/site/dist
//
// Netlify runs exactly this (netlify.toml). The numbers on the pages are
// read from rule-map/proof.json, which the accuracy gates write, and the
// "What's new" page is CHANGELOG.md: nothing here is typed twice.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import config from "../../../a11yblick.config.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const ROOT = at("../../../");
const OUT = at("../dist/");
const REPO = "https://github.com/cschweda/a11yblick";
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
  engines: { alfa: string; axe: string };
  tests: { total: number; passed: number };
  act: { cases: number; run: number; alfa: EngineProof; axe: EngineProof; lowTrustRules: number };
  traps: { total: number; held: number };
  recorded: { pages: number; runsEach: number; identical: number };
  selfScan: { screens: number; failures: number; toReview: number };
}
const proof = JSON.parse(readFileSync(`${ROOT}rule-map/proof.json`, "utf8")) as Proof;

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const int = (n: number) => new Intl.NumberFormat("en-US").format(n);
const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

const NAV: [string, string][] = [
  ["/", "Home"],
  ["/trust/", "Can I trust this?"],
  ["/whats-new/", "What’s new"],
  ["/scanner/", "The scanner"],
];

function page(path: string, title: string, description: string, body: string): string {
  const nav = NAV.map(([href, label]) => `<li><a href="${href}"${href === path ? ' aria-current="page"' : ""}>${label}</a></li>`).join("");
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
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="page">
<header class="mast">
<a class="brand" href="/">a11yblick</a>
<nav aria-label="Main"><ul>${nav}<li><a href="${REPO}">Source on GitHub</a></li></ul></nav>
</header>
<main id="main">
${body}
</main>
<footer>
<p>Automated checks find some accessibility problems, not all of them. The score counts what two rule engines can test on the pages that were scanned; it is not a statement that a site conforms to WCAG, and a person still has to check what a machine cannot.</p>
<p>a11yblick is open source under the MIT licence. Alfa is by Siteimprove (MIT); axe-core is by Deque (MPL 2.0). a11yblick is not affiliated with either. This site sets no cookies and loads nothing from anyone else.</p>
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
<div class="tablewrap">
<table>
<caption class="label" style="text-align:left;padding:0.75rem 0 0.25rem">What each combination of the two engines’ results becomes</caption>
<thead><tr><th scope="col">Alfa says</th><th scope="col">axe-core says</th><th scope="col">Result</th></tr></thead>
<tbody>
<tr><td>Failed</td><td>Failed</td><td><strong>Failed.</strong> Both engines agree.</td></tr>
<tr><td>Failed</td><td>Passed, or has no rule</td><td><strong>Failed.</strong> Labelled “Alfa only”.</td></tr>
<tr><td>Passed, or has no rule</td><td>Failed</td><td><strong>Failed.</strong> Labelled “axe-core only”.</td></tr>
<tr><td>Failed</td><td>Cannot tell</td><td><strong>Failed.</strong> Labelled “Alfa failed, axe-core unsure”.</td></tr>
<tr><td>Cannot tell</td><td>Failed</td><td><strong>Failed.</strong> Labelled “axe-core failed, Alfa unsure”.</td></tr>
<tr><td>Cannot tell</td><td>Anything but failed</td><td><strong>Needs review.</strong> Not in the score.</td></tr>
<tr><td>Passed</td><td>Cannot tell</td><td><strong>Needs review.</strong> Not in the score.</td></tr>
<tr><td>Passed</td><td>Passed</td><td><strong>Passed.</strong></td></tr>
</tbody>
</table>
</div>`;

const engineTile = (name: string, e: EngineProof) => `
<div><dt>${name}, against the W3C’s answers</dt><dd class="n">${int(e.correct)} <span>of ${int(e.cases)}</span></dd>
<dd class="t">Correct on ${pct(e.correct, e.cases)}, across ${e.rules} rules. Could not tell: ${e.couldNotTell}. Missed a failure: ${e.missed}. Failed something that should pass: ${e.falsePositives}.</dd></div>`;

const TILES = `
<dl class="tiles">
<div><dt>W3C test cases</dt><dd class="n">${int(proof.act.run)}</dd><dd class="t">Published by the W3C with the right answer for each. Both engines are run on them for every release.</dd></div>
${engineTile("Alfa", proof.act.alfa)}
${engineTile("axe-core", proof.act.axe)}
<div><dt>trap pages</dt><dd class="n">${proof.traps.held} <span>of ${proof.traps.total}</span></dd><dd class="t">Pages built to fool a scanner: a firewall’s challenge page, a page that never stops loading, one defect repeated by a template. Each has a written truth the scanner must reach.</dd></div>
<div><dt>real pages, scanned ${proof.recorded.runsEach} times each</dt><dd class="n">${proof.recorded.identical} <span>of ${proof.recorded.pages}</span></dd><dd class="t">Recorded pages from real government sites, replayed. This many gave exactly the same result every time.</dd></div>
<div><dt>automated tests</dt><dd class="n">${int(proof.tests.passed)} <span>of ${int(proof.tests.total)}</span></dd><dd class="t">Including the ones that prove an issue is never reported fixed when its page could not be read.</dd></div>
<div><dt>a11yblick, scanned by itself</dt><dd class="n">${proof.selfScan.failures}</dd><dd class="t">Automated A or AA failures on its own ${proof.selfScan.screens} screens, in both themes. ${proof.selfScan.toReview} results on them need a person’s eye, as on any site.</dd></div>
</dl>`;

const WONT = `
<ul class="list">
<li><strong>Report a fix that did not happen.</strong> An issue is fixed only when a completed scan read its page and no longer found it. If the page failed to load, was blocked or would not settle, the issue stays open.</li>
<li><strong>Score a firewall’s challenge page as the site.</strong></li>
<li><strong>Change a score silently.</strong> Engine, rule-map and formula versions are recorded on every scan, and a step in the trend caused by them is marked as such.</li>
<li><strong>Call a site compliant.</strong> It reports an automated score. Conformance is a claim only people can make.</li>
<li><strong>Send your pages anywhere.</strong> It runs on your server. Nothing is sent to its authors or to either engine’s maker.</li>
</ul>`;

const shot = (file: string, alt: string, caption: string) => (existsSync(`${ROOT}.github/assets/screens/${file}`) ? `<figure><img src="/screens/${file}" alt="${esc(alt)}" loading="lazy" width="1280" height="800"><figcaption>${caption}</figcaption></figure>` : "");

// -------------------------------------------------------------------- pages

const home = page(
  "/",
  "a11yblick: open-source accessibility monitoring for one site or many",
  "A free, self-hosted website accessibility monitor. Two open-source rule engines on every page, one Automated WCAG 2.1 AA score, and never a fix that did not happen.",
  `
<div class="hero">
<div class="block">
<p class="label"><span>Website accessibility monitor</span><span>WCAG 2.1 A/AA</span></p>
<h1>Watch every page of your sites for accessibility failures</h1>
<p>a11yblick crawls your websites on a schedule, tests every page with two open-source rule engines, and reports one number: the Automated WCAG 2.1 AA score. Free, open source, and on your own server.</p>
<p><a href="/trust/"><strong>Can I trust it?</strong></a> · <a href="${REPO}/blob/main/docs/install.md">How to install it</a></p>
</div>
<div class="outline" role="group" aria-label="An example, from the demonstration site that ships with a11yblick">
<p class="label">Automated WCAG 2.1 AA score · demonstration site</p>
<p class="big">77.2</p>
<p class="small muted">Of 145 checks of a success criterion on a page that both engines could settle, 112 passed and 33 failed.</p>
<dl>
<div><dt>pages</dt><dd>14</dd></div>
<div><dt>open issues</dt><dd>11</dd></div>
<div><dt>need review</dt><dd>1</dd></div>
</dl>
</div>
</div>

<div class="note"><span class="tag">Pre-release</span><p>Everything planned for version 1 is built and running on a first server. Version 1.0 is not tagged yet. <a href="/whats-new/">What’s new</a></p></div>

<section class="plain" aria-labelledby="what-h">
<p class="label">What it does</p>
<h2 id="what-h">One job: find what is broken, on which page, and say how to fix it.</h2>
<div class="cols">
<div><h3>Scans whole sites</h3><p>From the sitemap, or by following links. Full scans on a schedule, quick ones for pages that changed, and a single page on demand. Ten pages or two thousand.</p></div>
<div><h3>Groups what it finds</h3><p>One defect in a template is one issue, not four hundred. Issues are listed under the WCAG success criterion they fail; click through to every page and element.</p></div>
<div><h3>Says whose it is</h3><p>Each issue is marked likely content (an editor can fix it) or likely code (a developer must), with what is wrong and how to fix it in plain words.</p></div>
<div><h3>Downloads as CSV</h3><p>One file for a site or for all of them: the success criterion, the page address, the element, the fix. Rows stand on their own, for people and for coding assistants.</p></div>
<div><h3>Keeps people in charge</h3><p>What neither engine can settle waits under Needs review. A reviewer’s verdict is recorded with a name and a reason, and never passes as a measurement.</p></div>
<div><h3>Stays private</h3><p>Your own server, sign-in required, accounts by invitation. No public sign-up, no tracking, and the scanner’s only way out is a proxy that refuses private addresses.</p></div>
</div>
${shot("overview.png", "A site’s overview in a11yblick: a large score of 77.9, counts of results needing review and pages in the score, and the scan controls.", "A site’s overview. The score is a number, set large, with what it is made of written underneath.")}
</section>

<section aria-labelledby="engines-h">
<p class="label">Two engines</p>
<h2 id="engines-h">Every page is tested twice, by checkers built by different teams.</h2>
<p class="lede">Neither is a11yblick’s own. Both are open source, and anyone can read exactly what each rule does.</p>
${ENGINES}
<div class="split" style="margin-top:3rem">
<div><h3>One score, not two</h3></div>
<div>
<p>a11yblick reconciles the two engines’ results element by element and scores the result once. A failure from either engine counts, and every issue says which engine found it. What each engine reports alone is shown beside the score, never in its place: they test different sets of rules, so the higher figure would only mean that engine looked at less.</p>
<p><a href="/trust/#engines">Why they disagree, and exactly how they are reconciled</a></p>
</div>
</div>
${shot("issues.png", "The Issues screen: issues grouped under WCAG success criteria such as 1.1.1 Non-text Content, with pages, elements and which engine found each.", "Issues, grouped under the success criterion they fail, with which engine found each one.")}
</section>

<section aria-labelledby="proof-h">
<p class="label">Can I trust this?</p>
<h2 id="proof-h">Built to be checked.</h2>
<p class="lede">These numbers are written by the test suite when it runs, not typed into this page.</p>
<div class="counted"><p class="label" style="margin:0">Every number below was counted on</p><p class="when">${day(proof.countedOn)}</p></div>
${TILES}
<div class="actions"><a class="button" href="/trust/">The whole case</a></div>
</section>

<section aria-labelledby="wont-h">
<div class="split">
<div><p class="label">Promises</p><h2 id="wont-h">What it will not do</h2></div>
<div>${WONT}</div>
</div>
</section>

<section aria-labelledby="run-h">
<div class="split">
<div><p class="label">Run it</p><h2 id="run-h">Your server, one command to update.</h2></div>
<div>
<p>a11yblick runs with Docker Compose on any Linux server with Docker Engine 27.1 or later. A machine with 4 GB of memory and 2 CPUs is enough for about ten sites.</p>
<pre>git clone ${REPO}.git
cd a11yblick
cp deploy/.env.example deploy/.env    # set your address
./rebuild.sh</pre>
<p>The first start prints a one-time link for creating the admin account. The app answers on port ${config.ports.web.host} of the server itself; Caddy (included) or your own Nginx puts it on the web with a certificate.</p>
<div class="actions"><a class="button" href="${REPO}/blob/main/docs/install.md">Install guide</a><a class="button ghost" href="${REPO}">Source on GitHub</a></div>
</div>
</div>
</section>

<section aria-labelledby="one-h">
<div class="split">
<div><p class="label">One page</p><h2 id="one-h">Check a single page</h2></div>
<div>
<p>From a clone of the repository, one command tests one page with both engines and prints what each found:</p>
<pre>node packages/cli/src/main.ts scan https://example.org/</pre>
<p>Inside an instance, “Check a page” does the same from the browser for any page of a site you monitor. A public checker on this site, where anyone can paste an address, is planned and not built yet: it has to run a real browser for strangers, and that deserves its own server and its own limits.</p>
</div>
</div>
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
<p class="lede" style="margin-top:1.5rem">Every number on this page is written by the test suite when it runs. The method is published, the code is open, and the two engines doing the testing are not ours.</p>
</div>

<div class="counted"><p class="label" style="margin:0">Every number below was counted on</p><p class="when">${day(proof.countedOn)}</p></div>
${TILES}
<p class="small muted" style="margin-top:1.5rem">The two engines’ rows are why both are used: each is right most of the time, each misses things, and they miss different things. Inside a running instance, this page also shows that instance’s own counts, read as you look at them.</p>

<section aria-labelledby="one-h">
<div class="split">
<div><p class="label">What it measures</p><h2 id="one-h">One number, and what it is made of</h2></div>
<div>
<p class="lede">The Automated WCAG 2.1 AA score is the share of checks that passed, out of 100.</p>
<p>A check is one WCAG 2.1 level A or AA success criterion on one scanned page. It passes or it fails. Best practices, AAA criteria and criteria new in WCAG 2.2 are reported and labelled “not scored”; they cannot move the number. 100 is shown only when nothing failed: with a single failure left, the most a site can show is 99.9.</p>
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
<div class="split">
<div><h3>How a11yblick reconciles them</h3><p class="small muted">Element by element, before anything is counted.</p></div>
<div>
${RECONCILE}
<p style="margin-top:1.25rem">The rule is: <strong>a failure from either engine counts.</strong> A monitor should lean toward finding problems, and every failure only one engine found says so on the issue, with each engine’s own rule name.</p>
<p><strong>One safeguard keeps that honest.</strong> Every engine rule is first run against the W3C’s own test cases, which say what the right answer is. A rule that reports a failure where the W3C says “passed” is marked low-trust, and from then on a failure it alone reports goes to Needs review instead of the score. Right now ${proof.act.lowTrustRules} ${proof.act.lowTrustRules === 1 ? "rule is" : "rules are"} held back this way.</p>
<p><strong>A site has one score: the combined one.</strong> What each engine reports by itself is shown beside it, and so is how many of the failed checks each engine found. Read those figures with care: the engines test different sets of rules, so “Alfa 81, axe-core 88” would not mean axe-core thinks better of the site; it would mean it looked at less. The combined score counts every failure either engine finds, over every check either could settle, so it can sit above or below either engine’s own figure.</p>
</div>
</div>
${shot("trust.png", "The “Can I trust this?” page inside a11yblick, with counts read from the running instance.", "Inside an instance, the same page counts that instance’s own pages, checks and disagreements while you look at it.")}
</section>

<section aria-labelledby="wont-h">
<div class="split">
<div><p class="label">Promises</p><h2 id="wont-h">What it will not do</h2></div>
<div>${WONT}
<p>Each of these is held by a test that fails if the promise is broken. <a href="${REPO}/blob/main/docs/design.md">The design document</a> says how; <a href="${REPO}/tree/main/corpus">the test pages and their expected results</a> are in the repository.</p></div>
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
<pre>User-agent: a11yblick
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
  const inline = (text: string) =>
    esc(text)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const out: string[] = [];
  let list = false;
  const close = () => {
    if (list) out.push("</ul>");
    list = false;
  };
  for (const line of markdown.split("\n").slice(1)) {
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    const item = /^- (.+)$/.exec(line);
    if (heading) {
      close();
      const level = heading[1]!.length;
      out.push(`<h${level}>${inline(heading[2]!.replace(/^\[(.+)\]$/, "$1"))}</h${level}>`);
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

const whatsNew = page(
  "/whats-new/",
  "What’s new · a11yblick",
  "Every change to a11yblick, newest first. A change that moves scores says so, with the reason.",
  `
<div style="padding:3rem 0 1rem">
<p class="label">Changelog</p>
<h1 class="display">What’s new</h1>
<p class="lede" style="margin-top:1.5rem">Every change, newest first. This page is the project’s <a href="${REPO}/blob/main/CHANGELOG.md">CHANGELOG.md</a>, as it stood when the site was built.</p>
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
const screens = `${ROOT}.github/assets/screens/`;
if (existsSync(screens)) cpSync(screens, `${OUT}screens/`, { recursive: true });
const pages: [string, string][] = [
  ["index.html", home],
  ["trust/index.html", trust],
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
