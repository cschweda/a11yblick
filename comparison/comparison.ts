// How a11yblick compares with Siteimprove and similar products. The one
// source of the table in the README (scripts/comparison-sync.ts), on the home
// page of a11yblick.com and on its /compare/ page (apps/site/src/build.ts).
//
// Rules, which packages/cli/test/comparison.test.ts checks where it can:
// - Whoever adds, changes or removes a function of a11yblick corrects its row
//   here in the same change (AGENTS.md), then runs `pnpm comparison:sync`.
// - A statement about another product is from its maker's own public pages,
//   read on the date given and linked. What they do not say is "Not stated",
//   never "No".
// - What a11yblick lacks and the owner means to build is "Planned", and is in
//   docs/design.md §17. What it will not have says so, with the reason.

export const NS = "Not stated";
/** When Siteimprove's pages were last read, and when the other makers' were. */
export const READ = { siteimprove: "2026-12-31", others: "2026-12-28" };

const PAGES = {
  accessibility: "https://www.siteimprove.com/platform/accessibility/",
  platform: "https://www.siteimprove.com/platform/",
  pricing: "https://www.siteimprove.com/pricing/",
  report: "https://www.siteimprove.com/digital-insights-report/",
  alfa: "https://alfa.siteimprove.com/code-checker/faq",
  checker: "https://help.siteimprove.com/support/solutions/articles/80001166886-feb-6th-2025-accessibility-code-checker",
  score: "https://help.siteimprove.com/support/solutions/articles/80000448555",
  target: "https://help.siteimprove.com/support/solutions/articles/80001152008",
} as const;

export interface Row {
  key: string;
  what: string;
  a11yblick: string;
  siteimprove: string;
  /** where Siteimprove says it */
  from?: keyof typeof PAGES;
  /** `more`: Siteimprove offers what a11yblick does not have; `differs`: a11yblick does something its maker's pages do not state, or gives without a fee what is charged for */
  side?: "more" | "differs";
}

export const ROWS: Row[] = [
  { key: "price", what: "Price", a11yblick: "Free. No license fee, no paid version, and no limit on users or pages set by a price. The organization provides the server and staff time", siteimprove: "No price is published; a demo is requested", from: "pricing", side: "differs" },
  { key: "source", what: "Source code", a11yblick: "All of it public, under the MIT license", siteimprove: "The engine, Alfa, is public. The product: not stated", from: "alfa", side: "differs" },
  { key: "server", what: "Can run on the organization’s own server", a11yblick: "Yes, and only there; there is no hosted version", siteimprove: NS, side: "differs" },
  { key: "engine", what: "Testing engine", a11yblick: "Siteimprove’s own Alfa and Deque’s axe-core on every page, with IBM’s Equal Access as a cross-check", siteimprove: "Alfa", from: "alfa", side: "differs" },
  { key: "score", what: "What the accessibility score counts", a11yblick: "WCAG 2.1 Levels A and AA: the standard named in the U.S. Department of Justice’s web rule for state and local governments, whose first compliance date is April 26, 2027. Level AAA is built in and optional: off until a site’s settings turn it on, and never in the score", siteimprove: "Levels A, AA and AAA, WAI-ARIA authoring practices and best practices. A separate Site Target Score can be set to one version and level", from: "score", side: "differs" },
  { key: "hundred", what: "What a score of 100 means", a11yblick: "Nothing is left to do: no failure, no unread page, and no question or third-party item waiting for a person", siteimprove: NS, side: "differs" },
  { key: "record", what: "Proof that a past result was not altered", a11yblick: "Every page result is written to a hash-chained ledger that can be verified and downloaded", siteimprove: NS, side: "differs" },
  { key: "cli", what: "Command line", a11yblick: "Included: test a page or a whole site from a terminal", siteimprove: "Results in the terminal, from tests that a developer writes with its Accessibility Code Checker: free", from: "checker" },
  { key: "pipeline", what: "Check in a build pipeline, before a change goes live", a11yblick: "Included, with its full report: a pull request’s preview is compared with the live site, and what is new is listed with its fix", siteimprove: "The pass-or-fail gate is free. The page report, sharing it, code examples and the dashboard are paid features", from: "checker", side: "differs" },
  { key: "monitoring", what: "Repeated scans", a11yblick: "Scheduled; finds the pages of a site from its sitemap or links", siteimprove: "Yes: monitors sites as they change", from: "accessibility" },
  { key: "files", what: "PDF and Office files", a11yblick: "Listed, with the page each is on. PDF, Word, Excel and PowerPoint files are graded by ICJIA’s own free File Accessibility Audit (audit.icjia.app), which uses no AI, keeps no copy of a file and sends it to no other service. Repair is up to the file’s author or a remediator: neither program changes a file. Never in the website’s score", siteimprove: "Yes, PDFs and other documents, with an AI agent that repairs PDFs", from: "accessibility", side: "more" },
  { key: "signin", what: "Pages that need a sign-in", a11yblick: "Sites behind one shared password: yes. Pages behind a personal sign-in: planned", siteimprove: "Yes: internal and authenticated pages", from: "accessibility", side: "more" },
  { key: "content", what: "Content quality, such as spelling or broken links", a11yblick: "Planned", siteimprove: "Yes", from: "platform", side: "more" },
  { key: "speed", what: "Page speed", a11yblick: "Planned", siteimprove: "Yes, in its website report", from: "report", side: "more" },
  { key: "seo", what: "Search engine optimization", a11yblick: "Planned", siteimprove: "Yes", from: "platform", side: "more" },
  { key: "analytics", what: "Visitor statistics", a11yblick: "Planned", siteimprove: "Yes", from: "platform", side: "more" },
  { key: "mcp", what: "Connection for AI coding assistants (an MCP server)", a11yblick: "Planned, to read results only", siteimprove: "Yes", from: "accessibility", side: "more" },
  { key: "ai", what: "Use of AI", a11yblick: "None, by design: no AI tests a page, decides a result or writes a fix. Each fault has a written explanation of how to correct it", siteimprove: "AI agents, and AI-written fixes as a paid feature of the Code Checker", from: "accessibility", side: "more" },
  { key: "levels", what: "Access levels", a11yblick: "Four: superadmin, admin, editor, auditor. Two-step sign-in is required of everyone", siteimprove: NS },
  { key: "experts", what: "Testing or training by the maker’s own experts", a11yblick: "No. It is software, and no staff or support contract comes with it", siteimprove: "Yes: consulting, education and manual testing", from: "accessibility", side: "more" },
];

export const LEAD =
  "Siteimprove is an established commercial platform, and its open-source engine, Alfa, is one of the two engines behind a11yblick’s score. Siteimprove covers more ground: content, search, analytics, documents and expert help. a11yblick does one job, WCAG 2.1 A and AA testing of web pages. It is free, every line of it is public, and it runs on the organization’s own server.";
export const FLUX =
  "a11yblick is in active development, and is changed and improved often. “Planned” means that a function is on the project’s list and does not exist yet; no date is promised. All of a11yblick is free and open source, and what is added will be too.";
export const HOW = "“Not stated” means that the maker’s pages that were read do not say; it does not mean that the product lacks the function. The products were not tested side by side, and nothing here ranks them.";
export const DISCLAIMER = "a11yblick is not affiliated with any of these companies or projects. The product names are the trademarks of their owners.";

/** The other products, in the order of the cells in `OTHERS`. */
export const OTHER_PRODUCTS = [
  { name: "Axe Monitor", by: "By Deque" },
  { name: "Silktide", by: "" },
  { name: "Pope Tech", by: "" },
  { name: "Pa11y Dashboard", by: "The Pa11y project, open source" },
];
/** By the key of a row above: what the other makers say. */
export const OTHERS: Record<string, [string, string, string, string]> = {
  engine: ["axe-core", "Its own catalog of checks", "WAVE", "HTML_CodeSniffer by default; the Pa11y tool it uses also supports axe-core"],
  monitoring: ["Site-wide scanning, with progress over time", "Yes, on a schedule", "Weekly, monthly or quarterly", "On a schedule, for the addresses entered"],
  files: ["Yes", "Yes", "Optional add-on", NS],
  signin: [NS, NS, "Yes, from the Business Plus plan", NS],
  content: [NS, "Yes", "Broken links: “Coming Soon”", NS],
  speed: [NS, "Yes", NS, NS],
  levels: [NS, "Role-based permissions", "Yes: for example view only, scan and review, admin", "A read-only setting for the whole dashboard"],
  experts: ["Yes, as services", "Training", "Training and consultation, by plan", NS],
  server: [NS, NS, NS, "Yes"],
  source: ["The engine is public; the product: not stated", NS, NS, "Public, GPL 3.0 license"],
  price: [NS, "By quote", "Free for 25 pages; paid plans from $25 a month, billed annually", "No license fee. The organization provides the server and staff time"],
};

export const SOURCES: [string, [string, string][]][] = [
  ["Siteimprove", [["Accessibility", PAGES.accessibility], ["Platform", PAGES.platform], ["Pricing", PAGES.pricing], ["Website report", PAGES.report], ["About Alfa", PAGES.alfa], ["Accessibility Code Checker, free and paid features", PAGES.checker], ["What the score counts", PAGES.score], ["Site Target Score", PAGES.target]]],
  ["Deque", [["Axe Monitor", "https://www.deque.com/axe/monitor/"], ["Axe-core", "https://www.deque.com/axe/axe-core/"]]],
  ["Silktide", [["Governance", "https://silktide.com/governance/"], ["Pricing", "https://silktide.com/pricing/"]]],
  ["Pope Tech", [["Features", "https://www.pope.tech/websites/features"], ["Pricing", "https://www.pope.tech/websites/pricing"]]],
  ["Pa11y", [["Pa11y Dashboard", "https://github.com/pa11y/pa11y-dashboard"], ["Pa11y Webservice", "https://github.com/pa11y/pa11y-webservice"], ["Pa11y", "https://github.com/pa11y/pa11y"]]],
];
export const sourceOf = (row: Row): string | null => (row.from ? PAGES[row.from] : null);
