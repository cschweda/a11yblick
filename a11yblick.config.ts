// a11yblick.config.ts
//
// Every number, port, path and default that a11yblick uses, in one file.
//
// HOW TO CHANGE SOMETHING
//
//   1. Change the value here.
//   2. Run `pnpm config:sync`.
//   3. Commit this file together with the files that command rewrote.
//
// Step 2 exists because some files cannot read TypeScript: the Docker Compose
// files, the Dockerfile, `rebuild.sh`, the Caddy and Nginx configuration, and
// `deploy/.env.example`. `pnpm config:sync` writes this file's values into
// them. `pnpm test` fails if any of them disagrees with this file, so a value
// changed in one place and forgotten in another cannot be committed unnoticed.
// The full list of rewritten files is in `scripts/config-sync.ts`.
//
// Everything written in TypeScript (the web app, the worker, the egress
// proxy, the demo site, the CLI, scan-core, db) imports this file directly.
//
// THREE KINDS OF VALUE
//
//   Defaults for an instance's own settings
//       The person running an instance sets these in `deploy/.env` (see
//       `settings` at the end of this file). What is here is the value used
//       when they set nothing. Changing it here changes it for every instance
//       that has not chosen its own.
//
//   Fixed values
//       Ports inside the containers, memory limits, sign-in limits, crawl
//       caps. Nobody sets these per instance; this file is the only place.
//
//   Values that change scan results          (the `scanning` section)
//       The viewport, the waits before the engines run, the page limits. A
//       change here can change what a scan finds, so it can change scores.
//       AGENTS.md rule 5 applies: run `pnpm corpus`, and if anything differs,
//       re-bless the ledger with a written reason.
//
// WHAT IS NOT HERE
//
//   - Secrets. a11yblick has none in configuration: the web container makes
//     its own and keeps them on a volume only it mounts.
//   - The scoring formula and the rule map: `packages/scan-core/src/score.ts`
//     and `rule-map/`. They are rules, not settings.
//   - Per-site settings (schedule, scope, page cap, stale limit). Those are
//     set in the app, site by site, and live in the database. Their starting
//     values are in `crawl` below.
//   - Constants that only describe how one algorithm works (how deep a stored
//     snippet goes, how a fingerprint is normalized). They stay beside the
//     code they belong to; changing them is changing the algorithm.
//
// This file must stay plain data: no imports, nothing computed from the
// environment. It is read by Node directly (type stripping), bundled into the
// web app, and copied into every image.

const MB = 1024 * 1024;

// ---------------------------------------------------------------------------
// Ports
// ---------------------------------------------------------------------------

/**
 * Every port a11yblick listens on.
 *
 * Only ONE of these is ever reachable from outside a container on a server:
 * `web.host`, and that one only from the server itself (127.0.0.1). Caddy or
 * Nginx stands in front of it and is the only thing that faces the internet.
 */
export const ports = {
  web: {
    /**
     * The port the web app is published on, on the server's own 127.0.0.1.
     * This is the port Nginx proxies to, and the one `rebuild.sh` asks for
     * `/health`. An instance overrides it with `A11YBLICK_PORT` in
     * `deploy/.env`.
     *
     * 5150, not 3000: 3000 is where a great many development servers and
     * Node apps listen, and an a11yblick instance often shares its server.
     */
    host: 5150,
    /**
     * The port the web app listens on inside its own container. Never
     * published as such: compose maps `host` above onto it, and Caddy reaches
     * it over the compose network. Changing it gains nothing on a server; it
     * is here so that no file has to carry the number itself.
     */
    container: 3000,
    /** `pnpm --filter @a11yblick/web dev` on a developer's machine. localhost only. */
    dev: 3900,
  },
  /**
   * The egress proxy, inside the compose network only. The worker is given
   * `http://egress-proxy:<this>` as its one way out (design §10.1). An
   * instance cannot change it; a developer running the proxy by hand can,
   * with `EGRESS_PORT`.
   */
  egressProxy: 3128,
  demoSite: {
    /** The demo site, inside the compose network only (`--profile demo`). */
    container: 8080,
    /** The demo site on a developer's machine (`apps/web/dev/seed.ts` expects it here). */
    dev: 4801,
  },
} as const;

/**
 * The ports the egress proxy lets the worker connect to on other people's
 * servers. A page that asks for anything else (a database port, an admin
 * panel) is refused. `EGRESS_PORTS` replaces the list when the proxy is run
 * by hand.
 */
export const egressAllowedPorts: readonly number[] = [80, 443];

/**
 * Connections the worker may have open through the egress proxy. `perPage`
 * is one page's share: Chromium opens at most 32 for ordinary requests, and
 * the rest is room for the page's WebSockets. A page that asks for more is
 * recorded as failed. `total` has room for four pages at once (three and a
 * spot check) and the scanner's own requests.
 */
export const egressConnections = { perPage: 64, total: 320 } as const;

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

/**
 * Limits on the containers, in Docker's own notation ("512m", "3g").
 * Written into the compose files by `pnpm config:sync`.
 */
export const containers = {
  web: {
    /** The web app uses about 80 to 90 MB at rest. */
    memory: "512m",
    /** Processes and threads. */
    pids: 512,
  },
  worker: {
    /**
     * Default for `WORKER_MEMORY`. The worker runs Chromium; allow about
     * `memoryPerPageGb` for each page scanned at once. 3g suits a 4 GB server
     * that does nothing else. A server shared with other programs wants less
     * (1536m and one page at a time works).
     */
    memory: "3g",
    /**
     * When `WORKER_CONCURRENCY` is not set, the worker scans one page at a
     * time for each this many GB of memory it can see.
     */
    memoryPerPageGb: 1.5,
    /** Chromium's shared memory. Too little and large pages crash the renderer. */
    sharedMemory: "1gb",
    /** Size of the worker's /tmp, its only writable place besides the data volume. */
    tmp: "1g",
    /** Processes and threads. A runaway page cannot fork the server to death. */
    pids: 2048,
    /**
     * The worker's weight when the processors are all busy; any other
     * container has 1024. The web app, and whatever else the server runs,
     * then comes before a scan. A share and not a ceiling: an idle server is
     * used in full, and the stack still starts on a server with fewer
     * processors than a ceiling would name (security audit of December 22,
     * 2026, finding 7).
     */
    cpuShares: 512,
    /**
     * How long Docker waits for the worker to stop. Pages in progress are
     * allowed to finish; the scan itself resumes where it was.
     */
    stopGrace: "90s",
  },
  egressProxy: {
    memory: "256m",
    /** Processes and threads: room for `lookupThreads` several times over. */
    pids: 512,
    /**
     * Threads Node may use for name lookups (`UV_THREADPOOL_SIZE`). Its
     * default is 4, of which lookups get half: two names whose servers do
     * not answer then hold up every other page's (security audit of
     * December 21, 2026, finding 2).
     */
    lookupThreads: 64,
  },
  demoSite: { memory: "128m" },
  /** Only in the Caddy variant (`deploy/docker-compose.yml`). */
  caddy: { memory: "256m" },
} as const;

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

/** Where things are kept. `container` paths are inside the images; `dev` paths are relative to `apps/web`. */
export const paths = {
  container: {
    /** Scan data. On the `data` volume, which web and worker both mount. `A11YBLICK_DB`. */
    db: "/data/a11yblick.db",
    /**
     * Accounts, sessions and the audit log. On the `private` volume, which
     * only web mounts: a page that broke out of the worker's browser cannot
     * read a password hash. `A11YBLICK_ACCOUNTS_DB`.
     */
    accounts: "/private/accounts.db",
    /** Where `rebuild.sh` and `a11yblick backup` put backups. `A11YBLICK_BACKUPS`. */
    backups: "/backups",
  },
  dev: {
    db: ".data/a11yblick.db",
    accounts: ".data/accounts.db",
  },
} as const;

// ---------------------------------------------------------------------------
// Instance defaults
// ---------------------------------------------------------------------------

/** What an instance gets when its `deploy/.env` says nothing. */
export const instance = {
  /**
   * The instance's time zone (`TZ`). Schedules ("Sunday at 2 a.m.") and every
   * time shown on screen are in it. This is NOT the time zone pages are
   * scanned in; that one is fixed, in `scanning.timeZone`.
   */
  timeZone: "America/Chicago",
  /**
   * The release this code is: the git tag without its "v". The app shows it
   * (Status, Can I trust this?), and every package.json carries the same
   * number; a test fails when one differs. Raise it with each deploy.
   */
  version: "1.0.112",
  /**
   * What a11yblick is, in two sentences, said the same way wherever someone
   * may meet it without knowing: every page of a11yblick.com, the app's
   * sign-in page and its public pages. (The README repeats it by hand.)
   */
  pitch:
    "a11yblick is an accessibility scanner for websites. It scans a single web page or crawls a whole website, tests every page against WCAG 2.1 A and AA with two outside engines, Siteimprove’s Alfa and Deque’s axe-core, and reports one score, with every problem it found and how to fix it.",
  /**
   * The same thing as a picture, for the top of every public page: a
   * heading, the three engines, and what is scanned and what is not.
   */
  what: {
    /**
     * The tagline ("Blick" is German for a glance). It says what a11yblick is
     * for, not what it proves: wherever it stands, the words "Automated WCAG
     * 2.1 AA score" stand near it. The social card repeats it by hand
     * (`.github/assets/og-image.html`).
     */
    tagline: "Your site’s accessibility, at a glance.",
    heading: "Alfa and axe-core test every page. IBM’s checker cross-checks them. One score.",
    /**
     * The engines, by name. Each sentence was read at its source on December
     * 27, 2026: Alfa's README (the engine of Siteimprove's own product), and
     * Deque's and Chrome's pages on Lighthouse (its accessibility audits run
     * on axe-core).
     */
    engines: [
      { name: "Alfa", by: "Siteimprove", text: "The engine Siteimprove uses in its own commercial accessibility product.", url: "https://github.com/Siteimprove/alfa" },
      { name: "axe-core", by: "Deque", text: "The engine behind the accessibility checks in Google Lighthouse.", url: "https://github.com/dequelabs/axe-core" },
      { name: "Equal Access", by: "IBM", text: "A third check. What only it reports goes to a person to judge.", url: "https://www.ibm.com/able/toolkit/tools/" },
    ],
    scans: "Web pages and whole websites, against WCAG 2.1 A and AA",
    doesNot: "Files that pages link to are listed, and are never in the score",
    instead: "To check one file, use",
    /**
     * The notice that automated testing is only part of a review. It stands
     * wherever a score does. The counts of requirements beside it come from
     * the rule map (`rule-map/coverage.json`); the outside figures were read
     * at their sources on December 25, 2026.
     */
    human: {
      heading: "Automated tests are only part of an accessibility review. Review by a person is still necessary.",
      text: "Automated tests detect many accessibility faults, but not all of them. This is true of a11yblick and of every other automated tool. A score, including a score of 100, reports the results of automated tests only. It does not show that a person with a disability can use the site.",
      testedTitle: "Addressed by automated tests",
      tested: "Examples: whether an image has a text alternative, whether a form field has a label, whether text has enough contrast. Most of these requirements are tested only in part.",
      untestedTitle: "Not addressed by automated tests",
      untested: "Examples: whether the reading order makes sense, whether keyboard focus moves in a logical order, whether an error message explains the error. For one of them, 1.4.10 Reflow, a11yblick looks for elements that are wider than a window 320 pixels wide and refers each to a person. It decides nothing itself.",
      judgment: "A person must also evaluate what automated tests cover only in part: for example, whether a text alternative describes the image, whether captions are accurate, and whether every function works with a keyboard and a screen reader.",
      reader: {
        title: "Review with a screen reader",
        text: "Review by a person includes using the site with a screen reader, such as NVDA or JAWS. The reviewer listens to what the screen reader announces, and judges whether it is accurate, complete and in a sensible order, and whether each function can be operated.",
        voicecap: "Voicecap, an open-source program by the Illinois Criminal Justice Information Authority, has NVDA read each page and records what NVDA announces. It supports this review and does not replace it: a person must still listen to Voicecap’s results and decide whether the page can be understood and used.",
        name: "About Voicecap",
        url: "https://github.com/ICJIA/voicecap",
      },
      sources: [
        { text: "W3C: “Knowledgeable human evaluation is required to determine if a site is accessible.”", name: "Evaluating Web Accessibility", url: "https://www.w3.org/WAI/test-evaluate/" },
        { text: "UK Government Digital Service: of 142 deliberate barriers on one test page, the best of 13 automated tools found 40% and the lowest 13% (2018).", name: "Accessibility tool audit", url: "https://alphagov.github.io/accessibility-tool-audit/" },
        { text: "Deque, which publishes axe-core: automated tests found 57% of the issues, counted by volume, in its study of first-time audits.", name: "Automated coverage report", url: "https://www.deque.com/automated-accessibility-coverage-report/" },
      ],
    },
    /**
     * For auditors and lawyers. True of the code: neither the scanner nor
     * the app calls an AI service (the engines are Alfa and axe-core, fixed
     * rules). If that ever changes, this sentence changes first. It says for
     * what: an AI assistant helped to write the software, and the page "How
     * this was built" says so (decided December 27, 2026).
     */
    noAi: {
      title: "No AI is used to test pages",
      text: "Every scored test is a fixed, published rule.",
    },
  },
  /** What it does not do, and where to go instead. The sentence ends with the link. */
  notFiles: { text: "It scores web pages and websites. The files that pages link to are listed, and are never in the score. To check one file, use", name: "audit.icjia.app", url: "https://audit.icjia.app/" },
  /** Where the name and mark in the header lead: the project's home page. */
  homepage: "https://a11yblick.com/",
    /** The documentation (docs-site), linked from the app and from the project's site. */
    homepageDocs: "https://docs.a11yblick.com/",
  /** The installation whose version and status stand in the bar on a11yblick.com. `netlify.toml` passes them on, so that a visitor's browser asks nobody else (apps/web/test/bar.test.ts checks that both name the same one). */
  homepageApp: "https://app.a11yblick.com/",
  /**
   * The help desk a11yblick.com names for questions, concerns, bugs and
   * access. Its address is left out on purpose: anyone could file a ticket.
   * An instance names its own with `A11YBLICK_HELP_NAME`.
   */
  homepageHelp: "ICJIA FreshService",
  /** The public source, for rows that open onto the code or test behind them. */
  repository: "https://github.com/cschweda/a11yblick",
  /** For whose websites the software was first written: said on the public summary, and true of every installation. */
  createdFor: "the Illinois Criminal Justice Information Authority (ICJIA)",
  /** The branch those links read. Set to "main" once this branch is merged. */
  sourceBranch: "main",
  /** Placeholder for `A11YBLICK_DOMAIN` in `deploy/.env.example`. */
  exampleDomain: "app.example.org",
  /**
   * `A11YBLICK_SCREENSHOTS`. A picture of each scanned page with the failing
   * elements outlined; form fields, email addresses and phone numbers are
   * blocked out before it is taken. About 100 to 500 KB a page.
   */
  screenshots: true,
  /**
   * The worker reports every few seconds. Silent for this long, the status
   * page and Admin → System say it is down.
   */
  workerSilentSeconds: 90,
  /** With less of the disk free than this, in percent, the status page and /health say it is low. */
  diskLowPercent: 10,
  /** How many scans the status page lists under its counts (those running, waiting, or ended in the last day). */
  statusScansListed: 50,
  /** How many groups of elements built the same way Needs review lists at once, the largest first; the next follow as these are judged. */
  focusGroupsListed: 50,
  /**
   * When the server's memory counts as low, as the part still available
   * (without swapping) of the whole. An admin's status page says so, and an
   * alert is recorded once it has been low for `samplesBeforeAlert` looks in
   * a row; another only after it was back above `recoverPercent`, or fell to
   * "very low".
   */
  memory: { lowPercent: 15, veryLowPercent: 7, recoverPercent: 20, lookEverySeconds: 20, samplesBeforeAlert: 3 },
  /**
   * The largest request the web app reads, in kilobytes. Its largest real
   * one is a list of 500 page addresses. Anything bigger is refused before
   * it is read, whatever proxy is in front (security audit of December 20,
   * 2026, finding 5).
   */
  requestBodyKb: 256,
  /** The picture an admin may supply for a site in place of the scan's: this size exactly, which the settings screen makes it. In base64 it has to fit in a request. */
  ownPicture: { width: 1280, height: 800, maxBytes: 180 * 1024 },
  /**
   * What kind of thing a site is (design §11.2). An admin gives a site any number of these; the Sites screen and the public
   * summary can list the sites of one. A new one is a line here. A name once used is not changed: sites keep it. None may be "none".
   */
  siteTags: [
    { id: "website", label: "Website", what: "a full website of the organization" },
    { id: "web-app", label: "Web app", what: "a tool people use to do one thing" },
    { id: "documentation", label: "Documentation", what: "a guide or manual" },
    { id: "project", label: "Project", what: "a small, one-off or test project" },
    { id: "data", label: "Data", what: "charts, maps, dashboards or statistics" },
    { id: "program", label: "Program", what: "a site for one program, grant or partner" },
    { id: "internal", label: "Internal", what: "for staff only" },
    { id: "archive", label: "Archive", what: "kept for reference, and no longer updated" },
  ],
  /**
   * Live status streams one account may hold open at once, over all its
   * tabs. Each one looks at the database every two seconds.
   */
  liveStreamsPerAccount: 20,
  /**
   * Requests for a whole site's results (its overview, its record, a list of
   * its checks) that one account may have waiting at once. They are worked
   * out one after another, with everything else answered in between; one past
   * this many is refused (security audit of December 22, 2026, finding 2).
   */
  heavyRequestsPerAccount: 12,
  /**
   * Decisions (verdicts, false positives, pages set aside) one account may make
   * in a minute. One that moves a score is written to the ledger for years, so
   * a script must not be able to fill it (security audit of December 25, 2026).
   */
  decisionsPerMinute: 120,
  /** Scans and rebuilds one account may ask for, cancel or resume in a minute: each is a line in the audit log for years. */
  asksPerMinute: 60,
  /** CSV downloads one account may have running at once. */
  downloadsPerAccount: 3,
  /** Screens being put together at once for one account, or for one link to a shared report; the next ones wait, and `waiting` is how many may. */
  screensPerAccount: { atOnce: 2, waiting: 20 },
  /**
   * The same for the public pages, for one network. Each is put together anew for every visitor, on the one process
   * that answers everyone, so a flood of them from one place waits for itself.
   */
  publicPagesPerNetwork: { atOnce: 2, waiting: 60 },
  /** A shared report or a public page that has not been read to its end after this long is cut off, so that a few slow readers cannot keep everyone else out. */
  sharedReportSeconds: 120,
} as const;

// ---------------------------------------------------------------------------
// Scanning: these change results
// ---------------------------------------------------------------------------

/**
 * How a page is loaded and when the engines run (design §5.1 to §5.3).
 *
 * A CHANGE HERE CAN CHANGE SCORES. Every scan on every instance uses these,
 * and the score ledger pins what they produce on the corpus. After a change:
 * `pnpm corpus`, then, if results differ and the difference is intended,
 * `node corpus/ledger.ts --bless --reason "…"`.
 */
/**
 * `whenPagesUnread`: what a site shows when some of its pages could not be
 * read (the scanner restarted, the server did not answer, a firewall blocked
 * them) and have no earlier result to stand for them. Design §7.3.
 *
 * - "provisional": the score over the pages that were read, marked
 *   provisional everywhere it appears, with the count and the list of the
 *   pages that were not read. The public summary says so too.
 * - "none": no figure at all ("Not scored") until every page has been read.
 *
 * A CHANGE HERE CHANGES SCORES: rule 5 applies.
 */
export const scoring: { whenPagesUnread: "provisional" | "none" } = {
  whenPagesUnread: "provisional",
};

/**
 * The colour a score is shown in: green from `good` up, amber from `caution`
 * up to `good`, red below `caution`. Colour only: nothing here changes a
 * score, and none of it says a site conforms to WCAG.
 */
export const scoreColours = { good: 90, caution: 70 } as const;

/**
 * A screen left open while a scan of its site waits or runs (design §6.4).
 * `lookSeconds`: how often it asks how the scan stands, a small question.
 * Everything it shows is a large one. That is read again when a scan has
 * ended, and in between when pages have been stored, but not within
 * `rereadSeconds` of the last time, nor within `rereadRest` times as long as
 * that took. Nothing here changes a result.
 */
export const openScreen = { lookSeconds: 5, rereadSeconds: 60, rereadRest: 20 } as const;

export const scanning = {
  /**
   * Raise by one when a change to how pages are read or judged can make a
   * finding appear or go away and no engine, rule map or exceptions version
   * changes with it. It is stamped on each scan (from 2 on), so a failure
   * that such a change takes away is not called fixed (design §8.3).
   */
  revision: 3, // 2: frames are scrolled through as well; 3: two checks of colour (design §5.18)
  /** The button a site's settings name, in a box in front of a page (design §5.15): how long to try to press it, and how long the page then gets to answer. */
  popUp: { pressMs: 5_000, settleMs: 500 },
  /** Every page is rendered at this size. Contrast, reflow and what is visible depend on it. */
  viewport: { width: 1280, height: 1024 },
  /**
   * Measuring contrast where the engines could not decide (design §5.9): text
   * over a picture, a gradient or a positioned layer. The measurement is shown
   * to the reviewer beside the item; it never changes a result or a score.
   * `maxPerPage` and `budgetMs` bound the time one page can take (a long
   * article can have over a hundred footnote arrows); `varianceStdDev` is how
   * much the colours behind the text may differ before the background counts
   * as a picture and the least favourable point is used. Text with no place
   * on the page at the size above (a phone's menu) is measured at `phone`.
   */
  contrast: { measure: true, maxPerPage: 200, budgetMs: 20_000, varianceStdDev: 12, phone: { width: 375, height: 812 } },
  /**
   * Pictures of an element with and without the keyboard's focus, for the
   * ones only a person can judge (design §5.10). They are shown to the
   * reviewer and never change a result or a score. Taken only when page
   * pictures are. `budgetMs` and `maxPerPage` bound the time one page takes;
   * `difference` is how far a pixel's red, green or blue must move (of 255)
   * to count as changed; `clearRatio` is the contrast between before and
   * after from which a changed pixel counts as clear.
   */
  focus: { capture: true, maxPerPage: 40, budgetMs: 30_000, settleMs: 100, marginPx: 16, maxWidthPx: 1000, maxHeightPx: 600, difference: 6, clearRatio: 3, maxBytes: 2 * MB },
  /**
   * Images full of text (design §5.12). An image at least `minSidePx` each way
   * and `minAreaPx` in all is read, enlarged by `scale`; a person is asked
   * about it when `missingWords` or more of its different words, of
   * `minLetters` or more, are nowhere on the page, and they are at least
   * `missingShare` of them: a page that has most of a long text is left alone. Only words the reader is at
   * least `minConfidence` (of 100) sure of count. On December 24, 2026 the
   * images surveyed on seven sites were flyers and newsletters with 11 missing
   * words or more, and photos and software screenshots with 9 or fewer, but for
   * one screenshot of a web page (22).
   * `maxPerPage`, `imageMs` and `budgetMs` bound the time one page takes. It
   * is not taken from `limits.pageMs`, and the two together stay below
   * `crawl.stallMinutes`. On December 27, 2026 a page with 42 photographs took
   * 25 seconds on a Mac; the server, about ten times slower, had read 12 of
   * them in the two minutes it then had.
   * `remembered` is how many images' words are kept in memory, so that a
   * banner on every page is read once. `picture`: the picture kept of an image
   * that still could not be read, with this much of the page around it.
   */
  imageText: { read: true, minSidePx: 200, minAreaPx: 90_000, scale: 2, maxWidthPx: 2_600, maxHeightPx: 3_000, minLetters: 4, minConfidence: 70, missingWords: 15, missingShare: 1 / 3, maxListed: 200, maxPerPage: 200, imageMs: 60_000, budgetMs: 6 * 60_000, remembered: 300, picture: { besidePx: 16, belowPx: 180, maxWidthPx: 1000, maxHeightPx: 800, budgetMs: 60_000, maxBytes: 4 * MB } },
  /**
   * Whether a page can be read in a narrow window (design §5.17, WCAG
   * 1.4.10). `width` is the criterion's own: 320 CSS pixels, a window of
   * 1,280 enlarged to 400%. The page is looked at every `stillMs` until two
   * looks in a row are the same, `looks` times at most. A person is asked
   * about `maxAsked` elements of one page at most, the first ones in it.
   */
  reflow: { width: 320, stillMs: 250, looks: 8, maxAsked: 20 },
  /** Links that differ from their sentence in colour and typeface only (design §5.18). On a page with more than these, the page as a whole is asked about. */
  colours: { maxLinks: 200 },
  /**
   * A third engine, IBM's Equal Access Checker, beside the score and never in
   * it (design §5.14). `capMs`: the longest it may take on a page. It needs
   * a third to half a second on most pages of the corpus on a Mac and 2.7 on the largest (3,709 elements); a small server is
   * six to ten times slower. Generous on purpose: with a tight limit, whether a page is cross-checked depends on how busy
   * the machine is, so the same page would not give the same result.
   */
  crossCheck: {
    run: true,
    capMs: 60_000,
    /**
     * IBM's rules that are not run. `style_focus_visible` compares each element with each style rule: on a site with
     * 10,000 style rules it took three quarters of the time, and on the server the whole limit, so that the engine
     * gave no answer at all. It can only pass or ask a person, never fail.
     */
    leaveOut: ["style_focus_visible"],
  },
  /**
   * The time zone pages are rendered in, the same on every instance so that
   * a page showing a date gives the same result everywhere. Not `TZ`.
   */
  timeZone: "America/Chicago",
  /** The address in the scanner's user agent, where a site's owner can read what visited them. */
  userAgentUrl: "https://a11yblick.com/scanner",
  /** The DOM must be still for this long before the engines run. */
  quietMs: 500,
  /** The longest the wait for a still DOM may take. After it, the engines run anyway. */
  stabilizeCapMs: 5_000,
  /**
   * How often a page is scrolled through, at most, so that what loads on
   * coming into view does. Once is enough unless content arrives afterwards;
   * the limit is for a page that never stops adding some.
   */
  scrollPasses: 4,
  /**
   * The frames in a page are scrolled through as well, and the frames in
   * them: a story map or a dashboard loads its parts as its reader reaches
   * them. At most so many frames of a page, none smaller than `minSidePx`;
   * `rounds`: how often frames that arrived meanwhile are looked for;
   * `quietMs` and `frameMs`: how long one must be still, and the longest it
   * is given; `budgetMs`: the longest all of them take.
   */
  innerFrames: { max: 20, minSidePx: 50, rounds: 4, quietMs: 750, frameMs: 10_000, budgetMs: 40_000 },
  /**
   * How far the page's clock is moved forward, once, before the engines run.
   * A timer the page set for later (a script that patches attributes two
   * seconds after load, a banner on a delay) fires now instead of at some
   * point during or after the scan, which is what made results differ from
   * run to run.
   */
  timerHorizonMs: 5_000,
  /**
   * How long stabilization waits for the page's own requests to finish. A
   * single-page app is an empty shell at `load`: its content arrives from an
   * API afterwards, and the DOM can sit perfectly still while it waits.
   */
  networkCapMs: 10_000,
  /** A page that goes past any of these is `failed`, not scored (design §5.2). */
  limits: {
    /** Time to the page's `load` event. */
    loadMs: 30_000,
    /** Everything the page downloads. */
    transferBytes: 15 * MB,
    /** Elements in the page. */
    elements: 50_000,
    /**
     * Everything done with one page, from opening it to its picture. A page
     * whose script never yields answers nothing, so without this it would
     * hold its place in the scanner for good. Far above what a real page
     * takes (the slowest recorded one: 40 seconds), and below
     * `crawl.stallMinutes`.
     */
    pageMs: 5 * 60_000,
    /**
     * Memory (MB) Alfa may use for one page, on the thread it runs on. A page
     * that needs more is recorded as failed; the scanner goes on.
     */
    engineMemoryMb: 1024,
    /**
     * Alfa's thread is used again for the next page unless its memory (MB)
     * has grown past this; then it is ended, which gives the memory back, and
     * the next page starts a new one.
     */
    engineKeepMb: 256,
  },
  /** Pages rendered in one browser before it is closed and a fresh one started (memory creeps). */
  recycleBrowserEvery: 200,
  picture: {
    /** A page taller than this is cut off in its picture. */
    maxHeightPx: 6_000,
    /**
     * On a page taller than this, pictures are taken inside the window. To
     * show what is outside it, the browser puts the whole page together
     * again, which on a page 185,000 pixels tall took 28 seconds a picture
     * on a Mac (December 28, 2026) and used up the time of what came after.
     */
    tallPagePx: 50_000,
    /** Failing elements outlined and numbered in one picture, at most. */
    maxMarks: 60,
    /** After the animations of a page are stopped for its picture, it has this long to start them again; then they are stopped where they are. */
    stillMs: 50,
    /** Places covered in grey in one picture, at most; a page with more gets no picture. */
    maxCovered: 3_000,
    /** A page with more frames than this gets no picture. */
    maxFrames: 200,
    /** Characters of markup the scanner will ask the browser to describe at once, when it looks for the parts of a page its scripts cannot reach. */
    maxMarkupChars: 32_000_000,
    /** The web app serves no picture file larger than this. */
    maxBytes: 12 * MB,
    /** The small picture of a site's home page, on its card: this much of the top of the page. */
    homeHeightPx: 800,
    /** It is taken until two in a row are the same, this often at most, each in this time; its images are waited for this long first. */
    homeTries: 5,
    homeShotMs: 5_000,
    homeImagesMs: 5_000,
    /** A scan of other pages opens the home page for this picture alone, for this long at most. */
    homeLookMs: 30_000,
  },
} as const;

// ---------------------------------------------------------------------------
// Crawling
// ---------------------------------------------------------------------------

/** How a site's pages are found (design §6.1), and when a scan gives up. */
export const crawl = {
  /** Pages visited when the site sets no cap of its own. */
  defaultPageCap: 5_000,
  /** Link depth followed when the site sets no cap of its own. */
  defaultDepthCap: 8,
  /** Variants of one path that differ only in the query string, at most (calendars, filters). */
  queryVariants: 20,
  /**
   * An address with a trailing slash and the same address without one are
   * one page (design §6.1): the first spelling the site gives is scanned,
   * the other is set aside, and a stored copy of the other is retired. Turn
   * off only for a site that serves different pages at the two.
   * A CHANGE HERE CHANGES WHICH PAGES A SCORE COVERS: rule 5 applies.
   */
  slashTwinsAreOnePage: true,
  /**
   * On a site whose address is https, a page's http address is the same page:
   * the https one is scanned and a stored copy under http is retired. Turn off
   * only for a site that serves different pages at the two.
   * A CHANGE HERE CHANGES WHICH PAGES A SCORE COVERS: rule 5 applies.
   */
  httpAddressIsHttpsPage: true,
  /**
   * Once a scan's list holds this many addresses, a link that would only be
   * noted as skipped is no longer written down. What is visited does not
   * change: an address to visit is always listed (the page cap bounds those).
   */
  addressesNoted: 50_000,
  /**
   * Addresses written to a scan's list in one go. Nobody else can write to the
   * database meanwhile (the web app waits five seconds at most), so this is
   * kept small. It changes how long that takes, never what is listed.
   */
  writtenAtOnce: 250,
  /** Sitemaps named by robots.txt that are read, at most. */
  robotsSitemaps: 5,
  /** Sitemap files read in one discovery, across every sitemap and index. */
  sitemapFiles: 50,
  /** Time one discovery may spend reading sitemaps. */
  sitemapBudgetMs: 5 * 60_000,
  /** One sitemap file, at most. This is the sitemap protocol's own limit. */
  sitemapMaxBytes: 50 * MB,
  /** Entries read in one sitemap file, at most: the protocol's own limit too. A small packed file can hold millions. */
  sitemapMaxEntries: 50_000,
  /** Redirects followed when fetching a sitemap or robots.txt. */
  sitemapMaxRedirects: 5,
  /**
   * When more than this share of the pages scanned so far were blocked by a
   * firewall, the scan pauses and raises an alert (design §5.2). 0.1 is 10%.
   */
  blockedShareToPause: 0.1,
  /** A scan whose worker has said nothing for this long is marked `stalled`. */
  stallMinutes: 15,
  /** The web app raises an alert when the worker has reported nothing for this long. */
  workerSilentMinutes: 10,
  /** A page the scanner went down on this many times is recorded as failed, and not tried again in that scan. */
  lostAtMost: 3,
  /**
   * When the scanner cannot reach its own egress proxy (it is restarting,
   * during an update), the page is not at fault: it is put back and tried
   * again after a wait, this many times, before it is recorded as failed.
   */
  proxyRetries: 12,
  proxyRetryWaitMs: 10_000,
  /** Characters of an address past which it is not a page's: such a link or sitemap entry is left out. */
  addressMaxLength: 2000,
  /** A sitemap or robots.txt whose connection is cut before any answer is asked for this many times in all, at once. */
  cutConnectionTries: 3,
  /**
   * When robots.txt does not answer (a dropped connection, a server error), it
   * is asked for again after each of these waits. Only then is it taken as
   * unreadable, and nothing on the site is crawled in that scan.
   */
  robotsWaitsMs: [5_000, 30_000, 90_000],
  /** Time a scan may spend reading robots.txt, the waits included. */
  robotsBudgetMs: 4 * 60_000,
  /** The same for "Check one page", where a person is waiting for the answer. */
  robotsBudgetSpotMs: 60_000,
  /** Rules of a robots.txt that are kept; a longer file is noted on the scan. */
  robotsRules: 5000,
  /** Of those, rules with a `*`: each is looked for all through every address. */
  robotsWildcards: 300,
  /** What a scan notes about itself: at most this many notes, each at most this long. */
  notes: { most: 100, length: 400 },
  /**
   * A site's results older than this still count toward the score but are
   * flagged (design §7.3). This is only what the app shows where a site has
   * none stored; each site's own value is in the database.
   */
  defaultStaleDays: 30,
  /** While a scan runs, the pages it could not read are listed as they happen: the newest this many. */
  notReadShownLive: 25,
  /** A list of issues names the pages each issue is on, by address: the first this many, then a count of the rest. */
  issuePagesShown: 3,
  /** Addresses listed under an element in Needs review that is on several pages. */
  reviewPagesShown: 100,
  /**
   * Scans that run at once, whatever their kind and whoever asked. Any others
   * wait in the queue. No environment variable raises it.
   */
  scansAtOnce: 2,
  /**
   * A scan that has been at work this long gives its place to whoever waits,
   * and goes on after them where it stopped. The longest full scan takes
   * about 8 hours now; two early ones took 13 and 14. One that long loses
   * nothing by it: it only lets others go in between.
   */
  turnHours: 12,
  /** After this many pages in a row that used up all the time a page has, the scan pauses and raises an alert. */
  slowPagesToPause: 10,
  /**
   * A scan the scanner went down with this many times in a row, with no
   * address dealt with in between, is ended as failed. More than
   * `lostAtMost`, so that a page that is to blame is given up first.
   */
  scanLostAtMost: 5,
  /** And this many times in all while no other scan was at work, however much was read in between: a site can crash the scanner on every other page. */
  scanLostInAll: 20,
  /** After this many crashes with another scan at work beside it, each goes on alone, so that the one to blame is known. */
  scanLostBeside: 3,
  /** All the time a check of one page has: somebody waits for it, and others wait behind it. The slowest real page took 40 seconds. */
  spotPageMs: 120_000,
  /** Scan requests one person may have waiting, over all sites. A schedule is never refused, and joining a request that waits is always possible. */
  waitingPerPerson: 10,
  /**
   * A request that has waited this long goes before every newer one, whoever
   * asked for those: nobody can keep a scan waiting for ever by asking for others.
   */
  waitedLongHours: 6,
  /** A rescan of at most this many pages goes ahead of a long scan's pages; a longer list takes turns with it. */
  rescanFirstPages: 25,
  /** Pages one pasted list may name, on a site's Pages screen, and the characters it may have. */
  rescanPaste: { pages: 500, characters: 200_000 },
  /** Lists of pages asked for while one waits become one, up to this size; past it the answer is to ask for a full scan. */
  rescanList: { pages: 10_000, kilobytes: 2048 },
  /** Pages listed at most when such a list is opened in place; the rest are on the issue's own screen. */
  issuePagesListed: 500,
  /**
   * How often the worker looks, between its passes of two seconds, whether
   * someone has asked for a check of one page. A look reads one number and no
   * table.
   */
  lookMs: 200,
  /** "Check a page": at most this many waiting or running for one person. */
  spotChecksAtOnce: 3,
  /** "Check one page", for a page that belongs to no site: at most this many an hour for one person, so that the scanner cannot be made to press on someone else's server. */
  pageChecksPerHour: 30,
} as const;

// ---------------------------------------------------------------------------
// Accounts and sign-in
// ---------------------------------------------------------------------------

/** Sign-in rules (design §10.2 and §10.3). */
export const accounts = {
  password: {
    /** Shortest password accepted. */
    minLength: 12,
    /** Longest. Hashing a megabyte of "password" is a way to slow a server down. */
    maxLength: 256,
  },
  session: {
    /** Signed out after this long without a request. */
    idleMinutes: 8 * 60,
    /** Signed out this long after signing in, whatever happens. */
    absoluteDays: 14,
  },
  /**
   * Emails to an account's own owner: a sign-in from a new network, another
   * phone, a new password, new backup codes, or the right password typed from
   * a new network without a right code. Only where email is set up.
   */
  ownerMail: {
    /** One that the mail service did not take is tried again after so many minutes, each time; then it is given up. */
    waitMinutes: [1, 5, 15, 60, 240, 720],
    /** Of one kind, for one account, in a day. The last says that it is the last; the audit log has the rest. */
    aDay: 10,
    /** The same for a password typed without a right code: one for each network, and no more than this. */
    typedADay: 3,
    /** Such a message waits this long: a sign-in that is finished meanwhile needs none. */
    typedAfterMinutes: 15,
    /** The web app looks this often for messages that wait. A new one is sent at once. */
    lookEverySeconds: 60,
    keepDays: 30,
  },
  signIn: {
    /** Failed sign-ins from one address in the window before it must wait. */
    perAddress: 20,
    /**
     * The same for a wider IPv6 network (a /48, which one customer may hold:
     * 65,536 of the /64 networks that the limit above counts).
     */
    perWideNetwork: 100,
    /**
     * Right passwords without a code, for one account from one network in the
     * window, before it must wait. They are no failures and lock nobody, but
     * each costs a whole check of the password.
     */
    codeAsksMost: 40,
    /**
     * An account's owner is sent an email when it is signed in to from a
     * network it has not used in this many days. Only where email is set up.
     */
    networkKnownDays: 90,
    /** Passwords being checked, or waiting to be, at once. A sign-in past this is asked to try again, and is not counted. */
    checksAtOnce: 32,
    /** The window, for the limit above. */
    windowMinutes: 15,
    /** Failures in a row before an account is locked. */
    lockAfter: 5,
    /** First lockout; doubles with each further failure, to `lockMaxMinutes`. */
    lockMinutes: 15,
    /**
     * No lock is longer than this. It was a day until the security audit of
     * December 20, 2026: anyone who knows an address can cause a lock, so a
     * long one is a way to keep an account's owner out. An admin can lift a
     * lock (Admin → People).
     */
    lockMaxMinutes: 60,
    /** Added before answering, per failure in a row, to 5 seconds at most. */
    delayStepMs: 500,
  },
  /** Two-step sign-in: a code from an authenticator app after the password. Everyone must use it; there is no setting for that. */
  twoStep: {
    /**
     * Codes accepted before and after the current one, each 30 seconds: for a
     * phone whose clock is a little off, and a code typed as it changes.
     */
    stepsEitherSide: 1,
    /** Setting it up must be finished within this long; after that it is begun again. */
    setupMinutes: 15,
    /**
     * How long an account without it can be signed in to with its password
     * alone, to set it up: from the day the account is made, the day a
     * superadmin turns it off for somebody who has lost the phone, or the day
     * a link for a new password is used. After that a new link is needed.
     * Otherwise whoever learns the password of a forgotten account could
     * register a phone of their own (security audit of December 29, 2026).
     */
    setupHours: 72,
    /**
     * Wrong codes after the right password, within `wrongCodesDays`, after
     * which that password stops working and a new one has to be chosen with a
     * link. The lock on failed sign-ins only slows a guesser who never stops.
     * To be stricter, lower the number, not the days: with fewer days the
     * count begins again sooner, and a guesser has more tries.
     */
    wrongCodesMost: 20,
    wrongCodesDays: 30,
    /** Backup codes given when it is turned on, each good for one sign-in. */
    backupCodes: 10,
  },
  /** The account screen's "current password" field. */
  passwordChange: {
    /** Wrong tries in the window before every session of the account is ended. */
    maxWrong: 5,
    windowMinutes: 15,
  },
  /**
   * Before a superadmin changes who may do what, the password is asked for
   * again, with a code where two-step sign-in is on. It holds for this long.
   */
  confirmedMinutes: 10,
  /** A link to choose a new password works for this long, and once. */
  passwordResetHours: 24,
  /** The same link, asked for on the sign-in page and sent to the account's own address. Only where email is set up. */
  forgotten: {
    linkMinutes: 60,
    /** For one account in 24 hours. None ends another: somebody else's asking must not end the link its owner has. */
    aDay: 3,
    /** Requests that wait for their turn, a second or two each. More are dropped, with the same answer. */
    waitingMost: 50,
    /** The same for one network, so that nobody can take all the turns. */
    waitingFromOne: 5,
    /** and for a wider IPv6 network, a /48, which one customer may hold */
    waitingFromWide: 15,
    /** How long the count of requests for an account is kept and shown. */
    keptDays: 90,
  },
  /** An invitation link works for this long. */
  invitationDays: 7,
  /**
   * How long an editor or an auditor has access, in days from the day they
   * accept. A superadmin may choose another number between the two limits, or
   * no end; an admin gives and renews `defaultDays`. Admins have no end.
   */
  access: { defaultDays: 30, leastDays: 3, mostDays: 365 },
  /** A link to a report on one site, made to be sent to people with no account, works for this long unless it is turned off. */
  sharedReportDays: 365,
  /** The longest note, in characters: a long email thread fits. Notes are kept for good. */
  noteMaxChars: 60_000,
  /**
   * Notes one account can add in an hour, and in 24 hours. There is no limit
   * on how many are kept; but none is ever deleted, so a script must not be
   * able to fill the disk with them (security audit of December 26, 2026).
   */
  notesPerHour: 120,
  notesPerDay: 500,
  /** The one-time setup link printed in the web container's log works for this long. */
  setupMinutes: 60,
} as const;

// ---------------------------------------------------------------------------
// Retention and backups
// ---------------------------------------------------------------------------

/**
 * What is kept and for how long (docs/operations.md, "What is kept").
 * Scores, trends, issues, occurrences, review decisions and the audit log are
 * kept for good and have no setting. The scan ledger is kept for `ledgerYears`.
 */
export const retention = {
  /**
   * Default for `A11YBLICK_KEEP_SCANS`. Page-by-page detail is kept for this
   * many of each site's most recent finished scans. A page's newest result is
   * never pruned, because the score is made of those.
   */
  keepScans: 10,
  /**
   * The scan ledger: what every scan found on every page, hash-chained and
   * never changed (design §9.1). An entry is kept this many years, whatever
   * `keepScans` says and even if its site is deleted. 7 is the retention
   * period for this kind of record under the State of Illinois' schedules;
   * an instance elsewhere sets its own. The database itself refuses to
   * delete a younger entry. Allow about 1.5 KB for each page of each scan:
   * a 2,000-page site scanned weekly is roughly 160 MB a year.
   */
  ledgerYears: 7,
  /** Finished "check a page" results are deleted after this many days. */
  spotCheckDays: 7,
  /** Alerts are deleted this many days after someone has seen them. */
  seenAlertDays: 90,
  /**
   * `rebuild.sh` takes a backup before every update and keeps this many;
   * older ones are deleted. They are apart from the nightly ones, so a day
   * with many updates cannot push out last week's.
   */
  backupsKept: 14,
  /**
   * The nightly backup (design §13.3). The web app takes it by itself, into
   * the folder `nightly` inside `paths.container.backups`; nothing has to be
   * set up on the server.
   */
  nightly: {
    /** When, in the instance's time zone: before the night's scans, which usually start at 2. */
    hour: 1,
    minute: 30,
    /** The newest this many are kept, and only sound ones are counted. */
    kept: 14,
    /** The status page and `doctor` say a backup is late when the newest is older than this. */
    staleHours: 30,
    /** After a failure it is tried again this much later. */
    retryMinutes: 60,
    /** The web app looks this often whether one is due. */
    lookEverySeconds: 60,
    /** One that takes longer than this is stopped, and counts as failed. */
    timeoutMinutes: 30,
  },
  /**
   * The weekly copy in a second place (design §13.3): the newest nightly
   * backup, encrypted here, in a storage bucket apart from this server. Off
   * until the bucket and its key are in `.env` (`deploy/offsite.sh` asks).
   */
  offsite: {
    /** When, in the instance's time zone: 0 is Sunday. After that night's backup. */
    weekday: 0,
    hour: 2,
    minute: 30,
    /** The newest copy of this many weeks is kept, and the first of this many months. */
    weeks: 12,
    months: 12,
    /** Nothing younger than this is removed: cold storage bills a copy for 30 days whatever happens to it. */
    neverRemoveUnderDays: 30,
    /** The status page, /health and `doctor` say the copies are late when the newest is older than this. */
    staleDays: 8,
    /** After a failure it is tried again this much later. */
    retryMinutes: 60,
    /** One that takes longer than this is stopped, and counts as failed. */
    timeoutMinutes: 60,
    /** A storage service that says nothing for this long has failed. */
    silentSeconds: 60,
  },
} as const;

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------

/** Limits on a module (design §3; modules never score). */
/** `a11yblick ci`: a pull request's preview compared with the live site (design §17.1). */
export const ci = {
  /** Pages compared, at most, unless `--max` says otherwise. */
  maxPages: 20,
  /** Pages open in the browser at once, preview and live together. */
  concurrency: 3,
  /** Paths a hosting service adds to its previews (Netlify's toolbar and its measuring script), refused on both sides. */
  refusePaths: ["/.netlify/scripts/"],
  /** New failures written out in full in the report; the rest are counted. */
  shownInReport: 25,
} as const;

export const modules = {
  /** A module that takes longer than this on one page is stopped; the scan goes on. */
  timeoutMs: 10_000,
  /** Findings accepted from one module for one page. */
  maxFindings: 1_000,
} as const;

/**
 * Email (optional). When an instance has a Resend API key, an invitation is
 * sent to the person as well as shown to the superadmin. Without one, nothing
 * is sent and the link is passed on by hand, as before. The key is read by
 * the web container only; the worker never has it.
 */
export const mail = {
  /** Resend's send endpoint. */
  apiUrl: "https://api.resend.com/emails",
  /** How long one send may take before it is given up; the link is still shown. */
  timeoutMs: 10_000,
  /** New alerts, emailed to every superadmin when email is set up. */
  alerts: {
    /** The web app looks this often for new ones. */
    lookEverySeconds: 60,
    /** After a send that failed for everyone, the next try is this much later. */
    retryMinutes: 15,
    /**
     * Messages a day about alerts the worker raised, to each superadmin. The
     * web app's own alerts are not limited by it.
     */
    atMostADay: 12,
  },
  /** What scans found that is new, emailed to every superadmin when email is set up. */
  news: {
    /** Scans that run or wait are let finish first, for one message about them all, but it is held no longer than this after the first of them ended. */
    waitMinutes: 180,
    /** Messages a day to each superadmin. What is found after the last is in the first of the next day. */
    atMostADay: 12,
    /** Sites named in one message; the rest are counted. */
    sites: 30,
  },
} as const;

// ---------------------------------------------------------------------------
// The settings an instance can set
// ---------------------------------------------------------------------------

/** One line of `deploy/.env`. */
export interface Setting {
  /** The variable's name. */
  name: string;
  /** What `deploy/.env.example` carries. Empty means "not set". */
  example: string;
  /** Shown above it in `deploy/.env.example`, one line per entry. */
  about: string[];
}

/**
 * The words an installation may want to choose for itself. These are the ones
 * used unless it does. To change them, set the variable named beside each in
 * `deploy/.env` and run `./rebuild.sh --no-pull`. An update leaves that file
 * alone. A change made here instead may conflict with the next update.
 */
export const notices = {
  /**
   * Said after "file a ticket with ...", wherever the app sends people to
   * the help desk (`A11YBLICK_HELP_NAME`): on screens, in refusals, at the
   * top of CSV files and in the Word report. `A11YBLICK_HELP_NOTE`.
   */
  help: "Please do not contact the web developer directly.",
  /** The last line above the table in every CSV file. `A11YBLICK_CSV_NOTE`. */
  csv: "Automated tests find some accessibility problems, not all of them.",
  /** The longest of either, in characters. Always one line. */
  mostChars: 300,
} as const;

/**
 * What a screen reader said on the pages, from the reports Voicecap
 * publishes. Shown beside a page's results, never in the score. Off until
 * `A11YBLICK_VOICECAP_URL` is set.
 */
export const voicecap = {
  /** How often the list of reports is asked for. A report is fetched only when the list says it changed. */
  everyHours: 6,
  firstAfterSeconds: 20,
  timeoutMs: 30_000,
  /** The largest report so far is 8 MB. */
  maxBytes: 16 * MB,
  /** The list of reports is a few KB. */
  maxListBytes: 1 * MB,
  maxSites: 200,
  /** Pages kept of one report; the largest so far has about 300. */
  maxPages: 5_000,
  /** What reads the reports is a process of its own, held to this much memory and time. */
  childMemoryMb: 160,
  childMinutes: 10,
} as const;

/** One kind of address that leads to an item of content on another service. */
export interface ContentService {
  /** the service's host, and every host under it */
  host: string;
  /** what the path looks like, as a regular expression */
  path: string;
  name: string;
  kind: string;
  /** parts of the query that say which item it is: without them it is none, and nothing else of the query is kept */
  needs?: readonly string[];
  /** the part after # says which item it is */
  hash?: boolean;
  /** the one address an item with several is known by; $1 is what the path's group matched */
  as?: string;
  /**
   * the address opens a page of the supplier's own website with the content inside it, as a video's does: a test
   * would report on that website and say nothing of the content. It is opened for its title and picture only, like
   * what a page only links to, has no automated result, and is for a person to check. The owner's decision of December 30, 2026.
   */
  inside?: boolean;
}
const YOUTUBE = "https://www.youtube.com/watch?v=$1";
/**
 * Content published on another service that pages link to or show (design
 * §10.9), tested at its own address, one item at a time and only while no
 * scan runs. A service that is not here is another website: its pages are
 * not opened.
 */
export const elsewhere = {
  /**
   * The longest the test of one item may take. Short, by the owner's decision of December 29, 2026: the list is
   * for the author, who has to check each item in any case, and the test is an extra.
   */
  pageMs: 120_000,
  services: [
    { host: "storymaps.arcgis.com", path: "^/(?:stories|collections|briefings)/\\w+", name: "ArcGIS", kind: "Story map" },
    { host: "experience.arcgis.com", path: "^/experience/\\w+", name: "ArcGIS", kind: "Map" },
    { host: "survey123.arcgis.com", path: "^/share/\\w+", name: "ArcGIS", kind: "Form" },
    { host: "arcgis.com", path: "^/apps/(?:dashboards|instant|webappviewer|mapviewer)/.+", needs: ["id"], name: "ArcGIS", kind: "Map" },
    { host: "arcgis.com", path: "^/apps/(?:opsdashboard/|dashboards/)", hash: true, name: "ArcGIS", kind: "Data dashboard" },
    { host: "arcgis.com", path: "^/apps/(?:MapSeries|MapJournal|Cascade|webappviewer|View)/", needs: ["appid"], name: "ArcGIS", kind: "Map" },
    { host: "public.tableau.com", path: "^/(?:views/[^/]+/[^/]+|app/profile/[^/]+/viz/.+)", name: "Tableau Public", kind: "Data dashboard" },
    // The State of Illinois' own Tableau server.
    { host: "public.data.illinois.gov", path: "^/(?:t/[^/]+/)?views/[^/]+/[^/]+", name: "Tableau", kind: "Data dashboard" },
    { host: "app.powerbi.com", path: "^/view$", needs: ["r"], name: "Power BI", kind: "Data dashboard" },
    { host: "app.powerbigov.us", path: "^/view$", needs: ["r"], name: "Power BI", kind: "Data dashboard" },
    { host: "youtube.com", path: "^/watch$", needs: ["v"], as: "https://www.youtube.com/watch", name: "YouTube", kind: "Video", inside: true },
    { host: "youtube.com", path: "^/(?:embed|shorts|live)/(?!videoseries)([\\w-]{11})(?:/|$)", as: YOUTUBE, name: "YouTube", kind: "Video", inside: true },
    { host: "youtube-nocookie.com", path: "^/embed/(?!videoseries)([\\w-]{11})(?:/|$)", as: YOUTUBE, name: "YouTube", kind: "Video", inside: true },
    { host: "youtu.be", path: "^/([\\w-]{11})(?:/|$)", as: YOUTUBE, name: "YouTube", kind: "Video", inside: true },
    { host: "vimeo.com", path: "^/(?:video/)?(\\d+)(?:/|$)", as: "https://vimeo.com/$1", name: "Vimeo", kind: "Video", inside: true },
    { host: "constantcontactpages.com", path: "^/\\w+/.+", name: "Constant Contact", kind: "Email sign-up form" },
    { host: "docs.google.com", path: "^/forms/d/.+", name: "Google Docs", kind: "Form" },
    { host: "docs.google.com", path: "^/(?:document|presentation|spreadsheets)/d/.+", name: "Google Docs", kind: "Document", inside: true },
    { host: "issuu.com", path: "^/[^/]+/docs/[^/]+", name: "Issuu", kind: "Publication", inside: true },
  ] as readonly ContentService[],
  /** Items kept for one site, at most. */
  perSite: 2_000,
  /** and how many times a site's pages may lead to any of them. Past either, what is left out is not listed, and the site's score stays below 100 */
  linksPerSite: 50_000,
  /** Each is opened again after so many days, whether or not it could be tested. */
  testAgainDays: 7,
  /** How many of them a site's card names; the rest are on the site's own list. */
  onCard: 3,
  /** The picture of the top of an item, and how many of them one report holds: more make a file that cannot be e-mailed. */
  picture: { heightPx: 900, maxBytes: 3 * MB, perReport: 60 },
  /**
   * What the report tells the author of an item to check it with: first the
   * supplier's own guidance, by the name of the service, then extensions for
   * a browser, which test what is open on the author's own screen, however
   * slow it is. Each address was opened on December 29, 2026.
   */
  checking: {
    guides: {
      ArcGIS: [
        { text: "Esri: accessibility guidance and checklist for ArcGIS StoryMaps", url: "https://doc.esri.com/en/arcgis-storymaps/latest/learn/accessibility-guidance.html" },
        { text: "Esri: accessibility conformance reports, by product", url: "https://www.esri.com/en-us/legal/accessibility/conformance-reports" },
      ],
      Tableau: [
        { text: "Tableau: build dashboards for accessibility", url: "https://help.tableau.com/current/pro/desktop/en-us/accessibility_dashboards.htm" },
        { text: "Tableau: build data views for accessibility", url: "https://help.tableau.com/current/pro/desktop/en-us/accessibility_overview.htm" },
      ],
      "Power BI": [{ text: "Microsoft: design Power BI reports for accessibility", url: "https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-accessibility-creating-reports" }],
      YouTube: [{ text: "YouTube: add subtitles and captions", url: "https://support.google.com/youtube/answer/2734796" }],
      Vimeo: [{ text: "Vimeo: add captions or subtitles to a video", url: "https://help.vimeo.com/hc/en-us/articles/21956884955537" }],
      "Google Docs": [{ text: "Google: make a document, presentation, sheet or video more accessible", url: "https://support.google.com/docs/answer/6199477" }],
    } as Readonly<Record<string, readonly { text: string; url: string }[]>>,
    /** For the report's section on YouTube's automatic captions. Opened on December 29, 2026. */
    captions: {
      why: { text: "W3C: captions", url: "https://www.w3.org/WAI/media/av/captions/" },
      automatic: { text: "YouTube: use automatic captioning", url: "https://support.google.com/youtube/answer/6373554" },
      edit: { text: "YouTube: edit or remove captions", url: "https://support.google.com/youtube/answer/2734705" },
      description: { text: "W3C: description of visual information", url: "https://www.w3.org/WAI/media/av/description/" },
    },
    extensions: [
      { name: "Siteimprove Accessibility Checker", for: "Chrome, Edge and Firefox", url: "https://www.siteimprove.com/why-siteimprove/integrations/browser-extensions/" },
      { name: "WAVE", for: "Chrome, Edge and Firefox", url: "https://wave.webaim.org/extension/" },
      { name: "Accessibility Insights for Web", for: "Chrome and Edge", url: "https://accessibilityinsights.io/docs/web/overview/" },
    ],
  },
  /** The pause between two tests: these are other people's servers. */
  pauseMs: 10_000,
} as const;

/** The files a site's pages link to (design §17.2). Listed for each site, never in the score. */
export const files = {
  /** What counts as a file: the ending of its address, by kind. */
  endings: {
    pdf: ["pdf"],
    word: ["doc", "docx", "docm", "dot", "dotx"],
    excel: ["xls", "xlsx", "xlsm", "xlsb"],
    powerpoint: ["ppt", "pptx", "pptm", "pps", "ppsx"],
  },
  /** Files kept for one site, at most: a site can make up addresses without end. */
  perSite: 20_000,
  /** Links from pages to files, kept for one site at most: thousands of pages can each link to thousands. */
  linksPerSite: 250_000,
  /** Links of any kind read on one page, at most (page-agent.js). */
  linksPerPage: 5_000,
  /** The server a file is on is asked for its date and size this often; sooner when it gave no clear answer. */
  askAgainDays: 7,
  unclearAgainDays: 1,
  /** One file at a time, with this pause between two. */
  askEveryMs: 250,
  askTimeoutMs: 20_000,
  /** Files asked about before the worker looks up to see what else there is to do. */
  askAtOnce: 40,
  /** A server that gives an earlier date than this has no date for the file. */
  earliestYear: 1995,
} as const;

/** The public summary (`/summary`): how often it is made again, and what it says about files. */
export const publicSummary = {
  /** An open page asks this often, and an answer is worked out no more often than this. */
  everyMs: 5_000,
  /** A site is worked out again only after this many times as long as that took, unless its score has changed: a large one takes a second or more. */
  restTimes: 20,
  /** Files named on a site's card, and in its whole list at most. */
  filesOnCard: 8,
  filesMost: 5_000,
} as const;

/**
 * Grades for those files, from a File Accessibility Audit instance. Off until
 * `A11YBLICK_FILE_AUDIT_URL` is set. Never in the score.
 */
export const fileGrades = {
  firstAfterMs: 30_000,
  /** Between two files, with a token and without: the File Auditor allows 500 files an hour without one. */
  everyMs: 1_500,
  everyMsNoToken: 8_000,
  /** How often the Files screen reads itself again while grades, dates or a scan are under way. */
  screenEveryMs: 5_000,
  /** When no file is waiting. */
  idleMs: 60_000,
  /** One file may take this long: a large one is a few minutes' work. */
  timeoutMs: 240_000,
  /** The wait when it is busy and does not say for how long, when it does not answer, and at most. */
  busyMs: 60_000,
  awayMs: 600_000,
  longestWaitMs: 3_600_000,
  /** After this many waits in a row over one file, it is left until the next day and the others go on. */
  triesOfOne: 3,
  /** An address longer than this is not sent. */
  longestAddress: 2_000,
  /** The answer is under a kilobyte. */
  maxBytes: 64 * 1024,
  /** A file is graded again when it has changed, and this long before its report ends. */
  beforeReportEndsDays: 14,
  /** One whose server gives neither date nor size cannot be seen to change: again after this. */
  undatedAgainDays: 90,
  /** Any file is graded again after this at the latest, whatever end its report gives. */
  longestDays: 400,
  /** One that cannot be graded is asked about again after this; one that failed for the moment, sooner. */
  refusedAgainDays: 30,
  laterAgainDays: 1,
} as const;

/**
 * Every setting a person running an instance may put in `deploy/.env`, in
 * the order `deploy/.env.example` lists them. That file is written from this
 * list by `pnpm config:sync`; do not edit it by hand.
 *
 * To add a setting: add it here, pass it to the container that reads it in
 * `deploy/compose.base.yml`, read it in the code, and describe it in
 * `docs/install.md` section 8.
 */
export const settings: readonly Setting[] = [
  {
    name: "A11YBLICK_DOMAIN",
    example: instance.exampleDomain,
    about: ["The address people will use. Caddy needs it for its certificate; with", "either variant the one-time setup link is printed with it."],
  },
  { name: "A11YBLICK_EMAIL", example: "", about: ["Where Let's Encrypt sends expiry notices (Caddy only)."] },
  { name: "TZ", example: instance.timeZone, about: ['The instance\'s time zone: schedules ("Sunday at 2 a.m.") are in it.'] },
  {
    name: "WORKER_CONCURRENCY",
    example: "",
    about: [`Pages scanned at once. Empty: one per ${containers.worker.memoryPerPageGb} GB of the worker's memory.`],
  },
  {
    name: "WORKER_MEMORY",
    example: containers.worker.memory,
    about: [`Memory the worker may use. About ${containers.worker.memoryPerPageGb} GB per page scanned at once.`],
  },
  {
    name: "A11YBLICK_PORT",
    example: String(ports.web.host),
    about: ["The port the web app listens on, on 127.0.0.1 only. With Nginx, the same", "port goes in the site's proxy_pass line."],
  },
  {
    name: "EGRESS_ALLOW",
    example: "",
    about: ["Only for the demo profile (a sample site inside the stack): lets the", "worker reach it. Leave empty otherwise.", `  EGRESS_ALLOW=demo-site:${ports.demoSite.container}`],
  },
  {
    name: "A11YBLICK_RESEND_KEY",
    example: "",
    about: ["Optional. A Resend API key (resend.com): invitations, and alerts to the", "superadmins, are then emailed as well as shown, and each person hears of a sign-in to their account from a new network, or a change to its password or phone. Empty: no email is sent. Only the web container reads it."],
  },
  {
    name: "A11YBLICK_MAIL_FROM",
    example: "",
    about: ["The address email is sent from, on a domain verified with Resend.", "  A11YBLICK_MAIL_FROM=a11yblick <noreply@example.org>"],
  },
  {
    name: "A11YBLICK_HELP_NAME",
    example: "",
    about: ["Optional. The help desk where people ask for access and report questions,", "concerns and bugs. Every screen then names it, without its address, and no", "person's name or address is given as a contact, on a screen or in an email.", "  A11YBLICK_HELP_NAME=Example Service Desk"],
  },
  {
    name: "A11YBLICK_HELP_NOTE",
    example: "",
    about: ["Optional. The sentence after \"file a ticket with ...\", on screens, in CSV files and in the", `Word report. Used only with A11YBLICK_HELP_NAME. Empty: \"${notices.help}\"`, "  A11YBLICK_HELP_NOTE=Please do not telephone the web team."],
  },
  {
    name: "A11YBLICK_CSV_NOTE",
    example: "",
    about: ["Optional. The disclaimer at the top of every CSV file.", `Empty: \"${notices.csv}\"`],
  },
  {
    name: "A11YBLICK_VOICECAP_URL",
    example: "",
    about: ["Optional. The https address of a Voicecap site: what NVDA said on each page", "is then shown beside its results, with the date. It never changes a score."],
  },
  {
    name: "A11YBLICK_VOICECAP_TOKEN",
    example: "",
    about: ["Only if that site asks for one. Only the web container reads it."],
  },
  {
    name: "A11YBLICK_FILE_AUDIT_URL",
    example: "",
    about: ["Optional. The https address of a File Accessibility Audit site. It then grades", "the PDF, Word, Excel and PowerPoint files that pages link to. The grades are", "shown on each site's Files page and never change a score.", "  A11YBLICK_FILE_AUDIT_URL=https://files.example.org"],
  },
  {
    name: "A11YBLICK_FILE_AUDIT_TOKEN",
    example: "",
    about: ["Its API_PRIVILEGED_TOKEN, if you have it: faster, and for files at any public", "address. Only the web container reads it."],
  },
  {
    name: "A11YBLICK_OFFSITE_URL",
    example: "",
    about: ["Optional. The weekly copy of the backups in a second place: the address of", "a DigitalOcean Spaces bucket. `./deploy/offsite.sh <address>` fills in this", "and the next three. Only the web container is given them.", "  A11YBLICK_OFFSITE_URL=https://my-bucket.nyc3.digitaloceanspaces.com"],
  },
  { name: "A11YBLICK_OFFSITE_KEY", example: "", about: ["An access key for that bucket alone, with read, write and delete."] },
  { name: "A11YBLICK_OFFSITE_SECRET", example: "", about: ["Its secret."] },
  {
    name: "A11YBLICK_OFFSITE_ENCRYPTION",
    example: "",
    about: ["The key the copies are encrypted with, 64 characters. Keep it somewhere", "else as well: without it nobody can open them."],
  },
  {
    name: "A11YBLICK_COMPOSE",
    example: "",
    about: ["Which compose file ./rebuild.sh uses. Empty: docker-compose.nginx.yml when", "this server already runs Nginx, otherwise docker-compose.yml (Caddy)."],
  },
  {
    name: "A11YBLICK_KEEP_SCANS",
    example: String(retention.keepScans),
    about: ["Page-by-page detail is kept for this many of each site's most recent scans.", "Scores, the trend, issues and their history are kept for good."],
  },
  {
    name: "A11YBLICK_SCREENSHOTS",
    example: instance.screenshots ? "1" : "0",
    about: ["A picture of each scanned page, with the failing elements outlined; form", "fields, email addresses and phone numbers are blocked out before it is", "taken. 0 turns pictures off."],
  },
];

/**
 * Variables that are NOT for an instance's `deploy/.env`. Listed so that
 * every variable a11yblick reads is written down in one place.
 *
 *   Set by the images and compose files themselves:
 *     A11YBLICK_DB, A11YBLICK_ACCOUNTS_DB, A11YBLICK_BACKUPS   see `paths`
 *     A11YBLICK_APP_DIR      where the web app's workspace packages are
 *     A11YBLICK_TAG          image tag; rebuild.sh uses it to go back
 *     EGRESS_PROXY           the worker's way out: http://egress-proxy:<ports.egressProxy>
 *     NITRO_HOST, NITRO_PORT the web app's listener: 0.0.0.0:<ports.web.container>
 *     DEMO_PUBLIC_URL        the address the demo site writes in its own sitemap
 *
 *   For rebuild.sh, in the shell that runs it:
 *     A11YBLICK_LOG_DIR      where its logs go (default ~/a11yblick-logs)
 *
 *   For development and tests only. Never set these on a server:
 *     A11YBLICK_ALLOW_DIRECT=1      the worker may run without the egress proxy
 *     A11YBLICK_ALLOW_PRIVATE=1     the worker may scan private addresses (the demo site on localhost)
 *     A11YBLICK_ALLOW_NO_SANDBOX=1  the worker may start without proving Chromium's sandbox
 *     A11YBLICK_INSECURE_COOKIE=1   the session cookie without Secure, for plain-HTTP tests
 *     A11YBLICK_URL                 the full address for the setup link, when it is not https://<domain>
 *     A11YBLICK_DEV_EMAIL, A11YBLICK_DEV_PASSWORD   the account apps/web/dev/seed.ts makes
 *     A11YBLICK_DUMMY_MODULE        how the dummy module behaves in module tests
 *     DEMO_HOST, DEMO_PORT          where the demo site listens when run by hand
 *     DEMO_URL, DEMO_TIMEOUT_MS     for apps/worker/src/demo-check.ts
 *     EGRESS_PORT, EGRESS_PORTS     the proxy's own port and allowed ports, when run by hand
 *     EGRESS_TEST_LOG, SHOT_OUT     where two tests write what they saw
 */
export const otherVariables = "see the comment above" as const;

/**
 * Rebuilding a site on Netlify before it is scanned (design §17.3), for a
 * site whose settings hold a build hook.
 */
export const rebuild = {
  /** How often the project's status badge is read while a rebuild is under way, and how long one answer may take. */
  everyMs: 5_000,
  timeoutMs: 15_000,
  /** The badge must say the same this many times in a row after the build was seen running. */
  steadyReads: 3,
  /** A rebuild the app went down with, before Netlify had answered, waits again when no build is seen for this long. */
  unconfirmedMs: 60_000,
  /** How long somebody who asks waits to be told whether it has started; it goes on either way. */
  tellWithinMs: 3_000,
  /** Projects of waiting rebuilds whose status is read at the same time. */
  readsAtOnce: 10,
  /** How long the date Netlify gave for the live version is shown before it is asked for again. */
  publishedMs: 60_000,
  /** Rebuilds that run at once, over all sites. Others wait, and start by themselves. */
  atOnce: 2,
  /** Rebuilds one person may have waiting, over all sites. */
  waitingPerPerson: 10,
  /** A build may wait its turn on Netlify for this long, and may take this long in all. */
  startWithinMs: 900_000,
  longestMs: 3_600_000,
} as const;

/**
 * A site that stands behind one password, such as Netlify's (design §17.4):
 * the web app signs in, and the scanner is given the visitor's cookie.
 */
export const sitePassword = {
  /** A cookie is used for this long, then the web app signs in again. */
  renewMinutes: 30,
  /** How long the scanner waits for the web app, which may be starting. */
  waitMs: 180_000,
  /** How often each looks for the other's word. */
  lookMs: 1_000,
  /** One request to the site; how often a sign-in that got no clear answer is tried, and the time between two for one site. */
  timeoutMs: 15_000,
  tries: 3,
  againMs: 5_000,
  /** Cookies kept from one sign-in. */
  cookiesMost: 10,
} as const;

/**
 * What the scores are made of, compared with the ledger, and the ledger with
 * its checkpoints (design §9.1): once a day, in a process of its own.
 */
export const recordCheck = {
  everyHours: 24,
  /** Tried again after this when it could not be made. */
  retryMinutes: 60,
  firstAfterSeconds: 90,
  lookEverySeconds: 300,
  timeoutMinutes: 15,
} as const;

const config = { ports, egressAllowedPorts, egressConnections, containers, paths, instance, scoring, scoreColours, openScreen, scanning, crawl, accounts, retention, ci, modules, mail, voicecap, notices, files, elsewhere, publicSummary, recordCheck, fileGrades, rebuild, sitePassword, settings } as const;
export default config;
