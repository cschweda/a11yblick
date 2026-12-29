![a11yblick. Your site’s accessibility, at a glance. An accessibility scanner for websites. Scans a web page or a whole website against WCAG 2.1 A and AA. Free, open source, on your own server.](.github/assets/og-image.png)

# a11yblick

[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE) ![Status: version 1.0](https://img.shields.io/badge/status-version%201.0-green) ![Node 24](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white) ![Nuxt 4](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white) ![Audits: WCAG 2.1 AA](https://img.shields.io/badge/audits-WCAG%202.1%20AA-blue)

**a11yblick is an accessibility scanner for websites.** It scans a single web page or crawls a whole website, tests every page against WCAG 2.1 A and AA with two outside engines, Siteimprove’s Alfa and Deque’s axe-core, and reports one score, with every problem it found and how to fix it. It also lists the PDF, Word, Excel and PowerPoint files those pages link to, with the page each is on, and can have each one graded.

**Every score is checked again by a third engine.** [IBM’s accessibility checker](https://www.ibm.com/able/toolkit/tools/) tests each page after the other two. It never makes a test pass or fail. What only it reports holds a page below 100 until a person settles it. How often it agrees, and where it does not, is shown beside the score, and what only it reports goes to a person. IBM also gives it away as a browser extension, so anyone can run it on the same page.

**It finds the documents on a site, and grades them.** A content system's media library also holds old files and copies that no page uses. a11yblick lists the files that visitors can reach: those its pages visibly link to, each with its page, its size and the date its server gives. Connected to a [File Accessibility Audit](https://audit.icjia.app/) site, which is free and open source too, it shows a grade from A to F for each file, worst first, and a click on the grade opens the full report on that file. Files are never in the website's score.

**No AI is used to test pages or decide results.** Every check is a fixed, published rule: deterministic, rule-based testing by two open-source engines. The program that reads text in images compares letter shapes and has no neural network. No page, finding or address is sent to an AI service or used to train one. Findings are kept in your instance's own private database, behind a sign-in.

**Everything you expect from a commercial accessibility monitor — free, open source, on your own server.**

**Project site:** https://a11yblick.com · **Source:** https://github.com/cschweda/a11yblick

a11yblick crawls your websites on a schedule, checks every page with open-source rule engines ([Alfa](https://github.com/Siteimprove/alfa) and [axe-core](https://github.com/dequelabs/axe-core)), and reports **one score: the automated WCAG 2.1 A/AA score** — the standard required by [ADA Title II](https://www.ada.gov/resources/2024-03-08-web-rule/) and [Illinois IITAA 2.1](https://doit.illinois.gov/initiatives/accessibility.html). It groups repeated defects into single fixes, tells you whether each is a **content fix** (for editors) or a **code fix** (for developers), and tracks what's new and what's fixed.

- **Free.** No license fees, subscriptions, or per-page pricing.
- **Open source.** MIT licensed.
- **Self-hosted.** Run your own private instance with Docker Compose; your data stays on your server.
- **Private by default.** Every instance requires login. No public sign-up.
- **Honest.** One score, a published formula, no 100 while anything is left to do, and accuracy tested against the W3C's own ACT test cases.

> **Status: version 1.0, released December 21, 2026.** Everything planned for v1 is built and passes its tests and accuracy gates, and a first instance has been monitoring real sites on a real server since December 2026. It was released on the maintainer's decision, after that use, and not because the four tests first set for it were met: it has not yet run unattended for two weeks (the test first asked for four), its findings have not yet been checked against pages judged by a person, and nobody but the maintainer has installed it. It is maintained by one person. Releases are in the [changelog](CHANGELOG.md). The plan is in [docs/design.md](docs/design.md); what has and has not been checked, phase by phase, is in its section 16.

---

## What it looks like

The app in its default dark mode, with the demonstration site that ships with it, scanned under three invented names. No screen here shows a real site.

| | |
|---|---|
| ![A site's overview: a score of 78.6 set large in amber with the key to the colours, a note that every one of the 14 pages was read, the checks behind the figure, each engine's own figure, and beside it what waits for review](.github/assets/screens/overview.png) | ![Issues grouped under the WCAG success criterion they fail: each with the address of the page it is on, its pages, elements, which engine found it, and a Scan again button](.github/assets/screens/issues.png) |
| **A site's overview.** One number, set large, and the checks it is made of. Last scan, next scan, and **Scan now** so nobody waits for the schedule. | **Issues**, grouped under the success criterion they fail, each with the exact page it is on and a **Scan again** button for when it has been fixed. Every row opens; the full report downloads as CSV. |
| ![One issue: what is wrong, how to fix it, a button to scan its pages again, the addresses of the pages it is on, the WCAG 2.1 success criterion it breaks linked to the W3C, and the rule of each engine that reported it](.github/assets/screens/issue.png) | ![One page's report: how many success criteria failed, in red, and passed, in green, a bar showing the share, and the notice that a person must still review the page](.github/assets/screens/page.png) |
| **One issue.** What is wrong, how to fix it, the pages it is on, **Scan its pages again**, the WCAG 2.1 rule it breaks (linked to the W3C), and what each engine says, with each engine's own rule. | **One page.** Every element behind every open issue, and both engines' results side by side. |
| ![Every WCAG 2.1 A and AA success criterion, grouped by principle, and how the site stands on each, with the count in each state above](.github/assets/screens/criteria.png) | ![Each engine's own results: Alfa alone and axe-core alone, check by check, beside what the score counts](.github/assets/screens/engines.png) |
| **Success criteria.** Failing, passing, needs review, or not testable by a machine. | **Each engine's own results.** What Alfa and axe-core each reported alone, check by check, beside what the score counts and why they differ. |
| ![A site's record: the combined score with its checks, and each engine's own figure with its checks, each given as passed over settled](.github/assets/screens/record.png) | ![The audit report: a top sheet with the site, the standard, the scan, the engines and the score, made to print and sign](.github/assets/screens/report.png) |
| **The record**, for auditors, counsel and managers. The score and each engine's own figure, each as passed checks over checks settled, so nobody mistakes the score for an average. | **The audit report.** A top sheet to sign, then every test, every page and every figure. Made to print, staple and hand over. |
| ![All sites, each in its own panel with a picture of its home page, its score in green, amber or red, its trend, the pages with failures, the checks waiting for a person and the pages in the score](.github/assets/screens/sites.png) | ![The status page: all systems operational, each part with its state, the nightly backup and the disk included, and the scans running now](.github/assets/screens/status.png) |
| **Sites.** Every site you monitor, on one screen. | **Status.** Operational, degraded or outage, for the web app, the database and the scanner, with the scans behind each figure. A dot in the top bar shows it on every screen. |
| ![Admin, People: accounts with their roles, and the form that invites someone by email](.github/assets/screens/people.png) | ![The Security page: each red team and blue team audit with its findings and what was done](.github/assets/screens/security.png) |
| **People.** Four roles: Superadmin, Admin, Editor, and Auditor (reads every site and its reports, changes and starts nothing). No public sign-up; people are invited, by email where the instance has it set up. | **Security.** Every red team and blue team audit, each finding and its fix, with the file it was in. |
| ![The "Can I trust this?" page: counts read from the running instance](.github/assets/screens/trust.png) | ![The public summary: each chosen site's score, its change over time, pages tested and when, open without signing in when an admin turns it on](.github/assets/screens/summary.png) |
| **Can I trust this?** Live counts from the instance, the two engines explained, and what the test suite measured. | **The public summary** (off until an admin turns it on). Scores, how each is made and their change over time, for people without an account. No finding, page address or issue count is on it. |
| ![Manual approvals: one row for each decision of a person, with what was approved, the reason, who decided, when, and what it covers](.github/assets/screens/approvals.png) | ![The sign-in page: a box that names Alfa, axe-core and IBM's checker, the fields to sign in, and where to file a ticket](.github/assets/screens/login.png) |
| **Manual approvals.** What a person approved, who, when and why, for an auditor or a lawyer to read. | **Signing in.** A password, and a code from an authenticator app: required of superadmins and admins, and open to everyone. |
| ![The Files page of a site: how many PDF, Word, Excel and PowerPoint files its pages link to, how many have each grade from A to F, and a list with the grade, the date, the size and the page of each file](.github/assets/screens/files.png) | ![Needs review: the questions that the engines leave open, each to be judged by a person](.github/assets/screens/review.png) |
| **Files.** The documents the pages link to, each with its grade, its date and the page it is on. A click on a grade opens the full report on that file. Not in the website's score. | **Needs review.** What no engine can decide goes to a person, whose name, date and verdict are kept. Until then it counts as not yet passed. |
| ![The landing site at a11yblick.com](.github/assets/screens/landing.png) | ![The sample reports on a11yblick.com, with a guided tour](.github/assets/screens/samples.png) |
| **[a11yblick.com](https://a11yblick.com)**, the public site (`apps/site`, on Netlify). | **[Sample reports](https://a11yblick.com/samples/)** from a real scan of an invented site, with a guided tour. Every row opens. |

---

## What v1 does

- **Monitors many sites** from their sitemaps, with link-following fallback, scope rules, and page caps — from 10-page sites to 2,000+. An address with and without its last slash is one page.
- **A site inside another site's folder is its own site**: `https://www.example.gov/parks/` gets its own pages, score and history, and can be left out of the larger site's. A page left out of a site's scope leaves its score at the next scan, and is never called fixed.
- **Full and incremental scans**: weekly full scans, nightly checks of new and changed pages, rescans of specific URLs, and instant single-page spot checks.
- **Check one page**: any public web address, scored at once with every finding, without adding a site.
- **Every file the pages link to**: PDF, Word, Excel and PowerPoint, with the pages each is on, its size and the date its server gives. Only visible links count, a link under a tab or in a menu included: take a link off a page, and the next scan of that page takes the file off the list, whatever stays on the server. Search it, filter it, download it as CSV. Links to files that are gone are pointed out.
- **A grade for each file** (optional): a File Accessibility Audit site named in the settings grades each file from A to F, and again when the file changes. The grade opens the full report: what is wrong in that file, and how to fix it. The list updates itself while grades come in. The number of files stands beside the score, and no file or grade is ever in it. The public summary names each site’s files, with links and without grades; a setting of each site, for an intranet for example, leaves only their number there.
- **Live scan status**: progress, pages per hour, estimated finish, and a queue that is kept in the database. At most two scans run at once, and at most two rebuilds; any others wait their turn, survive a restart, and end only by starting or by being cancelled. A site that is slow on purpose, or that brings the scanner down, cannot hold up the others for good: its scan is paused, ended, or gives way. A rescan of a few pages goes ahead of longer scans that wait.
- **One honest score**, pooled across pages by WCAG success criterion, with a published formula: the checks passed, as a share of those passed, failed and waiting for a person. Shown with how many pages it covers, what automation can't test, and any items a reviewer removed as false positives.
- **100 means finished.** A page or a site shows 100 only when no test failed, every page was read, and nothing about WCAG 2.1 A or AA is waiting for a person, the third engine's reports included. A check that waits for a person counts as not yet passed, so the score shows how much is left and rises as questions are settled. It is never reported as a failure. A page not read, or one that opened with a box in front that kept the rest from being fully tested, holds the score at 99.9 at most. The reason stands beside the score.
- **Never a false "fixed."** An issue is fixed only when its pages were successfully rescanned and it's gone. If a11yblick's own tests changed in between, or a box in front of the page covered or uncovered it, that may be the reason, so it is called "no longer reported", not fixed. Pages that time out, are blocked by a firewall, or weren't scanned prove nothing — and firewall challenge pages are never scored.
- **Pages that open with a welcome box**: while such a box is open the rest of the page is switched off and cannot be fully tested. a11yblick says so beside the score, and a site's settings can name the button to press first, so that the page itself is tested ([design §5.15](docs/design.md)).
- **Success-criterion view** of every WCAG 2.1 A/AA criterion: failing, passing, needs review, not applicable, or not testable automatically.
- **Two engines, one answer**: every page is checked by both Alfa (Siteimprove's open-source engine) and axe-core (the industry standard). Their findings are reconciled into one score; every issue shows which engine found it and each engine's rule ID, and engine rules that fail the W3C's own test cases are trusted less.
- **A third engine that checks the other two**: IBM's Equal Access Checker (Apache 2.0) tests every page after the other two. It cannot make a check pass or fail. Its own figure and how often it agrees stand beside the score, and what only it reports goes to Needs review ([design §5.14](docs/design.md)).
- **One check of its own, which can only lower a score**: an image whose description is just its file name ("Mock Trial Flyer.jpg") passes both engines, because it has a description. The W3C lists it as a failure of 1.1.1 ([F30](https://www.w3.org/WAI/WCAG21/Techniques/failures/F30)), so a11yblick fails it, and credits neither engine.
- **Images full of text, pointed out but never scored**: a flyer posted as a picture, whose details are not on the page. The words are read on your server only to compare them with the page, then thrown away. The signed-in screens count the pages, list them, and give a CSV to send to the people who can edit them.
- **What a screen reader said, beside the results** (optional): given the address of a Voicecap site, each page shows the day NVDA read it, its first lines and a link to the rest. Always dated, and never in the score.
- **Third-party content, named as such**: what fails only inside a map, a chart or a video embedded from another address is counted and listed apart from what the site can fix, in a color of its own, on each site and for all sites together, with a CSV and a Word report to e-mail to whoever made it.
- **Reflow at 320 pixels**: what is wider than a small phone, or than the window at 400% zoom, is shown to a person with a picture of it (WCAG 1.4.10).
- **Template-level fixes**: one layout defect is one issue across all its pages, ranked by how much fixing it would actually raise the score.
- **Content or code**: every issue labeled for the people who can fix it.
- **History**: new, fixed, regressed, and "appeared after an engine update."
- **CSV downloads** of issues, occurrences, pages, and success criteria, filtered however you're viewing them — readable by people and by AI coding assistants.
- **Honest about what was not read.** A site whose pages were not all read shows a score marked **Provisional**, with the count of pages it does not cover and the reason each was not read; it is never passed off as the site's score. An interrupted scan picks up where it stopped.
- **Scan now.** Every site shows its last scan and its next one, and a button to scan at once, so a fix can be checked the same day.
- **Scan again, beside every finding.** Each issue, and each page, has a button that reads just those pages again. What is fixed is marked fixed, the score moves with it, up or down, and the scan and its score are kept in the site's history and ledger. Several asked for together run as one scan.
- **Says exactly where.** Every issue is listed with the address of the pages it is on, each a link to that page's findings.
- **Pages that cannot be read can be set aside** by an admin, with a reason: they leave the page count and the score stops being provisional on their account, and they are put back when fixed. A page that has a result can never be set aside.
- **Everything opens.** Every figure and every table row leads to what it counts: the checks, the pages, the elements, the scan, the rule.
- **Each engine's figure beside the score**, never in its place and never averaged, with every check on which the two differ and why.
- **Needs review is about WCAG 2.1 A and AA.** What the engines leave open, and a failure reported only by a rule not trusted to decide alone, waits for a person, each element once however many pages it is on. AAA, WCAG 2.2 and best practices are recorded, and shown nowhere unless a site's settings ask for them. A verdict is recorded with a name, a date and a time. It never makes a check fail. Until every question about a check is judged a pass, that check counts as not yet passed, and not as failed.
- **Contrast measured.** Where an engine cannot decide a contrast result, the colors are measured on the rendered page and shown to the reviewer as evidence. Those that measured well enough on a plain background can be passed in one step, with a written reason where an engine called them a failure; one that measures worse in a later scan is open again.
- **Keyboard focus, seen.** Where no engine can say whether focus shows, the reviewer gets the element's picture without focus and with it.
- **A check on pull requests**: a GitHub Action compares a change's preview with the live site and reports only the failures that are new. It can be set to block them ([docs/ci.md](docs/ci.md)).
- **A record for auditors**: a per-site record, a print-and-sign audit report, and an admin screen that answers an auditor's questions from the database.
- **A tamper-evident scan ledger**: every page result is appended to a hash-chained ledger, kept for seven years by default.
- **Four roles** (Superadmin, Admin, Editor, Auditor), invitations by email, and an audit log of who did what. The access of editors and auditors ends by itself, after 30 days unless a superadmin chooses 3 to 365 days or no end. One table shows who has access and for how long, with a button to revoke it.
- **Two-step sign-in**, required of superadmins and admins unless a superadmin decides otherwise, for everyone or for nobody; anyone else can turn it on. After the password, a 6-digit code from a free authenticator app such as Google Authenticator. No text message and no outside service. A forgotten password is changed with a link that a superadmin makes; it works once, for a day.
- **A help desk in place of a person** (optional): every screen names it for access, questions, concerns and bugs, and nobody's name or address is shown as a contact.
- **Manual approvals**: every question a person judged a pass and every failure marked a false positive, with who, when and why. Images the scanner could not read are shown side by side, to pass together or fail one by one.
- **A status page** and a status dot on every screen: operational, degraded or outage.
- **A public summary**, off by default: the chosen sites' scores, how each is made (Alfa alone, axe-core alone, combined) and their history, and nothing else.
- **Content on other services**: story maps, dashboards, videos and forms that a site links to or shows are tested at their own address and listed apart, in purple, with a report for their author. They are never in the score.
- **Score verification**: a page that reports attempts to show that the scores are wrong. Real pages are broken on purpose and scanned, other checkers are run on pages that score 100, and what was missed is listed with the rest. Once a day every stored result is compared with the log its scan wrote.
- **A Proof page**: pages broken on purpose beside their repaired twins, what each engine made of them, and real pages that a superadmin picks one by one, each with its figures and a picture of the page as it was scanned. Form contents, email addresses and phone numbers are covered in the picture, and nothing is outlined on it.
- **One card for each site**, with the site's name in a bar across the top, so that on a page about several sites it is plain which figures belong to which.
- **Swiss-inspired interface**, dark mode by default with a light mode toggle, fully keyboard accessible.

### A note on scores

Automated testing finds a portion of accessibility barriers, not all of them. A score of 100 means that every page was read, none was left partly untested behind an open box, no automated test failed, and no question the tests reported is unresolved; until then the most a site can show is 99.9. Review by a person, including with a screen reader such as NVDA or JAWS, is still necessary at any score. It does not mean a site conforms to WCAG, and a11yblick never claims it does.

## After v1

In rough order: AI-ready fix packs for developers and task lists for content editors · scanning pages behind a login · a one-command installer · page groups · a Best practices module · a public single-page checker on a11yblick.com · keyboard, reflow, and text-spacing checks · Documents, Links, SEO, Readability, and Spelling modules.

**Modules are never scored.** They report findings and counts under "Other checks (not scored)." There is no blended "overall" index.

## Accuracy you can check

- **W3C ACT test cases**: the engines are tested against the ACT Rules Community's published test cases — answers this project didn't write.
- **Recorded real pages** with human-verified verdicts, replayed offline so results are reproducible.
- **Trap pages** with done-right twins for a11yblick's own logic.
- A **golden score ledger**: any change to any score needs a written reason.

See [design §15](docs/design.md#15-accuracy-program).

## Install

```bash
git clone https://github.com/cschweda/a11yblick.git
cd a11yblick
cp deploy/.env.example deploy/.env      # your domain, email and time zone
./rebuild.sh                            # builds on the server and starts everything
```

The web container prints a one-time setup link in its log; open it to create the first admin. Servers that already run Nginx (a Laravel Forge server, for one) use the included Nginx variant. `./rebuild.sh` is also the update: it backs up first and goes back by itself if the new version does not start.

| | |
|---|---|
| [docs/install.md](docs/install.md) | Install, firewall, first sign-in, settings |
| [docs/operations.md](docs/operations.md) | Updates, backups, restore, sites behind a firewall, the weekly sentinel |
| [docs/runbook.md](docs/runbook.md) | What each alert and symptom means, and what to do |
| [docs/if-the-maintainer-is-unavailable.md](docs/if-the-maintainer-is-unavailable.md) | One page for whoever is covering |
| [docs/guide-for-editors.md](docs/guide-for-editors.md) | For the people fixing pages |

Every port, path, limit and default is set in one documented file, [`a11yblick.config.ts`](a11yblick.config.ts); an instance's own settings go in `deploy/.env`.

Everything else runs inside the containers: `docker compose exec web a11yblick status | backup | restore | doctor | admin create`.

A one-command installer (`npx create-a11yblick`) comes after v1.

### Server size

| Tier | DigitalOcean droplet | Pages scanned at once | Good for |
|---|---|---|---|
| Minimum | 2 GB / 1 vCPU / 50 GB (+2 GB swap) | 1 | Trying it out; small sites |
| **Recommended** | **4 GB / 2 vCPU / 80 GB** | 2–3 | Up to ~10 sites, one or two around 2,000 pages |
| Large | 8 GB / 4 vCPU / 160 GB | 4–6 | Many sites, several large |
| Heavy | 16 GB / 8 vCPU, dedicated CPU | 8–10 | Agency-wide fleets |

Estimates, until an instance has been measured on real sites.

## Stack

Nuxt 4 + Nuxt UI · Node.js 24 · TypeScript · pnpm · SQLite · Playwright + Chromium · Docker Compose + Caddy · Archivo typeface

## How v1 was built

| Phase | Deliverable |
|---|---|
| 0 | Engine spike: reconcile Alfa and axe-core on recorded real pages and W3C ACT test cases |
| 1 | Data model, issue lifecycle, single-site scans, accuracy gates in CI |
| 2 | Worker, crawler, queue, incremental scans, network safety, Docker Compose |
| 3 | Web app: login, dashboards, review, CSV exports |
| 4 | History, backups, operations docs, **v1.0** |

All five phases are built, a first instance is running, and version 1.0 was released on December 21, 2026.

Three tests were first set for v1: ICJIA's sites monitored for four straight weeks without intervention, results trusted over the commercial tool's on the comparison pages, and a second person installing it from the docs alone. None had been met when 1.0 was released; the maintainer released it after using it on several sites. They stay as open checks, and design section 16 says what has and has not been checked.

## Security audits

a11yblick is audited by a red team (attack it) and a blue team (fix what was found) each week in which its code has changed; `pnpm audits:due` says whether one is owed. Every audit is listed here, newest first, with each finding and what was done about it. From the sixth on, each also carries an assessment of the whole app for managers and auditors: what is strong, what a careful reader asks, and what is safe today but worth looking into. The same record is on the Security page of a running instance and at [a11yblick.com/security](https://a11yblick.com/security/). To report a problem, see [SECURITY.md](SECURITY.md).

<!-- audits:start (written by pnpm audits:sync from security/audits.json; do not edit by hand) -->

<details open>
<summary><strong>December 28, 2026: Twelfth red team and blue team audit</strong> (0 critical, 2 high, 7 medium, 12 low, 4 informational; 0 open)</summary>

**Summary of this audit.** 25 findings: 19 fixed, 4 mitigated (02, 19, 21, 22), 2 accepted (12, 25), 0 still open.

**What was found** Two faults were serious, and both were older than the queue under test. A website built for the purpose could bring the scanner down as often as it started, and two slow ones could occupy it for weeks. Neither exposed any data or changed a score; they would have stopped the work, and nobody would have been told. The limit on rebuilds, a few hours old, could be passed when Netlify answered badly. The one on scans held, unless someone with access to the server started a second scanner.

**What was fixed** Each scan now has to earn its place: it is ended when it keeps bringing the scanner down, paused when page after page never finishes, and gives way after twelve hours when others wait. The lock for a single scanner can no longer be sidestepped in the ways that were tried. A rebuild keeps its place until its fate is known. Asking is limited to sixty times a minute and ten waiting requests for each person.

**What was accepted, reduced or left open** Nothing found here is open. Four points are reduced: a slow website can hold a place for up to twelve hours, a page in progress is finished after a cancel, a check of a hostile page takes two minutes, and a huge sitemap still causes short pauses. Two are accepted: a build that never ends gives way after an hour, and an admin may rebuild one site many times in a row. Builds that others start at Netlify are outside the app’s reach.

**How the app was protected on that date** The faults of this day could stop the app but not open it. None of the attacks on the buttons gave anyone a right they did not have, and the address that starts a build was not found in any screen, answer or log that was searched. What waits is kept in the database, so forced stops by the dozen lost no scan. The weak side was endurance: the scanner trusted websites to come to an end. It no longer does. The app still runs on one small server, and whoever controls that server controls the app.

**What could honestly be recorded about the websites on that date** These findings concern whether scans run, not what they report. The scoring formula is unchanged. The live history showed at most two scans at once up to this day. For any monitored website, the date of its last completed scan can be recorded, and a scan that was paused, ended or cancelled does not change its score. From 1.0.72 on, a sitemap longer than its standard allows is named as not fully read, and such a site cannot show 100.

**What the project considers unusual** The state before the change was measured and is reported as a finding, although no attacker was needed to see it. When the attack programs were run again, the new limit on asking was switched off, so that it could not hide whether the faults behind it were gone.

*Written on December 28, 2026. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick exists to examine public websites against WCAG 2.1 Levels A and AA regularly and without being reminded, and to keep the evidence. Its value to a manager or an auditor rests on that regularity: a score is worth little if the scan behind it did not run and nobody noticed. This audit asked whether the machine that does the work can be stopped, overloaded or occupied, by a person at a button or by a website under test.

- **Every request is kept until it is answered.** A scan that waits is a record in the database. It leaves the queue by becoming a scan or by being cancelled, which is logged, or with its website when that is deleted. ([`packages/db/src/queue.ts`](packages/db/src/queue.ts))
- **Regular scans cannot be crowded out.** A scheduled scan is never refused, however many requests people have waiting, and whoever has waited six hours goes first. ([`packages/db/src/queue.ts`](packages/db/src/queue.ts), [`a11yblick.config.ts`](a11yblick.config.ts))
- **It says when it is waiting, and for what.** The overview of each site shows what runs and how much waits, and explains a full queue before a button is pressed. ([`apps/web/app/components/QueueNote.vue`](apps/web/app/components/QueueNote.vue))
- **Unfinished work does not count.** A scan changes a score only when it is completed. One that was paused, cancelled or ended early leaves the score as it was. ([`packages/db/src/store.ts`](packages/db/src/store.ts))
- **Correct, rebuild, check.** Where a website is built at Netlify, an admin can have it rebuilt and scanned with one button, so that a correction is tested and not the old page. ([`apps/web/server/utils/rebuild.ts`](apps/web/server/utils/rebuild.ts))
- **Trouble is reported, not hidden.** A scan that fails, stalls or is paused raises an alert, and a page that could not be read is listed with its reason. ([`apps/web/server/utils/alert-mail.ts`](apps/web/server/utils/alert-mail.ts), [`apps/worker/src/run-scan.ts`](apps/worker/src/run-scan.ts))

What a score does not show. That scans run reliably says nothing about how much they can detect. Automated tests cover a part of WCAG 2.1, and whether a person with a disability can use a website has to be judged by people.

**What this audit found**

No critical findings; two high, seven medium, twelve low and four informational. Nineteen are fixed, four are mitigated and two are accepted. None is open. With one scanner at work, no attack made a third scan run beside two, and no waiting request for a scan was lost. The one high finding that is mitigated and not fixed: a website that is slow on purpose can still hold one place for up to twelve hours. Not covered: the containers and their memory limits, the proxy, a full disk, and the real Netlify.

**Overall security assessment, for managers and auditors**

This audit looked at endurance and not at secrecy, and found the app less mature there. Its accounts and data had been attacked in eleven earlier rounds; that a website under test might wear the scanner down on purpose had been tried only page by page. Two serious gaps came to light, and neither remains as it was: one is closed, the other cut from weeks to hours. The queue itself, though new, did well. For the websites monitored today, which are the organization’s own and not hostile, the practical risk was small, and no sign was found that it had ever happened. With these corrections, a scan that does not end is dealt with by the app itself, and someone is told when it fails or is paused.

*What is especially strong or unusual*

- **A limit that is part of the act.** Counting, choosing and starting are one step in the database. Two requests at the same instant cannot both take the last place. ([`packages/db/src/queue.ts`](packages/db/src/queue.ts), [`packages/db/src/rebuilds.ts`](packages/db/src/rebuilds.ts))
- **The limit has one source.** The number stands in one file. No request, option or setting of the server raises it. ([`a11yblick.config.ts`](a11yblick.config.ts))
- **A crash leaves nothing to clear up.** The operating system releases the scanner’s lock when it ends, and the next one takes up where it stopped. ([`packages/db/src/worker-place.ts`](packages/db/src/worker-place.ts))
- **Blame is found by the app itself.** After two crashes in a row, the scans in question go on one at a time, so that a single bad website does not take the others with it. ([`apps/worker/src/worker.ts`](apps/worker/src/worker.ts))
- **Asking for a build reveals nothing.** The secret address that starts a build stays in the web app’s own database, which the scanner cannot open. ([`packages/db/src/rebuilds.ts`](packages/db/src/rebuilds.ts), [`deploy/compose.base.yml`](deploy/compose.base.yml))
- **The attacks are kept as tests.** The queue, the lock, the crash loop and the scan without end each have automatic tests that run on every change. ([`packages/db/test/queue.test.ts`](packages/db/test/queue.test.ts), [`apps/worker/test/worker.test.ts`](apps/worker/test/worker.test.ts))

*Questions a careful reader asks*

- **Can anyone make a third scan or rebuild run?** In the app, no way was found after the corrections. Someone who controls the server itself could change the program. At Netlify, others can start builds too, and a build that never ends stops being counted after an hour.
- **Can a waiting scan disappear?** Not by a crash, a restart or an update. It can be cancelled, by an admin or by the person who alone asked for it, and that is written to the audit log with a name.
- **Did either serious fault affect a monitored website?** No sign of it was found. The live record was read, without changing it: of 146 scans all were completed, none had brought the scanner down, and one page in all had run out of time.
- **What happens when many people press the button at once?** Two scans run and the others wait. Each person may have ten waiting, and a second request for the same scan joins the first.
- **How independent is this audit?** It was made inside the project, by AI agents under its maintainer. They were told to break the app and had not written it, but that does not replace a test by an outside firm.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **The real container** | The attacks ran on a developer’s computer, without the containers and their memory limits. | Repeat the sitemap attack and the forced stops on a complete copy of the server. |
| **Twelve hours is generous** | A slow website can hold one of two places for that long. | Shorten the time when full scans of the largest website have become quicker. They take about eight hours. |
| **A full disk** | What the queue does when the disk is full was not tried. The status page warns before that. | Fill a copy’s disk during a scan and see that nothing is lost. |
| **Netlify’s status picture** | The app learns from it whether a build has ended. It does not say which build it means. | Consider an access token of narrow scope, if Netlify offers one. |
| **The knowledge of one person** | A single maintainer runs the server and decides about each release. | Have a colleague carry out the runbook’s steps for a stuck queue once. |

- **Audited:** commit `c790dd7`; fixes in `1473e7e`, committed December 28, 2026 at 23:01 UTC
- **Scope:** The buttons that start scans and rebuilds, the queue behind them and the scanner itself. The questions: can the server be overloaded, can a third scan or rebuild be made to run beside two, can one be kept going without end, and can a request that waits be lost or got round? The limit of two at once was built just before this audit, for 1.0.72, and what came before it was measured first.
- **Method:** Red team: two AI agents, neither of which had written the code, worked separately, one on the buttons and rebuilds, one on the queue and the scanner. They attacked local copies with invented websites and people, and a stand-in took the place of Netlify; nothing was sent to a running instance or to Netlify. They pressed buttons by the ten thousand, stopped programs at random moments, ran two servers and two scanners at once, and built websites meant to trap a scanner. Blue team: the faults were corrected, with new tests, and most of the attack programs were run again on the corrected code. An automated review of the corrections found six gaps in them, which were closed as well. The live database was read to see whether a monitored website had been affected.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | High | **A small sitemap could bring the scanner down for ever.** A website can list its pages in sitemap files. A hostile site whose packed files hold millions of entries used up the scanner’s memory. The scanner started again, took up the same scan and went down again: five times in a minute in the test, with no end in sight and no alert, while the scan of another site got no further. | At most 50,000 entries of one file are read, the limit of the sitemap standard, and no more files are noted than can be read. A scan that brings the scanner down goes on alone after the second time and is ended after the fifth in a row or the twentieth in all, with an alert. Another site’s scan that was at work at the same time is told apart and goes on. In the repeated attack the scanner did not go down, and both sites were scanned within a minute. | Fixed |
| 02 | High | **Two sites slow on purpose could hold both places for weeks.** A page that never finishes is given up after five minutes, but a scan had no limit of its own. Two sites with 5,000 such pages each would have kept every other site waiting for 17 days or more, by calculation, and nobody would have been told. | After ten such pages in a row the scan is paused, with an alert. A scan that has been at work for twelve hours while others wait gives its place up and goes on after them. A site that is slow in another way can still hold a place for those twelve hours; an admin can cancel its scan at any time. | Mitigated |
| 03 | Medium | **More ran at once than was intended.** Measured on version 1.0.71 before the attack: four scans at once on a server set for two pages at a time, and eight on one set for six. Rebuilds had no common limit: twelve asked for were started together. | Two scans and two rebuilds at once, over all sites. Each limit is checked in the same step that starts one, and the others wait in the database. | Fixed |
| 04 | Medium | **A third rebuild could start when Netlify answered badly.** If Netlify started a build but answered with an error, or not at all, the app took it as not started and gave its place to the next. Eight ran at once in the test, and the screen said that the website remained as it was. | Only a clear refusal counts as one. After any other answer the rebuild keeps its place until Netlify’s status shows what became of it. | Fixed |
| 05 | Medium | **A waiting rebuild could be ended by one unreadable answer.** When Netlify’s status could not be read, a rebuild that had not begun was marked as failed instead of waiting on. | It waits until the status can be read. In the repeated attack it was still waiting after ninety minutes. | Fixed |
| 06 | Medium | **A slow Netlify slowed the app, and one person could send it thousands of questions.** With Netlify answering slowly, a press of the button took up to 42 seconds. One admin’s repeated requests caused 60,819 requests to the stand-in for Netlify within ten seconds. | The waiting line is worked through once at a time and is shared by everyone who asks, and each person may ask sixty times a minute. The same press took four seconds. | Fixed |
| 07 | Medium | **Three scans left by a crash could block one another.** If more than two scans were under way when the scanner stopped, which an older version allowed and a backup of it can bring back, two could wait for a page of the third while the third waited for a place. Nothing moved, and no alert was raised. | When the scanner starts, every page in progress is given back and every scan waits for a place. A cancelled scan that no scanner holds ends without one. | Fixed |
| 08 | Medium | **The lock that allows only one scanner could be got round.** By someone with access to the server’s data folder: by deleting the lock file, by opening the database through a link, or with a lock file that can only be read. Two scanners then worked side by side, with four scans between them. | The lock follows the database’s real path, a file that cannot be locked is refused, and a scanner whose lock is taken away ends before the next one begins. In the test it ended three seconds before. | Fixed |
| 09 | Medium | **A backup could be restored under a scanner that was still alive.** The command looked only at when the scanner had last reported. One that had been silent for a minute went on writing into the file that had been put aside. | The command needs the scanner’s lock and refuses while any scanner holds it. | Fixed |
| 10 | Low | **A crash at the wrong moment lost a rebuild.** If the app was stopped between giving a rebuild its place and asking Netlify, the rebuild was lost and the place stayed taken for 15 minutes. | A rebuild that was never confirmed waits again. After repeated forced stops none was lost and none was built twice. | Fixed |
| 11 | Low | **Deleting a website freed the place of its rebuild.** A superadmin who deleted a site while it was being built made room for another, although the build went on at Netlify. | The place stays taken until that build ends. | Fixed |
| 12 | Low | **A build that never ends gives its place up after an hour.** Builds that never report an end are followed for an hour. Then the next may start, so that more than two can be running at Netlify. | Left so on purpose: two builds that hang would otherwise stop everyone’s. Builds run on Netlify’s servers and put no load on this one, and no more than two are followed at a time. | Accepted |
| 13 | Low | **A clock set back could block both places for rebuilds.** A start time that lay in the future was never seen as over. | Such a time is recognized and put right. | Fixed |
| 14 | Low | **A webhook changed at the moment of starting.** The rebuild could go to the old address while the new project was watched. | The address and the project are taken together, in the step that gives the rebuild its place. | Fixed |
| 15 | Low | **Cancelling could hit another scan than the one meant.** The request did not say which scan was meant, so that one which had taken its place a moment before could be cancelled. An editor could not always cancel a rescan of their own. | A request to cancel names the scan. Someone below admin can cancel only a waiting scan that they alone asked for. | Fixed |
| 16 | Low | **A scan could start while its website was being rebuilt.** The pages would then have changed half way through the scan. | No scan of a site starts while it is being rebuilt from the app. | Fixed |
| 17 | Low | **A waiting rebuild outlived the right to ask for it.** A rebuild asked for by someone who was later demoted or removed still started. | The right is checked again when the rebuild’s turn comes. | Fixed |
| 18 | Low | **The audit log could be filled by one button.** One person’s repeated requests wrote 18,046 lines in ten seconds. | A request that changes nothing is not written, and there is a limit of sixty a minute. The same attack, with that limit switched off, wrote one line. | Fixed |
| 19 | Low | **A cancelled scan went on for up to two more pages.** Pages that were waiting for their turn were still opened after the scan had been cancelled. | No further page is opened. A page in progress is still finished, which can take some minutes on a very slow site. | Mitigated |
| 20 | Low | **A cut-off scan from the command line was called completed.** A scan started by command and stopped after three of nine pages was later marked as completed. | It is marked as failed, with the reason. | Fixed |
| 21 | Low | **A check of one page could hold up those of others.** These checks run one at a time, and one of a page that never finishes took five minutes. One person may have three waiting. | Such a check now has two minutes, and the time for reading images. | Mitigated |
| 22 | Informational | **Very large sitemaps slowed other scans.** While the scanner unpacked them it did nothing else for up to five seconds at a time. | Much less of such a file is read. The longest pause in the repeated attack was two seconds. | Mitigated |
| 23 | Informational | **Every waiting list of pages was read at each look.** With 700 very long lists waiting, the scanner ran out of the memory it was given. | The lists are read only when their turn comes. The same 700 took 12 MB. | Fixed |
| 24 | Informational | **Small faults with unusual input.** A bare number sent as settings gave a server error, an overlong address was repeated back in the answer, and a rebuild was started for a site that a restored database no longer had. | Each is answered or refused as it should be. 574 unusual requests gave no server error. | Fixed |
| 25 | Informational | **One website can be rebuilt again and again.** Nothing limits how often an admin rebuilds the same site, one after another. | Left so. Only admins and superadmins can do it, one rebuild of a site runs at a time, and each is in the audit log with a name. | Accepted |

**What was attacked and held:**

- 1,200 simultaneous requests to rebuild led to two builds, and 131,668 requests to two web servers at once to never more than two.
- The scanner was stopped by force 84 times over two runs: at most two scans were at work, and each request became one scan or was cancelled.
- Three programs that all tried to start scans from one queue never had more than two under way.
- In 300 attempts to cancel a rebuild at the moment it starts, none that was cancelled was built.
- The limit of ten waiting requests held when one person used two sessions at once.
- Twenty kinds of hostile page, such as endless loops, endless redirects and pages that keep growing, were each given up at the time limit.
- Requests without a session, from another website, or by someone without the right role were refused.
- 4,000 simultaneous requests were answered within about a second, and the app’s own health report kept answering.
- A backup taken in the middle of five scans was restored, and all five were completed once.
- With 5,000 requests waiting, choosing the next took at most 18 thousandths of a second.

</details>

<details>
<summary><strong>December 28, 2026: Eleventh red team and blue team audit</strong> (0 critical, 0 high, 4 medium, 11 low, 9 informational; 0 open)</summary>

**Summary of this audit.** 24 findings: 20 fixed, 2 mitigated (08, 18), 2 accepted (23, 24), 0 still open.

**What was found** No way in was found, and no critical or high fault. The two that matter most to a reader concern the public summary: it could call a site fully read when its settings kept scans to a part of it, or when it had more pages than a scan may read. The list of files, a day old, had faults of a new feature: one site could keep the others waiting for grades, a very long list could strain the server, and in rare cases a file got a wrong status, size or grade. A restored backup silently brought back passwords and codes that were no longer meant to work.

**What was fixed** The summary now names each thing a score does not cover: parts, addresses past the limits, and what robots.txt closes. A site not read whole cannot show 100. Sites take turns for grades, and a grade is tied to the exact file it was given for. After a restore, only backup codes that still worked a moment before are valid, and the people with an older password are named. The point left open by the ninth audit is closed: superadmins and admins must now use two-step sign-in, and a superadmin can extend that to everyone.

**What was accepted, reduced or left open** No finding is open. Two are reduced, not removed: a restore still brings back older passwords, which it names, and a file can be listed whose link stands behind a button that opens nothing. Two are accepted: a shared link stays valid until it is turned off or runs out, and one of the two limits on guessing begins anew when the app restarts. An outside test and a second person who knows the system are still missing.

**How the app was protected on that date** Several barriers stand one behind another. The scanner, which opens unknown websites, holds no key, cannot read the accounts and reaches the internet only through a proxy, which refused every private address it was given. The web app holds the keys and opens no website. Every request passes one gate, and in this audit no spelling of an address got round it. An account needs a password and, for those who manage the app, a code from a phone; guessing was stopped after five tries. The findings lay behind these barriers, mostly in what the app said, and twenty of the twenty-four were removed the same day.

**What could honestly be recorded about the websites on that date** From version 1.0.63 on, a reader can record for each website the score, the tests behind it and also what the score leaves out. The scoring formula did not change. A score of 100 from before that version should be read together with the site’s settings and limits; for the websites monitored on this date no limit had been reached. How many files the pages link to can be recorded as well. A file’s grade is a separate automated result by another program: it is not part of the score, and says nothing about the web pages.

**What the project considers unusual** A true figure beside an incomplete sentence was counted as a fault of medium severity, although no secret was exposed by it. The corrections were themselves reviewed, and one of them was found wanting and corrected again before release.

**Since then:** Correction of December 28, 2026: finding 24 and the summary above say that the limit on sign-ins for each network address is lost at a restart. That is wrong. It is stored in the accounts database, as the limit for each account is, and both survive a restart. What a restart does clear is the count of wrong passwords and codes given by a person who is already signed in and confirms a change to the account (apps/web/server/utils/confirm.ts). An outsider cannot restart the app.

*Written on December 28, 2026. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick tests the public web pages of an organization against WCAG 2.1 Levels A and AA, again and again, and keeps what it found in a form that others can check. A manager can see where each website stands. The people who maintain it can see what to correct and on which page. An auditor or a lawyer can see how a figure came about, who decided what, and what was not examined. This audit gave most weight to the last of these.

- **A score with its own boundaries.** Beside each score on the public summary stands what it does not cover: pages not read, parts left out, addresses past the limits, and what robots.txt closes. ([`apps/web/app/utils/standing.ts`](apps/web/app/utils/standing.ts))
- **One hundred is kept for finished work.** A site shows 100 only if no counted test failed, no question about Level A or AA waits, and the whole site in scope was read. ([`packages/db/src/count.ts`](packages/db/src/count.ts), [`packages/db/src/views.ts`](packages/db/src/views.ts))
- **Documents found where visitors find them.** The PDF, Word, Excel and PowerPoint files that pages visibly link to are listed with the pages that link to them. A file that is only kept on a server is not listed. ([`packages/db/src/files.ts`](packages/db/src/files.ts))
- **A grade that can be followed to its reasons.** Where the File Auditor is set up, each file it could read has a grade, and the grade opens the report that says what is wrong in that file. Grades are never mixed into the score of the web pages. ([`apps/web/server/utils/file-grades.ts`](apps/web/server/utils/file-grades.ts))
- **Questions for a person, with a picture.** What the engines cannot decide, such as content wider than a narrow window, is put to a person. The verdict is kept with a name and a time. ([`packages/scan-core/src/page-agent.js`](packages/scan-core/src/page-agent.js))
- **A record that outlasts the correction.** Issues that are gone, verdicts, notes on who was told, and each score are kept, so that the course of the work can be shown later. ([`packages/db/src/notes.ts`](packages/db/src/notes.ts), [`packages/db/src/ledger.ts`](packages/db/src/ledger.ts))

What a score does not show. Automated tests cover only a part of WCAG 2.1. A score of 100 is no statement that a person with a disability can use the site, and a grade of A for a file is none that the file can be read with a screen reader. Both need review by a person.

**What this audit found**

No critical or high findings; four medium, eleven low and nine informational. Twenty are fixed, two are mitigated and two are accepted. None is open. Nobody was let in without the right password and code, and no file, page or site was shown to someone without the right to it. Not covered: the containers and the web server in front of the app were read but not attacked, the pages Proof and Can I trust this? were not examined in depth, and the proxy was tested only with forbidden addresses.

**Overall security assessment, for managers and auditors**

After eleven audits the ways into the app are well defended: this one spent much of its effort on accounts, sessions and addresses and came back without a way in. Two-step sign-in, new at the ninth audit, is now a rule for everyone who manages the app. What was found lies elsewhere. A feature of one day’s age had the faults to be expected of it, and the public summary, though its figures were right, did not yet say everything that a careful reader needs in order to weigh them. Both are corrected. For the websites monitored on this date, the stored results show no score that the corrections change. The app can be relied on for what it states. It still depends on one person, and nobody from outside has tested it.

*What is especially strong or unusual*

- **The part at risk has nothing to steal.** The scanner opens pages that nobody has vetted. It holds no password, no key and no access token, and it cannot open the database of accounts. ([`deploy/compose.base.yml`](deploy/compose.base.yml), [`packages/net-policy/src/index.ts`](packages/net-policy/src/index.ts))
- **One gate for every request.** Whether someone may see a page is decided in one place, before anything else runs. A new page is closed unless it is put on the short list of open ones. ([`apps/web/server/middleware/01.gate.ts`](apps/web/server/middleware/01.gate.ts))
- **A stolen password is not enough.** Superadmins and admins need a code from a phone as well. Until they have set it up, they reach only their own account page. ([`packages/db/src/two-step.ts`](packages/db/src/two-step.ts))
- **A restore that keeps its guard.** Going back to a backup signs everyone out, withdraws open invitations, revives no used code and names whose password is an old one. ([`packages/cli/src/ops.ts`](packages/cli/src/ops.ts))
- **Sentences are tested like figures.** Those beside a score that depend on data are made by one part of the program, and tests go through the cases, the rare ones included. ([`apps/web/app/utils/standing.ts`](apps/web/app/utils/standing.ts), [`apps/web/test/standing.test.ts`](apps/web/test/standing.test.ts))
- **An outside service is not trusted blindly.** Answers of the File Auditor are checked for form, size and address before anything is kept, although the same organization runs it. ([`apps/web/server/utils/file-grades.ts`](apps/web/server/utils/file-grades.ts))

*Questions a careful reader asks*

- **Has the public summary been wrong about a site?** Its scores were not. No monitored site had pages past the limits or lacked a completed full scan on the day of the audit. None was limited to chosen parts of its address either. The sentences that could have been wrong were wrong in the tests only.
- **Can someone raise a score by narrowing what is scanned?** Yes, someone who may change the site’s settings can. It can no longer be done unseen: the summary states that there is a limit, and the audit log has who changed the setting, and when.
- **Is two-step sign-in really required?** Of superadmins and admins, yes, from version 1.0.63. Of editors and viewers only if a superadmin decides so. A superadmin can also withdraw the requirement, which is written to the audit log.
- **Does a poor document lower a website’s score?** No. Documents are listed and graded apart. A reader who wants the whole picture of a site has to look at both.
- **Is every document on a site in the list?** Not necessarily. Files are recognized by the ending of their address. One that appears only after a search, or on a page that was not read, is missing. The page of files says so.
- **Who tested the security?** AI agents working for the project, under its single maintainer. They had not written the code, but they are no independent party. A penetration test from outside has not been made.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **A test from outside** | All eleven audits were made within the project. | Commission a penetration test before the app is offered to more organizations. |
| **A second person** | One person maintains the app, the server and the backups. | Give a colleague access and have them restore a backup once, following the written instructions. |
| **The containers under attack** | Their settings were read in this audit, not attacked. | Repeat the attacks on a complete copy, with the containers and the web server in front. |
| **Other addresses of the same organization** | Content from them is counted as coming from another address, which is true but can mislead. | Let a superadmin name the addresses that belong together. |
| **Buttons that name nothing** | What a hidden part’s button opens is inferred from its place when the page does not say it. | Press such buttons during a scan and see what appears. |
| **A notice when an account changes** | A new password or phone is written to the audit log, but the person is not told. | Send the person an email where the app can send one. |

- **Audited:** commit `d4d0fb1`; fixes in `ede1f89`, committed December 28, 2026 at 16:36 UTC
- **Scope:** Everything new from 1.0.57 to 1.0.62: the list of files that pages link to and their grades, the search for content that is too wide at 320 pixels, and the changes to the public summary. Also accounts and sign-in as a whole, now that two-step sign-in is in use, and the requirement of it for superadmins and admins before its release. Two-step sign-in itself was first tested in the ninth audit.
- **Method:** Red team: two AI agents, neither of which had written the code, worked separately, one on files and scanning, one on accounts and the public summary. Both attacked local copies with invented websites, people and files; no request was sent to attack a running instance. Blue team: each fault was corrected, with tests for those that code can show. The attack programs were then run again on the corrected code. An automated review of the corrections found two gaps in one of them, which were closed as well. The live database was read, without changing it, to see whether a monitored site was affected.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **A site limited to some parts was said to be read whole.** An editor or admin can limit scans of a site to chosen parts of its address. In the test, limiting a site to its one good page raised its score from 33.3 to 100, and the public summary said that every web page in scope was read, without naming the limit. Parts that are left out were already named; this other setting was not. | The summary says how many parts scans are limited to, and that no figure covers the rest. That the setting was changed is in the audit log, with the name of who changed it. No monitored site was limited in this way on the day of the audit. | Fixed |
| 02 | Medium | **100 could be shown for a site that was not read whole.** A site with more pages than a scan may read, or of which only chosen pages had been scanned, could show 100 and the sentence that every web page was read. | Such a site shows 99.9 at most, and the summary says how many addresses the last scan of the whole site left out, or that none has been completed. On the day of the audit no monitored site was in either position. | Fixed |
| 03 | Medium | **One site’s files could hold up the grades of all others.** Files were sent for grading in one line. A thousand files of one site, or a server that made the File Auditor wait, came before a single file of another site. | Sites take turns, and a file that makes the grader wait gives way to the next. In the repeated attack the other site’s file was the second to be asked about. | Fixed |
| 04 | Medium | **A very long list of files could exhaust the server.** A page can link to a very large number of files. The download of the list held every link in memory at once, and nothing limited how many were stored. | The download reads one file at a time. The number of links kept from one page and for one site is limited, and where a limit was reached the number of files is given as “at least”. | Fixed |
| 05 | Low | **A wrong reason for a score below both engines’.** The summary explained every score that is lower than each engine’s own by failures that only one of them had found. Sometimes the cause was a test that waits for a person, or a report that is left out. | The sentence is worked out from the figures and names the causes that apply. | Fixed |
| 06 | Low | **“No web page was read” of a site that had been read.** When the pages of an earlier scan were gone, or every test waited for a person, the summary gave as the reason that no page had been read. | Each of these cases has its own sentence. | Fixed |
| 07 | Low | **A number of files could be called complete when it was not.** The number of files that pages link to was given as exact although a page had not been read, or had more links than are kept. | The number covers the pages in the score, and is given as “at least” where anything was not read. While a scan runs, a page read again already counts with its new links. | Fixed |
| 08 | Low | **A restored backup brought back old ways to sign in.** A restore puts the accounts back as they were. A backup code that had been used since worked again, and so did a password that had been changed, and the command did not say so. A review of the first correction found two more cases: codes that had been replaced since, and accounts that could not be read before the restore. | A backup code works only if it still worked just before the restore. If that cannot be known, none does. The command names each person whose older password or older phone is valid again, and says how to replace it. An older password cannot be told from a wanted one, so it is not blocked. | Mitigated |
| 09 | Low | **The audit log could be filled from one network.** A right password without a right code is written to the audit log once per address. One IPv6 connection has a practically endless number of addresses, and each gave a row of its own. | An IPv6 network counts as one address there. In the repeated test, 60 attempts from one network left one row. | Fixed |
| 10 | Low | **A grade could be kept for a file that had changed.** If a file was replaced while the File Auditor was working on it, the grade of the old file was stored as that of the new one. | A grade is kept only if the file’s address, size and date are still those it was asked for with. | Fixed |
| 11 | Low | **A file that exists could be called missing.** The app first asks a server only for a file’s particulars. Where the server answered that short question with a web page, an error or nothing, the file was reported wrongly. | The file itself is then asked for, and the answer to that decides. | Fixed |
| 12 | Low | **The access token went out with any address in the list.** The web app sends each file’s address to the File Auditor, with an access token. The list is written by the scanner. Somebody who had taken over the scanner could have had the File Auditor asked for addresses inside a private network. The token itself was never sent anywhere else. | An address is sent only if it is an ordinary web address, not too long, and neither a bare network number nor a local name. A public name that leads into a private network is for the File Auditor to refuse. | Fixed |
| 13 | Low | **Text cut off in a narrow window was missed.** At a width of 320 pixels the app looks for content that is too wide. Where a page and its body both cut what is too wide, it found nothing and asked nobody. | Both are taken into account, and the cut text is put to a person. Text cut by a smaller box inside the page is still not reported; that limit is stated in the design. | Fixed |
| 14 | Low | **The files page contradicted itself.** The number of files without a grade left out those that were not found, but the list it opens included them. When grading was switched off, the page still said that grades would come. | The number and the list hold the same files, and the text says when grading is off. | Fixed |
| 15 | Low | **The size of a file could be that of a packed copy.** Some servers compress a file on its way. The size stored was then that of the compressed copy. | The app asks for the file as it is. If the answer is compressed all the same, no size is given. | Fixed |
| 16 | Informational | **The session cookie was not bound to its host.** The cookie was already unreadable to scripts and sent only over an encrypted connection. Its name did not make the browser refuse one set by another address under the same domain. | Its name now begins with “__Host-”, which makes browsers refuse that. | Fixed |
| 17 | Informational | **File addresses were shown as links without a last check.** A file’s address is only ever stored from a web link. If the scanner had been taken over, an address that runs a script could have been stored and shown as a link. | Only web addresses become links. In the repeated test, such an address was shown as plain text. | Fixed |
| 18 | Informational | **Which links count as visible is partly a judgment.** A file is listed when a visitor can reach its link, also inside a menu or section that opens. A closed button just before a hidden part was taken to open it, even when it named another part. | A button that names another part no longer counts, and folds without a visible title are judged rightly. A button that names nothing is still taken to open what follows it, so a file can be listed that no visitor reaches. | Mitigated |
| 19 | Informational | **A report could claim to be valid for ten thousand years.** The File Auditor says until when a report can be opened. An absurd date was taken as it came, and the file would not have been graded again. | The date is limited to a longest time set in the configuration. | Fixed |
| 20 | Informational | **A file name could be shown in a misleading order.** Certain invisible characters reverse the text that follows them, so that a name can seem to have another ending. | Each name is set apart from the text around it, and its full address, in which such characters are visible, stands below it. | Fixed |
| 21 | Informational | **A refused token was blamed on the files.** If the File Auditor refused the app’s access token, each file in turn was marked as not graded. | The app waits and tries again later; no file is marked. | Fixed |
| 22 | Informational | **The wording of an error decided whose fault it was.** Whether the way out of the network was down, or only one website, was read from the text of an error message. A message that happened to contain the same words would have been misread. It was not shown to be possible. | The two cases have different kinds of error. | Fixed |
| 23 | Informational | **A shared link outlives the session that made it.** Someone who has taken over an editor’s session can make a link to a shared report, and the link goes on working when the session ends. It carries only what that report carries. | Accepted. Each link is in the audit log, is listed on the site’s own page, and can be turned off there. | Accepted |
| 24 | Informational | **Some counts of wrong tries are lost at a restart.** The limit for each network address is kept in memory only. A restart of the app begins it anew. | Accepted. The limit for each account is stored and survives a restart, and an outsider cannot restart the app. | Accepted |

**What was attacked and held:**

- The same code sent four times at once let one request in; so did the same backup code.
- Guessing codes was stopped after five wrong tries, and an unknown address got the same answer as a wrong password.
- An open session without the password and a code could not invite, promote or remove anyone.
- More than thirty ways of writing an address, meant to slip past the check for a session, were all refused.
- Requests from other websites, with a false origin or without the right token, were refused.
- A person whose role was taken away lost access at once, and the links they had made stopped working.
- A viewer or editor could not see the files, grades or downloads of a site that is not theirs.
- The public summary carried the number of files and nothing about which, nor their grades.
- The access token did not follow when the File Auditor’s address led elsewhere.
- Fourteen spellings of private and internal addresses were refused by the proxy.
- False, oversized and broken answers from the File Auditor gave no grade, and a link to a report on another server was not kept.
- File names with HTML or a spreadsheet formula did nothing in the list or in the download.
- A page with 5,000 links under 400 closed layers was read in little more than a second.
- Form values, email addresses and phone numbers stayed covered in the pictures of the narrow window.

</details>

<details>
<summary><strong>December 27, 2026: Tenth red team and blue team audit</strong> (0 critical, 0 high, 4 medium, 4 low, 2 informational; 0 open)</summary>

**Summary of this audit.** 10 findings: 9 fixed, 0 mitigated, 1 accepted (10), 0 still open.

**What was found** This audit looked for untrue statements more than for ways in, and it found some. The summary could have named a site’s own content as a third party’s, or given one reason for a group of failures that had two. While a scan was running, a count beside the score could run ahead of the score itself. The step that takes the home page picture, new and not yet released, was the weakest part: a scan cancelled during that step was completed all the same, and its results moved the score.

**What was fixed** The picture is taken once a scan has ended, so it can no longer delay, complete or change one. A home page that an administrator has set aside is left alone. Content under a site’s own name is counted as the site’s own. The counts about embedded content now rest on the same completed scan as the score, and a site’s figures are read together at one moment. Where several reasons hold for a failure that is left out, the summary says so and names none of them as the only one.

**What was accepted, reduced or left open** Nothing found here is open. One limit is accepted: an organization’s second website under a different name is treated as another address, because the app cannot know who owns it, and the sentence shown says only that. Outside this audit, the point left by the ninth still stands: a second step at sign-in is offered to everyone and required of no one.

**How the app was protected on that date** The protection rests on separation. The part that opens unknown websites holds no key and cannot read the accounts, so a hostile page has little to reach. Nothing on the public summary was found that belongs behind the sign-in. Four medium findings, all about what the app says or does after a scan, were fixed, each with the attack repeated on the corrected code. None was critical or high. One limit was accepted, and it concerns wording, not access.

**What could honestly be recorded about the websites on that date** The rules of scoring are the same as at the ninth audit, so the scores before and after this one can be set side by side. For each website on the summary, a reader can record the tests passed, failed and waiting, and check the score by dividing. A reader can also record how many failures are only in embedded content; before version 1.0.56 that number is certain only when no scan was under way. It cannot be recorded that a supplier has been told, or that embedded content is exempt from any duty.

**What the project considers unusual** A sentence on a public page was treated as something that can be attacked, like a sign-in form. The two halves of the red team found two of the faults independently of each other, which gives some measure of how much each alone would have missed.

**Since then:** The point left by the ninth audit, a second step that was required of no one, was settled in version 1.0.63 on December 28, 2026.

*Written on December 27, 2026. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick is built to answer one question so that the answer can be checked: what do automated tests, and the people who judged what those tests could not decide, say about these websites under WCAG 2.1 Levels A and AA? Many readers will only ever see the public summary. This audit therefore asked of each sentence and figure there whether it can be false.

- **A score that can be worked out by hand.** The summary gives the tests passed, failed and waiting. The score is those passed, divided by all three together. A test that waits for a person lowers it. ([`packages/db/src/count.ts`](packages/db/src/count.ts))
- **The same facts at the same moment.** The score, the counts beside it and the note on embedded content rest on the last completed scan. A scan that is running or was cancelled changes none of them. ([`packages/db/src/embeds.ts`](packages/db/src/embeds.ts))
- **Embedded content counted and set apart.** A failure inside a map, chart or video from another address stays in the score, because visitors meet it. How many tests fail only there is stated beside it. ([`apps/web/app/components/EmbeddedNote.vue`](apps/web/app/components/EmbeddedNote.vue))
- **Differences between the engines explained.** Each engine’s own result is shown. Where the score leaves out a failure that one of them reported, the summary gives the number and the reason, or says that there are several. ([`packages/db/src/views.ts`](packages/db/src/views.ts))
- **Detail for those who must correct it.** Behind the sign-in, each failure is listed with its page, its element where one can be named, and what to do. For embedded content a report can be given to the supplier. ([`packages/db/src/others.ts`](packages/db/src/others.ts))
- **A picture that dates from the scan.** Each completed scan takes a new picture of the home page if it can be opened, so a reader sees which website is meant. ([`apps/worker/src/run-scan.ts`](apps/worker/src/run-scan.ts))

What a score does not show. Automated tests decide only part of WCAG, and 100 means that no automated failure and no open question is left, not that there are no barriers. The note on embedded content says where code comes from. It does not say who is responsible for it, and it excuses nothing.

**What this audit found**

No critical or high findings; four medium, four low and two informational. Nine are fixed and one is accepted. Two of the four medium faults were in the version not yet released. The other two were live and could have put a wrong sentence on the public summary; on the day of the audit neither had done so for any site shown. Not covered: a full disk, the real way out through the proxy, and the live server under attack.

**Overall security assessment, for managers and auditors**

The public summary is the page by which most people will judge the monitored websites and this app, and it stood up well in what it keeps private: nothing was found on it that belongs behind the sign-in. It was less reliable in what it says. Four sentences or counts could have been wrong in circumstances that are uncommon but real, and they are corrected. For the sites shown on the day of the audit, the stored results gave no sign that a reader had been misinformed. The new picture step had been given a part in how a scan ends, which it should never have had; it has lost it. The app remains suited to what it is used for today, with the summary now fit to be read by people who will check it.

*What is especially strong or unusual*

- **Figures that agree with each other.** Tests check that the parts add up to the whole: what an engine reports, less what is left out for each reason, is what the score counts. ([`apps/worker/test/views.test.ts`](apps/worker/test/views.test.ts))
- **Public fields are listed one by one.** A test holds the exact list of what the summary may carry. A field added by mistake makes it fail before a release. ([`apps/web/test/access.test.ts`](apps/web/test/access.test.ts))
- **Uncertainty is stated, not hidden.** Where the app cannot give one true reason, it says that there are several, and does not choose the most convenient. ([`packages/db/src/views.ts`](packages/db/src/views.ts))
- **An unfinished scan changes no score.** Its findings are kept, but the score, and now all that is said about it, waits for a scan that is completed. ([`packages/db/src/store.ts`](packages/db/src/store.ts))
- **Decisions of an administrator bind every part.** A page that is set aside is not opened for a test, and since this audit not for a picture either. ([`apps/worker/src/crawl.ts`](apps/worker/src/crawl.ts), [`apps/worker/src/run-scan.ts`](apps/worker/src/run-scan.ts))
- **A history that shows alteration.** Each completed scan adds its score to a record in which every entry depends on the one before it. ([`packages/db/src/ledger.ts`](packages/db/src/ledger.ts))

*Questions a careful reader asks*

- **Has the public summary shown wrong figures?** The scores were not affected by any finding. On the day of the audit the notes on embedded content and the reasons given were right for every site shown. The notes had been public for less than a day; what they said during a scan in that time was not recorded and cannot be checked.
- **Is embedded content used to make a score look better?** No. It counts in full. The note tells the reader how many tests fail only there, so that the site’s owner knows whom to ask for a correction.
- **Can somebody move a score by cancelling or repeating scans?** A cancelled scan changes no score. A completed one does, because it reads the pages again. Each scan is recorded with its time and with who or what started it.
- **Why were faults found in work that was only just finished?** Because it was audited before its release. Two of the four medium findings never reached the public site. The other two had been released earlier, and the usual checks had not caught them.
- **Who carried out the audit?** The project itself, with AI agents, one of which had not written the code. It is no replacement for a test by an outside party, which has not taken place.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **A required second step at sign-in** | It is offered to all and required of nobody, as the ninth audit found. | Require it of superadmins and administrators. |
| **Every sentence on the summary tied to a test** | The figures and most reasons are. Some explanatory sentences are checked by reading only. | Add a test for each sentence that depends on data. |
| **Other addresses of the same organization** | They are counted as other addresses. | Let an administrator name the addresses that belong to the organization. |
| **Figures in lists during a scan** | Behind the sign-in, a list of pages can show the score of the last completed scan beside a count of open questions that a running scan has already changed. | Change the whole row together when the scan ends. |
| **One person, and no outside test** | A single maintainer knows the whole system, and all ten audits were made within the project. | Give a second person access and knowledge, and have the app tested from outside before more people use it. |

- **Audited:** commit `41abb4f`; fixes in `e546104`, committed December 27, 2026 at 23:14 UTC
- **Scope:** Everything new from 1.0.53 to 1.0.56, 1.0.56 before its release: the public summary with the number of tests that wait and the reasons why an engine’s failures are left out, the naming of third-party embeds, and the new picture of the home page at every scan. The main subject was whether the public summary can say something that is not so.
- **Method:** Red team, in two halves that did not know of each other’s results: the auditor who had written the code, and an AI agent that had not. Both used invented websites, invented databases and local copies of the app; no request was sent to attack a running instance. The agent’s proofs were run against an untouched copy of the audited version. Blue team: tests were written for the faults, most of them before the correction, and pass on the corrected code. The attacks of both halves were then repeated. Last, the live summary and its database were read, without changing them, to see whether a fault had led to a wrong statement there.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **A cancelled scan was completed and moved the score.** A scan of chosen pages also opened the home page for its picture, and during that time nothing looked at whether the scan had been cancelled. In the test the app confirmed the cancellation, then completed the scan, and the score went from 100 to 96. The step was new and had not been released. | The picture is taken after the scan has ended. A cancellation is looked for once more before the end, and once the scan has ended the app no longer accepts one. | Fixed |
| 02 | Medium | **A site’s own content could be called a third party’s.** When a site shows a page of its own in a frame that the engines cannot look into, failures in it were counted as embedded from another address, and the summary said that the code was not the site’s. This was live since 1.0.55. No site monitored on the day of the audit had an open failure in such a frame. | Content from the site’s own address, with or without “www”, or from an address under its name, is the site’s own. | Fixed |
| 03 | Medium | **One reason was given where several held.** The summary says why some failures an engine reports are not in the score. Where a person had marked one failure of a test as incorrect while another still waited, only the first was mentioned. In another case it said that a report waited for a person who had already judged it. This was live since 1.0.54, and the reasons shown on the day of the audit were right. | A reason is given only where it is the only one; otherwise the summary says that there are several. Whether a report still waits is read from the decision on that report. | Fixed |
| 04 | Medium | **A page set aside by an administrator was opened.** An administrator can set a page aside, and the app then promises not to visit it. The picture step visited a home page all the same, and published a picture of it. This had not been released. | A home page that is set aside is not opened, and its old picture stays. | Fixed |
| 05 | Low | **The count of embedded failures ran ahead of the score.** The score comes from the last completed scan. The count of failures that are only in embedded content came from the present state of each element, which a running scan changes page by page. During a scan, or after a cancelled one, the two could disagree. The count of tests that wait had the same fault. | Both counts describe what stood in the last completed scan. A question that a scan no longer finds is kept until a scan of that page is completed. | Fixed |
| 06 | Low | **A slow home page held up scans of other pages.** A home page that never finished loading was opened twice, and each attempt could last five minutes. Where a site asks for a pause between pages, its home page was also opened before the page that somebody had asked for. This had not been released. | One attempt, of 30 seconds at most, after the result is there. In the repeated test the page asked for was stored after 1.4 seconds, whatever the home page did. | Fixed |
| 07 | Low | **One answer could mix two moments.** The figures of a site on the summary were read one after the other. If a scan ended between two of them, one answer could hold the old score and a new count. The test had to force the moment. | All figures of an answer are read from one state of the database. | Fixed |
| 08 | Low | **A frame inside a frame was named after the outer one.** If a site’s own frame held a supplier’s frame, a failure in the inner one was put down to the outer address. | The innermost frame that has an address says whose content it is. Results stored earlier are corrected at the next scan of the page. | Fixed |
| 09 | Informational | **The last point of a chart could still be called provisional.** After a page that could not be read was set aside, a site’s score was no longer provisional, but the last point of its history still said so in the data. The chart does not draw it. | The last point says what the present score says. | Fixed |
| 10 | Informational | **The app cannot know who owns another address.** Content from an organization’s second website, under a different name, is counted as embedded from another address. That is true, but a reader may take it for a supplier’s. | Accepted. The sentence now says that the code comes from that other address, and no longer that it comes from a supplier. | Accepted |

**What was attacked and held:**

- An address made to look like a known service, such as one that only contains its name, was not taken for it.
- The public summary named no supplier, page address, issue or person.
- A home page that led to another website gave no picture, and the old one stayed.
- A home page that replaced itself while its picture was taken gave its own picture or none, never one of the other page.
- A home page that robots.txt or the site’s settings leave out was not opened, and a pause that robots.txt asks for was kept.
- Deleting a site while its picture was being taken did no harm.
- A scanner that was stopped during the picture left a scan that the next one could complete.
- Sixty requests for the summary at once were answered in 79 milliseconds in all.
- A summary for a site of 2,500 pages with embedded content took less than a tenth of a second to work out.

</details>

<details>
<summary><strong>December 27, 2026: Ninth red team and blue team audit</strong> (0 critical, 0 high, 5 medium, 5 low, 3 informational; 0 open)</summary>

**Summary of this audit.** 13 findings: 9 fixed, 1 mitigated (06), 3 accepted (11, 12, 13), 0 still open.

**What was found** Two-step sign-in did what it is meant to do: with the right password and no code, the red team was not let in. The weaknesses were around it, in what a person who already has an open session could do. A superadmin who had just been removed could finish a request begun earlier and take the role back. A stolen session of a superadmin was enough to invite another superadmin, who would remain after the session had ended. In Needs review, a pass for a single item could cover something the person had not seen, because a scan had changed it in between.

**What was fixed** A superadmin now types the password again, and a code where two-step sign-in is on, before changing anyone’s access. A request that changes something is judged by the rights its sender has when it has fully arrived. When all sessions of a person end, the unused links they made end too. A right password without a code is written to the audit log. A pass for one item is refused if the item is no longer what the person was shown.

**What was accepted, reduced or left open** Finding 10 is open: each person chooses whether to turn on two-step sign-in, and the app only reminds superadmins who have not. Someone who knows the old password can still make a link for a new password invalid by changing the password first; the link then says so, and a new one has to be made. Accepted: the secrets behind the codes can be read by whoever controls the server, that person could also delete the off-site copies, and a false sign-in page could pass on a code at the moment it is typed.

**How the app was protected on that date** Accounts gained their strongest protection on this date: a second step at sign-in. Under attack, the right password without a code opened nothing, a code sent three times at once worked once, and guessing was held to 54 tries in two simulated days against a million possible codes. The four medium faults around it, among them lasting access from a stolen session, were fixed. The second step was not yet compulsory, and that finding was recorded as open. Copies of the backups left the server encrypted, and every altered copy was noticed.

**What could honestly be recorded about the websites on that date** Nothing in this audit changed how a score is worked out, so the figures of this date can be read as those from version 1.0.45 on. One thing was added to them: from version 1.0.52, a part of a page that no engine can enter counts as a check that waits for a person. A person can record who approved what on each site, and when, from the page of manual approvals. What cannot be recorded is that an approval was right, or that a page without failures has no barriers.

**What the project considers unusual** The way in was tested by an AI agent kept apart from the one that wrote the code, and its attacks were run again on the corrected version. The remaining way to disturb a new password was measured and is described here, with what to do about it.

**Since then:** Finding 10 was fixed in version 1.0.63 on December 28, 2026: superadmins and admins must use two-step sign-in, and a superadmin can require it of everyone.

*Written on December 27, 2026. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick is built so that a statement about the accessibility of a website can be traced to its source. It tests pages against WCAG 2.1 Levels A and AA with two published engines, keeps what they found, and records which person decided the questions that software cannot. A record of that kind is worth no more than the certainty about who made it, which is why this audit looked at the way in.

- **Decisions that can be attributed.** Each approval and each failure set aside carries the name of the account, the time and, where one is required, the reason. The page of manual approvals lists them for each site and can be downloaded. ([`packages/db/src/approvals.ts`](packages/db/src/approvals.ts))
- **Accounts that are harder to misuse.** A person can require a code from their phone after the password. A change to anyone’s access asks for the password again. A name in the record is therefore more likely to be that of the person who acted. ([`packages/db/src/two-step.ts`](packages/db/src/two-step.ts), [`apps/web/server/utils/confirm.ts`](apps/web/server/utils/confirm.ts))
- **A question instead of silence.** Where no engine can look into a part of a page, the app says so and asks a person. Until someone has judged it, the check counts as not yet passed. ([`packages/scan-core/src/closed.ts`](packages/scan-core/src/closed.ts))
- **An approval tied to its evidence.** A pass covers what the person was shown. If a scan has changed the item since, the pass is refused; if a later completed scan finds something else in a closed part, the pass ends. ([`packages/db/src/views.ts`](packages/db/src/views.ts), [`packages/db/src/store.ts`](packages/db/src/store.ts))
- **Two independent engines, shown separately.** The score combines both. What each reports alone stands beside it, so that a reader can see where they disagree. ([`packages/db/src/count.ts`](packages/db/src/count.ts))
- **Records that survive the server.** Once a week an encrypted copy of both databases goes to a separate storage service and is read back before it counts. ([`packages/db/src/offsite.ts`](packages/db/src/offsite.ts))

What a score does not show. It covers what automated tests can decide and what a person has decided about their open questions. It does not cover barriers that neither noticed. A record of who approved an item shows that the person took responsibility, not that the judgment was correct. No score states that a website conforms to WCAG or meets a legal duty.

**What this audit found**

No critical or high findings; five medium, five low and three informational. Eight are fixed, one is mitigated, three are accepted and one is open: two-step sign-in is not compulsory. Nobody got in without an account, and nobody got past the second step where it was on. Not covered: the live server, the web server in front of the app, real authenticator apps and phones, email in transit, the real storage service, and browsers other than the one used.

**Overall security assessment, for managers and auditors**

Two-step sign-in withstood the attacks made on it. What it adds is specific: for an account that uses it, a password that is guessed, reused or stolen is no longer enough to sign in. What it cannot do is protect a session that is already open, and that is where the findings of weight were. They are fixed. The app now asks again who is there before access is given to anyone, and forgets what an ended session had begun. The off-site copies withstood a storage service that lied. The main gap is one of policy and not of code: the second step protects only those who have turned it on. The app is fit for its present purpose, a private monitor for a small number of known people. It should not be opened to a wider group before the second step can be required and an outside party has tested it.

*What is especially strong or unusual*

- **The second step cannot be guessed by patience.** A wrong code counts as a failed sign-in, and typing the right password in between does not reset the count. A used code is refused, also when it is sent several times at once. ([`packages/db/src/auth.ts`](packages/db/src/auth.ts), [`packages/db/src/two-step.ts`](packages/db/src/two-step.ts))
- **A forgotten password is no way round it.** A link for a new password signs nobody in and leaves two-step sign-in on. It works once, for a day, and is stored only as a hash. ([`packages/db/src/auth.ts`](packages/db/src/auth.ts))
- **Rights are read when they are used.** A request that changes something is judged after its last byte has arrived, and again after a wait. Someone removed in the meantime is refused. ([`apps/web/server/middleware/01.gate.ts`](apps/web/server/middleware/01.gate.ts), [`apps/web/server/utils/heavy.ts`](apps/web/server/utils/heavy.ts))
- **A copy counts only after it was read back.** Each off-site copy is fetched again, opened with the key and compared. Older copies are removed only after that, and none that is less than thirty days old. ([`packages/db/src/offsite.ts`](packages/db/src/offsite.ts))
- **The scanner has no part in any of this.** The part that opens websites has no access to accounts, codes, sessions or keys. Taking it over would not give a way to sign in. ([`deploy/compose.base.yml`](deploy/compose.base.yml))
- **Changes to accounts leave a trace.** Turning the second step on or off, new backup codes, links, wrong codes and a right password without a code are each in the audit log, without the secret itself. ([`packages/db/src/auth.ts`](packages/db/src/auth.ts))

*Questions a careful reader asks*

- **What did two-step sign-in change?** For an account that uses it, someone who has learned the password cannot sign in with it alone, and the attempt is on record. It changes nothing for an account that does not use it, nor for a session that is already open on an unlocked computer.
- **Can someone who has left still get in?** Not after their account is disabled. Their sessions end at once, and so do unused links they made or that were made for them. The way this audit found round that, a request begun earlier, is closed.
- **Can an approval be given in someone else’s name?** Only by using their account. A superadmin can take over an account by making a link for a new password, but not past a second step without first turning it off. Both are in the audit log under the superadmin’s name.
- **Who tested the sign-in, and were they independent?** An AI agent that had not written the code, working from the source on a local copy. That is separate work, but not an outside audit: it was commissioned by the project and checked by it. No outside party has tested the app.
- **What if a person loses the phone?** Ten backup codes are given when the second step is turned on, and each works once. Without them, a superadmin can turn the second step off for that person, or it can be done on the server. Either is on record.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **A second step that is required** | Finding 10: each person chooses. Superadmins without it are reminded. | Let a superadmin require it by role, superadmins and admins first. |
| **Passkeys, or the organization’s own sign-in** | A typed code can be passed on by a false page. | Offer passkeys, or sign-in through the organization’s directory. |
| **A notice to the person whose account changes** | A new password, a link or the end of the second step is in the audit log. The person is not told by email. | Send a short email for each, where the instance has email set up. |
| **Off-site copies that cannot be deleted from the server** | The key on the server can delete them. | Use storage that keeps each copy for a fixed time, or download one each month. |
| **Closed parts inside frames** | They are not searched for, and a page does not say so. | Look into frames of the site’s own address, and name the others as not searched. |
| **One maintainer, no outside test** | Nine audits, all by the project itself. | Name a second person with access, and commission a penetration test before wider use. |

- **Audited:** commit `55589cc`; fixes in `ca4ce3d`, committed December 27, 2026 at 20:22 UTC
- **Scope:** Everything new from 1.0.46 to 1.0.52, with two-step sign-in and the choice of a new password by link as the main subject. Also: accounts, sessions and invitations around them, the weekly off-site copy, the page of manual approvals, passes for groups of images and of elements, and the question about parts of a page that no engine can enter.
- **Method:** Red team: accounts were attacked by an AI agent that had not written the code, was given only the source and the design, and did not know of the other half’s results. The rest was attacked separately. Each lead was tried on the auditor’s own machine, against a copy of the built app with invented people, and against an invented storage service that lies. No request was sent to a running instance. An automated review of the new code gave three more leads. Blue team: tests were written for the faults and pass on the corrected code; most were first seen to fail. The red team’s own attacks were then repeated on the corrected app.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **A request held open kept rights that had ended.** The app looked at the session and the role when a request began, and did not look again. A superadmin who was about to be removed could begin a request, wait, and finish it after the removal. In the test the removed person became a superadmin again. With the same method, someone with a session and the password could turn on two-step sign-in with a phone of their own after the owner had chosen a new password. Behind Nginx, which waits for the whole request by default, this is not expected to work; that was not tested. | The whole request is received first. The session and the role are then read again, and once more after any wait for a turn. Both attacks are now refused. | Fixed |
| 02 | Medium | **A stolen session of a superadmin gave lasting access.** With the open session of a superadmin and no password, it was possible to invite a new superadmin. From that account, a link for a new password could be made for the first one, and two-step sign-in turned off. The access would have outlasted the stolen session. | Before an invitation, a link for a new password, a change to another account or the end of someone’s two-step sign-in, the password is asked for again, with a code where two-step sign-in is on. It holds for ten minutes, for that session only. | Fixed |
| 03 | Medium | **A pass for one item could cover something the person had not seen.** Passes for many items were already tied to what was on the screen; a pass for one item was not. If a scan changed the item after the list was opened, the pass covered the new content. In a list of single items, a pass could also replace a verdict that somebody else had given in the meantime. | Each item is sent with a mark of what a verdict on it rests on, and of whether it was judged. A pass with another mark is refused, and the person is asked to load the list again. | Fixed |
| 04 | Medium | **A pass stood for a page that could not be searched.** When a page is too large to be searched for closed parts, the question is asked about the whole page. A pass for it was tied to the text the app could read, and a closed part is what it cannot read. A change inside one would have gone unnoticed. This was new in 1.0.52. | A pass for such a page now covers that visit alone. The next scan asks again. | Fixed |
| 05 | Low | **Some changes inside a closed part were not noticed.** The mark by which the app sees that a closed part has changed left out its styles, the element a label points at, and what came after the first 10,000 characters of a text. A pass could so stand although a label had been moved or hidden. | All three are in the mark. A style sheet loaded from an address is known by its address only; the design document says so. | Fixed |
| 06 | Low | **A password change under way could undo a new password.** While the owner chose a new password by link, an intruder who knew the old one and had a session changed the password again and again. The owner was told that the password was changed, and in 11 of 15 runs the intruder’s stood. | A change is refused when the session it came from has ended meanwhile. Repeated, the owner was never again told so wrongly. An intruder who is faster can still make the link invalid: the link then says that it is not valid, and a new one is needed. | Mitigated |
| 07 | Low | **Links made by an intruder outlived the session.** “Sign out everywhere” and a change of password ended every session, but not the invitations and the links for a new password that had been made from one of them. Those worked for up to seven days and one day. | They end together with the sessions, when nobody has used them. The audit log says how many. | Fixed |
| 08 | Low | **A known password left no trace.** A sign-in with the right password and no code was refused, as it should be, but was written down nowhere. The owner could not learn that somebody else knew the password. | It is in the audit log, with the time and the address, at most once in 15 minutes for each address. The person’s own sign-ins in two steps appear there as well. | Fixed |
| 09 | Informational | **A password could be changed without a code.** With two-step sign-in on, a code was needed to turn it off but not to change the password. Someone with a session and the password could have shut the owner out until a superadmin helped. Found by reading. | The code is asked for as well. | Fixed |
| 10 | Medium | **Two-step sign-in is not compulsory.** Each person decides whether to turn it on. An account without it is protected by its password and the limits on guessing, whatever its role. | Not changed at the time of the audit: a superadmin without it was reminded on every screen. Fixed on December 28, 2026, in version 1.0.63: it is required of superadmins and admins, and a superadmin can require it of everyone. | Fixed |
| 11 | Low | **The secrets behind the codes can be read on the server.** To check a code the app has to know the secret it is made from, so the secret is stored as it is, not as a hash. Whoever can read the accounts database or a backup of it on the server can make codes. They cannot learn a password from it directly. | Accepted. That person already controls the app. The scanner cannot open this database, and the copies kept elsewhere are encrypted. | Accepted |
| 12 | Informational | **Who controls the server can delete the off-site copies.** The key with which copies are sent can also delete them, because older ones are removed by the app. It protects from the loss of the server, not from someone who has taken it over. | Accepted, and stated in the operations guide. A copy downloaded now and then to another place is out of reach. | Accepted |
| 13 | Informational | **A code can be passed on by a false sign-in page.** A page that imitates the sign-in page could take the password and the code and use both at once. This holds for every code that a person types. | Accepted for codes. A passkey, which works only at the right address, would prevent it and is on the list below. | Accepted |

**What was attacked and held:**

- The right password without a code let nobody in, and neither did a wrong code.
- A code from the app, and a backup code, sent three times at once, let in one.
- Someone who knew the password got 54 guesses at the code in a simulated 48 hours, where a million codes are possible.
- Someone without the password was not told that a code would be asked for.
- A link for a new password, used three times at once, worked once.
- A link for a new password did not get past two-step sign-in.
- Links stopped working when they expired, when the person was disabled, and when their maker lost the role, and did not come back.
- A viewer and an editor were refused every change to an account.
- No password, secret, code or link was found in the audit log.
- An editor of one site reached no item, picture, approval or group of another.
- The page of approvals wrote a formula from a web page into its file as plain text.
- A storage service that changed, cut short, swapped or hid a copy was noticed each time, and no older copy was removed.
- A redirect by the storage service was not followed, and no message held a key.
- No copy could be opened with another encryption key, and none held readable data.

</details>

<details>
<summary><strong>December 27, 2026: Eighth red team and blue team audit</strong> (0 critical, 1 high, 7 medium, 8 low, 3 informational; 0 open)</summary>

**Summary of this audit.** 19 findings: 15 fixed, 1 mitigated (08), 3 accepted (16, 18, 19), 0 still open.

**What was found** The audit looked mainly at the new way of scoring, in which a check that waits for a person counts as not yet passed. The most serious finding concerned trust in the figures: a change of the scoring rule could have been recorded as if a website had changed. Several others were of the same kind. A person could pass items that had not been on their screen, a group pass could stand although a later scan contradicted it, a scan still running could move a score, and two counts that should agree did not. One finding of weight concerned a hostile page, which could make Needs review too large to open.

**What was fixed** Every step between two scoring rules is now recorded as a change of the rule, before any scan counts under the new one. A pass covers only the items the person was shown and is refused if the list has changed since. A group pass ends when a completed scan contradicts it. The number that waits is the same on every screen, and a ledger entry holds what is needed to work its score out again. Backups that were never made, or cannot be read, are reported as what they are.

**What was accepted, reduced or left open** The size of Needs review is limited, but the app still reads every waiting item to build it. Three points were accepted: a reader of the public summary can work out how many checks wait, a cancelled scan can leave a question beside a 100, and the sign-in page shows the version of the code. Not tested: the live server, a real return to an earlier version, a full disk, and any browser but one.

**How the app was protected on that date** Results were protected by the way they are kept. The score agreed on every screen in 2,450 random states, the chain of recorded scores verified after an update, and no verdict could turn a failed check into a passed one. The one high finding, a change of rule that could look like a change of a website, was fixed before the audit closed. Roles were enforced on the server and every such attempt was refused. At that time a password was still the only step at sign-in.

**What could honestly be recorded about the websites on that date** From version 1.0.45, a site’s score is the share of its automated A and AA checks that is confirmed as passed. For this date a person can record that share, the failures the engines reported, how many checks waited for a person, and when each site was last scanned. Nobody can record from it that a site meets WCAG, because automated tests cover only part of it. A score from before this version was made by another rule and should not be compared with a later one directly.

**What the project considers unusual** The app treats a change of its own method as an event to be disclosed, in the site’s history and in a chained ledger. It also withdraws a person’s approval when the evidence for it changes, and says whose approval it was.

**Since then:** Since version 1.0.46, released later the same day, an encrypted copy of the backups goes to a separate storage service each week. Since version 1.0.48, each person can turn on two-step sign-in, with a code from an authenticator app after the password. It is not compulsory. The ninth audit tested it. Since version 1.0.52 a closed part of a page is put to a person, which settles finding 14 of the sixth audit. From the same version, the small picture of the top of a site’s home page is no longer covered: it shows what any visitor sees, by the owner’s decision. Pictures in reports are covered as before. The other limits named here stand.

*Written on December 27, 2026. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick measures how the pages of a website fare in automated tests of the Web Content Accessibility Guidelines (WCAG) 2.1, Levels A and AA, and keeps the evidence behind each figure. It is built for a reader who does not take a score on trust: an auditor, a manager or a lawyer who asks what was tested, what is still unknown, and whether the figure can be worked out again.

- **A score that states what is still unknown.** The score is the share of checks that is confirmed as passed. A check with an open question counts as not yet passed, and the number of such checks stands beside the score for people who are signed in. It is never described as a failure. ([`packages/db/src/count.ts`](packages/db/src/count.ts), [`packages/db/src/store.ts`](packages/db/src/store.ts))
- **A figure that can be recalculated.** Each new ledger entry of a score holds the checks passed, failed and waiting, what held the score below 100, and the version of the formula. A reader can repeat the calculation from the entry. ([`packages/db/src/ledger.ts`](packages/db/src/ledger.ts), [`packages/scan-core/src/score.ts`](packages/scan-core/src/score.ts))
- **A change of method is marked as one.** When the formula changes, each site with a score gets an entry that says so. Trends begin at that entry, and the earlier figures stay in the history as they were given. ([`packages/db/src/store.ts`](packages/db/src/store.ts), [`packages/db/src/views.ts`](packages/db/src/views.ts))
- **A number that leads to its pages.** From the score a reader can go to the checks that failed, passed, wait or were settled by a person, then to the page and the element, and to how it is corrected. ([`apps/web/app/pages/sites/[id]/engines.vue`](apps/web/app/pages/sites/%5Bid%5D/engines.vue), [`packages/db/src/help.ts`](packages/db/src/help.ts))
- **Human decisions carry a name and a date.** A verdict or a false positive is kept with who gave it and when. A false positive also needs a written reason. A pass for many covers the items that were on the screen, and is withdrawn when a later completed scan contradicts it. ([`packages/db/src/shown.ts`](packages/db/src/shown.ts), [`packages/db/src/focus-pass.ts`](packages/db/src/focus-pass.ts))
- **Known misses are published.** The software is run against pages with planted defects and against the W3C's test cases. The results include the defects it does not find. ([`rule-map/traps.json`](rule-map/traps.json), [`rule-map/proof.json`](rule-map/proof.json))

What a score does not show. Automated tests address only part of WCAG 2.1 Levels A and AA. A score of 100 means that no automated test failed and that no question raised by them is open; it does not mean that a site has no barriers, that it conforms to WCAG, or that it satisfies any law. Evaluation by a person, including with assistive technology, remains necessary.

**What this audit found**

No critical findings; one high, seven medium, eight low and three informational. Fifteen are fixed, one is mitigated and three are accepted. The high finding was found and fixed before the version was released. Nobody got past a sign-in, a role or the list of what is public. Not covered: the live server, the building and limits of the containers, a real update being undone, the web server in front of the app, a disk that is full, scans of real websites, and browsers other than the one used.

**Overall security assessment, for managers and auditors**

This audit concerned the figures themselves more than access to them. Its most serious finding would have let a change in the method pass for a change in a website, which is the kind of error that costs a measuring instrument its credibility. It was found before release and corrected. The other findings of weight had the same character: two numbers that should have agreed and did not, or a decision that covered more than the person had seen. No way into the app was found, and nobody could read what they had not been given. The app is in sound condition for its purpose, a private monitor for a small number of known users. The risks that remain lie mainly in how it is run: sign-in has no second step, backups stay on the same server, one person maintains the code, and no outside party has tested it.

*What is especially strong or unusual*

- **One place that decides how a check counts.** Every screen, download and public figure asks the same code whether a check passed, failed or waits. That is why the random test could compare them all. ([`packages/db/src/count.ts`](packages/db/src/count.ts))
- **A ledger that admits no quiet correction.** Each entry is sealed with the one before it, and the seals are also noted in a database the scanner cannot open. This version added to new entries and left the old ones untouched. ([`packages/db/src/ledger.ts`](packages/db/src/ledger.ts), [`packages/db/src/auth.ts`](packages/db/src/auth.ts))
- **A pass is not permanent.** A pass given on a measurement or on how an element is built falls when a completed scan no longer supports it, and the item says who had given it. ([`packages/db/src/store.ts`](packages/db/src/store.ts), [`packages/db/src/focus-pass.ts`](packages/db/src/focus-pass.ts))
- **A health answer that tells an outage from a warning.** An outside monitor learns in one word whether scores can be read, and by name what else needs attention. The answer holds nothing about any site. ([`apps/web/server/routes/health.ts`](apps/web/server/routes/health.ts), [`apps/web/server/utils/verdict.ts`](apps/web/server/utils/verdict.ts))
- **An update that can go back.** The update command takes a backup first, waits for the new version to answer, and otherwise starts the earlier one again. ([`rebuild.sh`](rebuild.sh))
- **Little within reach of a hostile page.** The part that opens websites holds no keys, cannot read the accounts, and reaches the internet only through a proxy that refuses internal addresses. ([`deploy/compose.base.yml`](deploy/compose.base.yml), [`apps/egress-proxy/src/proxy.ts`](apps/egress-proxy/src/proxy.ts))
- **Lists that cannot grow without anyone noticing.** Tests name the exact fields of each public answer, so an addition fails the tests until it is approved. ([`apps/web/test/access.test.ts`](apps/web/test/access.test.ts), [`apps/worker/test/views.test.ts`](apps/worker/test/views.test.ts))

*Questions a careful reader asks*

- **The scores fell with this version. Did the websites get worse?** No. The method changed on December 27, 2026: checks that wait for a person now count as not yet passed, where they had been left out. The findings and failures are the same. Figures from before and after that day cannot be compared, and each site's history says so at that point.
- **Can a person raise a score by passing everything?** A person with the right to edit a site can judge its open questions, and a wrong pass raises the score. A pass cannot turn a failed check into a passed one. Each is kept under a name with the time, can be listed, and can be taken back. The app cannot establish that the person looked carefully; a sample of the verdicts can be checked by someone else.
- **Why believe an audit that the project made of itself?** Only as far as it can be checked. The findings, including the high one, are published with the code that corrects them and the tests that now guard it. It is no substitute for an independent audit, and none has been made.
- **What happens if the server fails?** An outside monitor can notice it by the health address. The nightly backups are on the same server, so the loss of the server itself is covered only by the hosting provider's own backups.
- **Is anything about a site public that should not be?** The public summary is off until an admin turns it on, and shows only the chosen sites. It gives no page with a problem and no list of failures. As finding 16 says, the number of waiting checks can be calculated from what it does give.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **A second step at sign-in** | An email address and a password, with a lock after repeated failures. | Add two-step sign-in or the organization's single sign-on, superadmins first. |
| **Backups in a second place** | Nightly copies on the same server, and the hosting provider's own backups of it. | Send each nightly copy to storage elsewhere. |
| **A sample of passes, looked at by someone else** | One person can judge every question of a site. | Offer a second look at a random sample of passes, with the result on record. |
| **Very long lists of questions** | Needs review reads every waiting item of a site to group them. With 40,000 it takes about half a second. | Group them when they are stored, if a site ever has many more. |
| **Closed parts of a page** | Finding 14 of the sixth audit is still open: a closed part of a page is not tested, and the score does not say so. | Refer such a page to a person, so that it counts as not yet passed. |
| **The update command, tried in full** | Its return to the earlier version was read and not carried out in this audit. | Rehearse a failed update on a test server. |
| **A second maintainer, and an outside test** | One maintainer, and eight audits by the project itself. | Name a stand-in, and commission an independent penetration test before wider use. |

- **Audited:** commit `b19e2c6`; fixes in `b0f270b`, committed December 27, 2026 at 15:37 UTC
- **Scope:** Everything new in 1.0.44 and 1.0.45: the formula that counts waiting checks as not yet passed, the passes for many items at once, the health address, the Status page, and the bar at the end of every screen. Two halves, worked separately: the scores and their record, and the web app.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, against a copy of the built app and invented databases, among them 2,450 random states of a site in which every screen's figures were compared. No request was sent to a running instance. Blue team: each finding was checked against the code. Tests were written for the faults in the scores and passes, failed on the old code and pass on the new. The red team's own attempts were then repeated on the fixed app. That repeat, the new tests and an automated review of the fixes found further faults of the same kinds, which were fixed too.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | High | **A change of the rule could look like a change of a site.** Version 1.0.45 changes how the score is worked out, and marks that step in each site's history so that it is not read as the site getting worse. The mark was missing in three cases: when a scan was running while the new version started, when a person judged something before the mark was written, and when a site's newest score was the same under both rules but its earlier ones were not. The trend and the public summary could then have shown a fall or a rise that no site had made. This was found before release, and no published figure was affected. | The step is now written before any scan or decision is counted, for every site with a score, also when the number is the same. | Fixed |
| 02 | Medium | **A pass for many could cover items the person had not seen.** Three buttons in Needs review pass many items at once. If a scan added items after the page was opened, the pass covered those too. For groups only the number of items was compared, so a group with as many, but other, items was accepted. | The page now sends back which items it showed and what the verdict rests on. If either has changed, the pass is refused and the page asks to be loaded again. The comparison and the pass are one step, so that a scan cannot come between them. | Fixed |
| 03 | Medium | **A group pass stood although a later scan spoke against it.** A group of elements built the same way can be passed together, on what was seen of others like them. If a later scan saw one of that build with no visible keyboard focus, the pass on the rest stood. | The pass remembers what had been seen when it was given. If a later scan sees more elements of that build change less than clearly, the whole group is asked about again. | Fixed |
| 04 | Medium | **A scan that was still running could move a score.** A pass given to many falls when a scan finds something that speaks against it. It fell at once, while the scan was running, so the score changed with no entry in the history or the ledger, even if the scan was then cancelled. This fault was older than the changes under audit. | What a scan speaks against is only marked while it runs, and is opened again when the scan completes, together with its score. A cancelled scan changes nothing, and a later one compares the element with how it was when it was passed. | Fixed |
| 05 | Medium | **The number that waits did not match the list behind it.** A check that no engine could decide, and that a person has judged a pass, no longer waits. The list behind the number, the success criteria table and the counts by level still included such checks. | They are counted apart everywhere, as settled by a person, with a list of their own. In a test of 2,450 random states every screen gave the same counts. | Fixed |
| 06 | Medium | **A score could not be worked out again from its ledger entry.** The ledger entry held the checks passed and failed and the results under review, but not how many checks waited, which the new formula needs, nor always the version of the formula. | New entries also hold the number that waited, what held the score below 100, and the version of the formula. Earlier entries are unchanged, as the ledger requires. | Fixed |
| 07 | Medium | **Backups that could not be read were reported as an outage.** If the folder of the nightly backups could not be read, the health address said that the database was down. An update installed at such a moment would have been undone for no reason. | Backups are now looked at apart from the databases. A folder that cannot be read makes the whole "degraded" and names the backup. | Fixed |
| 08 | Medium | **A hostile page could make Needs review too large to open.** The new groups were sent to the screen without a limit, each with the full HTML of one element. A page built so that each link is a group of its own could have used up the memory the app is allowed. | At most 50 groups are sent at a time, the largest first, each with a shortened piece of HTML. With 40,000 such elements the screen opened in half a second, and eight at once stayed within the limit. The app still reads every waiting item to form the groups. | Mitigated |
| 09 | Low | **Backups that had never worked were not reported.** The health address and the public Status page called an installation sound if no backup had ever succeeded, even when every try had failed. | Failed tries with no backup to show for them now make the whole "degraded". | Fixed |
| 10 | Low | **The Status page left things out without saying so.** Its list of scans stopped at 50 with no notice, and "pages read" included pages that were tried and could not be read. Sites added with the command-line tool are not in the list of sites added. | The list says how many there are and puts running scans first. "Pages read" counts only pages that both engines tested, on every screen that uses the words. The page says that sites added with the command-line tool are not listed. | Fixed |
| 11 | Low | **One damaged line in the audit log hid other screens.** If the details of one line could not be read, the Status page of an admin reported an outage and the Audit log screen failed. | Such a line is shown as unreadable, and the rest as they are. | Fixed |
| 12 | Low | **An item that was asked again did not say who had passed it.** When a scan opened an item again, the name and the date of the earlier pass were removed from it. The audit log still held that a pass for many had been given. | The item now says who had passed it, when, and which scan opened it. | Fixed |
| 13 | Low | **A repair could be promised more points than it brings.** The points shown for fixing an issue could add up to 100 while a page was unread or a check had not finished. The score itself stops at 99.9 then. | The promise follows the same rule as the score. | Fixed |
| 14 | Low | **Some words described the old formula.** Several screens said that waiting results were "not counted" or "kept out of the score". They now lower it. | The words were corrected on the screens, in the downloads and in the guides. The assessments of earlier audits describe the formula of their day and are left as written. | Fixed |
| 15 | Low | **A change of the formula was named as a cause of new failures.** In the first scan after the update, a new failure would have been labelled as coming from an update of the engines, although the formula makes no failures. | Only a change of the engines or the rule map gives that label now. | Fixed |
| 16 | Low | **The number that waits can be worked out from the public summary.** The public summary states that waiting tests lower a score and does not print how many there are. From the score, the tests passed and the tests failed, a reader can calculate it. | Accepted. The number names no page and no problem, and a figure that can be checked by its reader is worth more than the omission. For pages chosen for Proof the number is given. | Accepted |
| 17 | Informational | **The health address asked the database too little.** It checked that the databases answered, and not that their tables could be read. A scanner whose clock was far ahead would have counted as working for as long. | It now reads from the tables that sign-in, the list of sites and the scores use. A report from the future counts as no report. | Fixed |
| 18 | Informational | **A cancelled scan can leave a question beside a 100.** A question found by a scan that was then cancelled is listed under Needs review, while the score is still that of the last completed scan. A site can so show 100 and one question at the same time. | Accepted. Hiding the question could lose it. The next completed scan that reads the page counts it. | Accepted |
| 19 | Informational | **The sign-in page holds the exact version of the code.** The commit from which the app was built, and its time, can be read in the source of the sign-in page. | Accepted. The code is public and the version was already shown. Protection does not rest on hiding it. | Accepted |

**What was attacked and held:**

- The score was the same on every screen that shows it, in 2,450 random states of a site.
- No site or page showed 100 with a failed or waiting check, an unread page or an unfinished check.
- Entries already in the ledger were unchanged by the update, and the chain verified.
- A pass for many never replaced a verdict that a person had given, and never reached another site.
- A viewer, an editor of another site, a request from another website and a request without its token were each refused.
- No verdict turned a failed check into a passed one.
- The names of sites added and deleted, and the details of the server, were given to admins only.
- The health address named no site, path, size or error, and answered HEAD as well as GET.
- About 7,500 health requests a second left others waiting about 6 thousandths of a second.
- Text placed in the version details could not run as a script on any screen.

</details>

<details>
<summary><strong>December 26, 2026: Seventh red team and blue team audit</strong> (0 critical, 0 high, 5 medium, 6 low, 4 informational; 0 open)</summary>

**Summary of this audit.** 15 findings: 10 fixed, 4 mitigated (05, 07, 08, 10), 1 accepted (15), 0 still open.

**What was found** The audit concerned two new kinds of evidence: permanent notes about who was told of a problem, and reports shared by link. It found no way past a sign-in or a role. It did find that the evidence could be wrong. A note could appear under a different problem, could be signed with a colleague’s name, because people can change their own, and could be left out by a restore without a word. Moving text on a page could uncover an address or a number in a stored picture. One account could fill the disk with notes.

**What was fixed** A note is now tied to what the problem is and to the address of its page. The writer’s email address, which they cannot change, stands beside the name wherever a note is shown. A restore does not run while the app is in use, unless it is forced, and it says so when the two records of notes differ. What moves on a page is stopped before anything is covered, and no picture is kept if something may still have moved. Two reports now check the kind of address in every link.

**What was accepted, reduced or left open** Four findings are reduced and not removed. The rate at which notes can be added is limited, but the notes report slows as the record grows. The removal of the newest notes is noticed unless someone who controls the server also alters the audit log. A scanner that had been taken over could still hide a site’s notes, and the report now says how many are not shown. Shared reports are limited in how many are made at once, not in size. Accepted: a shared link may stand in the web server’s own log.

**How the app was protected on that date** The new record of notes was built so that nothing in the app can alter or delete an entry, and the database itself refused each attempt. A shared link opened its own report and nothing more, and stopped when it was turned off. No finding was critical or high. Four were reduced and not removed, chiefly because someone who controls the whole server can still interfere with what is on it.

**What could honestly be recorded about the websites on that date** A score of 99.9 on this date meant that no more could be claimed: something was still to be settled, and the score did not say how much. Checks that waited were counted apart and left out of the calculation, so the number that waited has to be recorded beside the score. A note showed what its writer entered and when. It did not show that a message had been received or that its content was right.

**What the project considers unusual** A note cannot be edited or deleted by anyone through the app, its author and the superadmins included, and each note is sealed with the one before it. The seal also stands in the audit log, so the two records check each other.

**Since then:** Since version 1.0.45 the app has a health address made for an outside monitor. Since version 1.0.46 an encrypted copy of the backups goes to a separate storage service each week.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick keeps a dated, inspectable record of how the pages of a website perform in automated accessibility tests against the Web Content Accessibility Guidelines (WCAG) 2.1, Levels A and AA. It is intended for organizations that must show what was tested, what failed, what was done about it and what remains. The figures it reports can be traced to individual pages, and the rules that produce them are published with the source code, so that a reader who doubts a figure can examine how it was reached.

- **Each failure leads to its evidence.** A reported failure names the page, the element, the WCAG requirement and the engine that reported it, and states how such a failure is corrected. Where the element could be shown, it is outlined in a picture of the page. ([`packages/db/src/views.ts`](packages/db/src/views.ts), [`packages/scan-core/src/scan.ts`](packages/scan-core/src/scan.ts))
- **The method does not depend on a single test supplier.** Two engines from separate publishers test each page, and a failure found by either is counted, with published exceptions. A third engine is a cross-check that cannot make a test pass or fail. What it alone reports about Level A or AA is referred to a person. ([`packages/scan-core/src/merge.ts`](packages/scan-core/src/merge.ts), [`packages/scan-core/src/cross-check.ts`](packages/scan-core/src/cross-check.ts), [`rule-map/exceptions.json`](rule-map/exceptions.json))
- **Uncertain results are kept apart.** A test that the engines could not decide is counted neither as passed nor as failed until a person has judged it. While such a question about Level A or AA is open, the score cannot exceed 99.9. ([`packages/db/src/count.ts`](packages/db/src/count.ts), [`packages/db/src/standard.ts`](packages/db/src/standard.ts))
- **What others were told is on record.** Where a problem can be corrected only by an outside party, a user can record who was told, when it was recorded and what was answered. The app provides no means of changing or deleting such a note. The time is set by the server, and the writer's account address is kept with the note. ([`packages/db/src/notes.ts`](packages/db/src/notes.ts), [`packages/db/migrations-auth/0007_notes.sql`](packages/db/migrations-auth/0007_notes.sql))
- **Changes to the measure are explained.** The versions of the testing engines are recorded with each scan. A release whose results differ on the project's fixed set of test pages does not pass its own checks until the reason has been written down. ([`corpus/gates.ts`](corpus/gates.ts), [`corpus/ledger/log.md`](corpus/ledger/log.md))
- **The error rate of the tests is published.** The software is run against the W3C's published test cases and against pages with known defects. The defects it does not detect are listed with those it does. ([`rule-map/proof.json`](rule-map/proof.json), [`rule-map/traps.json`](rule-map/traps.json))

What a score does not show. Automated tests cover part of WCAG 2.1 Levels A and AA; the remainder requires evaluation by a person, including with assistive technology. A score describes the results of specified tests on the pages that could be read, at the times recorded. It does not establish that a website conforms to WCAG or that it satisfies any law, and it is not legal advice.

**What this audit found**

No critical or high findings; five medium, six low and four informational. Ten are fixed, four are mitigated and one, informational, is accepted. Nobody got past a sign-in, a role, the list of what is public or the limits of a shared link. Not covered: the live server, the containers, the proxy the scanner goes out through and the web server in front of them; printing on paper; damaged image files; email; the readings from Voicecap; and a long flood of requests.

**Overall security assessment, for managers and auditors**

This audit found no way into the app and no way to read what a person was not given. Its five medium findings concern the reliability of two kinds of evidence: the notes and the pictures. Three were weaknesses in how notes were attributed, matched or restored, one allowed notes to fill the disk, and one could leave an address readable in a picture. Four of the five are fixed, and the disk is protected by a limit. For its purpose, a private monitor of public websites used by a small number of known people, a11yblick is in sound condition. The largest remaining risks are outside this code: sign-in has no second step, copies of the backups are not sent elsewhere automatically, and one person maintains it.

*What is especially strong or unusual*

- **Two databases, so that one break-in is not two.** Accounts, notes, shared links and the ledger's checkpoints are in a database that the scanner cannot open. In this audit, an attacker assumed to control the scanner could affect which notes a screen showed, but could not alter or remove one. ([`deploy/compose.base.yml`](deploy/compose.base.yml), [`packages/db/src/auth.ts`](packages/db/src/auth.ts))
- **Notes that the database itself protects.** The refusal to change or delete a note is a rule of the database, and not only of the screens. Each note is also sealed with the one before it. ([`packages/db/migrations-auth/0007_notes.sql`](packages/db/migrations-auth/0007_notes.sql), [`packages/db/src/notes.ts`](packages/db/src/notes.ts))
- **Shared links that give little away.** A link is a random value of 256 bits, of which the app keeps only a hash. It opens one report on one site and can be turned off at once. The fields it returns are listed in a test, so that a new one cannot be added unnoticed. ([`apps/web/server/utils/shared.ts`](apps/web/server/utils/shared.ts), [`apps/web/test/access.test.ts`](apps/web/test/access.test.ts))
- **If in doubt, no picture.** When the app cannot establish that private parts of a page are covered, it keeps no picture. The page is still tested and scored. ([`packages/scan-core/src/scan.ts`](packages/scan-core/src/scan.ts), [`packages/scan-core/src/page-agent.js`](packages/scan-core/src/page-agent.js))
- **One gate for every request.** Each request passes the same check of session, origin and role before any screen or answer is prepared. An address that is not on the short list of open ones is refused without a session. ([`apps/web/server/middleware/01.gate.ts`](apps/web/server/middleware/01.gate.ts))
- **A guarded way out to the internet.** The scanner reaches websites only through a small proxy that refuses private and internal addresses. ([`apps/egress-proxy/src/proxy.ts`](apps/egress-proxy/src/proxy.ts), [`packages/net-policy/src/index.ts`](packages/net-policy/src/index.ts))
- **Findings become tests.** The tests written for past findings run before each release, so a fault that was corrected is caught if it returns. ([`packages/scan-core/test/hostile-picture.test.ts`](packages/scan-core/test/hostile-picture.test.ts), [`packages/cli/test/ops.test.ts`](packages/cli/test/ops.test.ts))

*Questions a careful reader asks*

- **Can the notes be relied on as a record of what was said?** They show that a named account recorded certain words at a certain time, and that the words have not been changed through the app since. They do not prove that a message was sent or received: the original email is the evidence of that and should be kept. Someone with full control of the server could rewrite the record, which only a copy held elsewhere would show.
- **Can a shared link reach the wrong person?** Yes. A link opens for whoever holds it, and it can be forwarded. It shows one report about pages of a website, with form contents, email addresses and phone numbers covered where they are recognised. Every working link is listed with who made it, and can be turned off.
- **The project audits itself. What is that worth?** It finds faults, as this audit did, and publishes them with what was done. It is not independent. An outside penetration test has not been carried out.
- **Does the organization depend on one person?** For changes to the software, at present yes. The app runs without daily attention, its source is open, and there is a written guide for a stand-in, but no stand-in has been named.
- **Could personal data be stored by accident?** It is possible. Email addresses and phone numbers are recognised by pattern, and text inside a photograph is not covered, so what a public page shows there can be kept in its picture. Finding 01 was a fault of this kind.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **A second step at sign-in** | An email address and a password, with a lock after repeated failures. | Add two-step sign-in or the organization's single sign-on, first for superadmins. |
| **A copy of the records elsewhere** | Nightly backups are kept on the same server. The latest seal of the notes and of the ledger can be written down by hand. | Send backups to a second place automatically. That would also settle most questions about tampering. |
| **Older pictures** | Pictures taken before this version may have the fault in finding 01. Each is replaced when its page is next scanned. | Run a full scan of every site after the update. |
| **Links made by people who have left** | A shared link goes on working when its maker's account is disabled, because its readers still need it. It ends after a year. | Look through a person's links when their account is closed. |
| **A growing record of notes** | Every note is read and checked each time a site's report is opened. | Check only what is new, once there are many thousands. |
| **Closed parts of a page** | Finding 14 of the sixth audit is still open: a closed part of a page is not tested, and the score does not say so. | Refer such a page to a person, so that it stops at 99.9. |
| **Someone to notice an outage** | The status page is on the same server as the app. | Have an outside service ask the health address. |
| **A second maintainer, and an outside test** | One maintainer, and seven audits by the project itself. | Name a stand-in, and commission an independent penetration test before wider use. |

- **Audited:** commit `e137d88`; fixes in `8b0c223`, committed December 27, 2026 at 00:09 UTC
- **Scope:** Everything added since the sixth audit, chiefly the reports that can be shared by link, the permanent notes, the speed changes in 1.0.41, and the pictures of pages; and the sign-in, the roles and the public pages around them. Two halves, worked separately.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, against a copy of the built app, invented databases and small hostile pages. No request was sent to a running instance. Blue team: each finding was checked against the code. For most of them a test was written that failed on the old code and passes on the new. The red team's own picture attacks were run again on the fixed scanner and uncovered nothing. Automated reviews of the fixes then found gaps in those for findings 07 and 10, which were closed, each with a test.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **Moving text could be uncovered in a stored picture.** Before a picture of a page is taken, form fields, email addresses and phone numbers are covered where they stand. The program that takes the picture then stops everything that moves, which can shift it. An address in moving text could so stand beside its cover, and be readable in the picture. | Everything that moves is now stopped first and covered afterwards. If something could still be moving once the picture is taken, and the page has anything to cover, no picture is kept. Pictures taken before this version stay as they are until their page is scanned again. | Fixed |
| 02 | Medium | **A note could be shown under a different problem.** A note was tied to a problem or a page by its number. After an older backup is restored, a number can be given to something else, and the note would then have been shown there. | A note is now tied to what the problem is and to the address of the page. An older note is shown only where the kind of problem and the date it was found match too. | Fixed |
| 03 | Medium | **A restore could leave notes out without saying so.** Notes written since a backup are carried over when it is restored. If the two records had gone different ways, or there was no database to read notes from, some could be left behind with no message. | The two records are compared at every note they share. If they differ, or if there was nothing to read, the restore says so and names the file to keep. | Fixed |
| 04 | Medium | **A note could be signed with someone else's name.** People can change their own name in the app. Someone could take a colleague's name, write a permanent note, and change it back. The database and the downloaded file held the writer's address, but the screen and the report showed only the name. | The writer's address, which they cannot change, now stands beside the name wherever a note is shown. | Fixed |
| 05 | Medium | **One account could fill the disk with notes.** Notes cannot be deleted, and there was no limit on how fast they were added. In the test, one account wrote 5,356 long notes in 12 seconds, about 971 megabytes. The report on them then held up the app for some seconds. | One account can add 120 notes in an hour and 500 in 24 hours. The report still reads every note each time it is opened, so it will slow as the record grows. | Mitigated |
| 06 | Low | **A box that was cut off could count as hiding what is behind it.** Where a box in front of a page hides a form field or an address, no cover is drawn over the box. A box that the page had cut off with an old style rule, or that faded, was still taken to hide what was behind it. | A box that is cut off no longer counts, and every kind of box is tested at 81 points. | Fixed |
| 07 | Low | **The removal of the newest notes was not noticed.** Each note is sealed with the one before it, so a change or a gap in the middle shows. Notes taken off the end did not show, nor did the removal of the database rules that refuse changes. Both need direct access to the database file. | The check now compares the notes with the audit log, where the seal of each note is also written, and looks for the rules themselves. After a restore, notes that were changed or missing before it are still reported. Someone who controls the server and alters both records could still hide it; a copy kept elsewhere would show that. | Mitigated |
| 08 | Low | **A scanner that was taken over could hide a site's notes.** A site's notes are shown from the day the site was added. That day is kept in the database the scanner can write, so a scanner under someone else's control could move it and make the notes disappear from the site's screens. The notes themselves were out of its reach. | The site's report now says how many notes carry the site's number or address and are not shown. An admin can download every note. | Mitigated |
| 09 | Low | **A restore could run while the app was in use.** The restore checked that the scanner had stopped, but not the app. A note written during a restore would have been lost. | The restore refuses to run while anything has the accounts database open, unless it is forced. | Fixed |
| 10 | Low | **A shared report could be opened without limit.** Anyone with a link could ask for the report many times at once. For an invented report of 5,000 pages each answer was about 15 megabytes, and five at a time used nearly all the memory the app is allowed. The app did not stop. | For each link, two are put together at a time, twenty wait, and the rest are asked to come back. An answer that has not been read to its end after two minutes is cut off. The size of a report is not limited. | Mitigated |
| 11 | Low | **A note could read differently from what is stored.** Certain unseen characters turn the direction of text. With them, a note could show its words in another order than the one stored. | These characters are left out when a note is written, and the note is then sealed. | Fixed |
| 12 | Informational | **The scanner could press the wrong button.** A site's settings can name a button that closes a box in front of the page. If another dialog on the page had a button of the same name, that one could be pressed. | Only a button in a box that is in front of the page is pressed. | Fixed |
| 13 | Informational | **A page with many boxes made its picture slow.** With 200 phone numbers behind 40 boxes, working out what hides what took about 42 seconds. | The number of places to cover is checked first, and with more than five boxes everything is covered. | Fixed |
| 14 | Informational | **Two reports did not check the kind of address in a link.** Page addresses in the shared reports were made into links without the check used elsewhere in the app. Browsers would have refused to run a harmful one, and the scanner stores only web addresses. | The same check is used in both reports. | Fixed |
| 15 | Informational | **A shared link may be written in the web server's log.** The app keeps only a hash of a shared link. The web server in front of it may write the address of each request to its own log, and the link is in that address. | Accepted. Whoever can read that log controls the server, and can read the results directly. A link gives one report, ends after a year, and can be turned off at any time. | Accepted |

**What was attacked and held:**

- No page or answer meant for one role or site was given to another.
- A shared link gave its own report and the pictures in it, and nothing else: no score, note, name or other site.
- A link that had been turned off or had run out opened nothing.
- The app has no way to change or delete a note, and the database refused every attempt that left its rules in place.
- A date, a name or a number sent along with a note was ignored.
- Text from a scanned page could not run as a script on any screen.
- Requests made from another website on behalf of someone signed in were refused.
- No note, email address or shared link could be read from the public pages.
- The faster code in 1.0.41 gave the same results as the code before it on thousands of invented cases.
- No package that the app runs on had a known security advisory.

</details>

<details>
<summary><strong>December 25, 2026: Sixth red team and blue team audit</strong> (0 critical, 2 high, 8 medium, 6 low, 3 informational; 0 open)</summary>

**Summary of this audit.** 19 findings: 14 fixed, 2 mitigated (01, 17), 3 accepted (15, 16, 19), 0 still open.

**What was found** This audit had two high findings. A small page could end the scanner’s process through the picture taken of it, and an update could have started the app without its protections; one of the two was in a version not yet released. The findings of medium weight fell into two groups. In the first, a score could be wrong: an unfinished check could still give 100, a scan that never finished could move a score, and a person’s verdict on an image could disappear. In the second, pictures on the public Proof page could be costly to ask for, or stay public after the page was withdrawn.

**What was fixed** An update cannot start without its protections. 100 is refused while any check is unfinished, and only a completed scan moves a score. Verdicts on images are kept. A picture leaves the public page with the page it belongs to. An editor can no longer push a site’s earlier scores out of its public history, or make the ledger grow without limit.

**What was accepted, reduced or left open** Finding 14 is still open: a closed part of a page, which neither engine can enter, is not tested, and the score does not say so. The high finding about pictures is reduced and not removed, because one part of a page’s size cannot be measured from outside it. Three were accepted, the most important being that an update trusts the service that hosts the code. Reviewers’ email addresses still stand in some ledger entries, on purpose.

**How the app was protected on that date** The design limited what the findings could lead to. The part that opens unknown websites holds no keys and cannot read the accounts, so the two high findings threatened its availability and the safety of an update, not anybody’s data. One was fixed and the other reduced before the audit closed. Nobody got past the sign-in, its lock or a role, and an altered entry in the record of scores was reported each time.

**What could honestly be recorded about the websites on that date** Up to this audit, 100 meant that the engines had reported no failure. It could stand beside questions that nobody had answered, and in some cases beside a check that had not finished. From version 1.0.31, 100 is withheld in both cases. A 100 from before that version should be recorded as “no failure reported by automated tests”, and as nothing more.

**What the project considers unusual** The app holds back its best result: 100 is shown only when nothing is unread, unfinished or undecided. It also publishes a fault it has not repaired, with its number, in this record.

**Since then:** The open finding, number 14, was fixed in version 1.0.52: a closed part of a page is put to a person, and the check counts as not yet passed until then. A health address made for an outside monitor came with version 1.0.45, and a weekly encrypted copy of the backups in a separate storage service with version 1.0.46.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

**Purpose, evidence and limits of the score**

a11yblick measures how far the pages of a website pass automated tests for the Web Content Accessibility Guidelines (WCAG) 2.1, Levels A and AA, and reports the result as one score. It is designed so that the score can be examined by someone who does not rely on the statements of its developer. The source code, the testing rules, the results of the software's own accuracy tests and the findings of its security audits are public. The records behind each score are kept by the organization that runs it.

- **Two independent methods of testing.** Two testing engines, published by separate organizations, examine every page. A failure reported by either engine is counted, subject to exceptions that are listed in the public source with the reason for each. A third engine is used as a cross-check. It cannot change a test to passed or failed, and anything that it alone reports about Level A or AA is referred to a person. ([`packages/scan-core/src/merge.ts`](packages/scan-core/src/merge.ts), [`rule-map/exceptions.json`](rule-map/exceptions.json), [`rule-map/trust.json`](rule-map/trust.json), [`packages/scan-core/src/cross-check.ts`](packages/scan-core/src/cross-check.ts))
- **Accuracy measured against known answers.** Before release, each version is tested on the test cases published by the World Wide Web Consortium (W3C) and on pages containing known defects. Results that the engines missed or reported in error are published with those they reported correctly. A change in the recorded results of these tests must be explained in writing before the release checks will pass. ([`corpus/gates.ts`](corpus/gates.ts), [`corpus/ledger/log.md`](corpus/ledger/log.md), [`rule-map/proof.json`](rule-map/proof.json))
- **A record that can be examined later.** For each page scanned, the result, the date and the versions of the testing engines are entered in a ledger. By default, entries are kept for seven years. Each entry is cryptographically linked to the entry before it, so that an alteration can be detected on verification. An administrator can export the ledger for independent review. A person with full control of the server could replace both the ledger and its checkpoints; a copy held elsewhere would reveal this. ([`packages/db/src/ledger.ts`](packages/db/src/ledger.ts), [`a11yblick.config.ts`](a11yblick.config.ts))
- **Results are not overstated.** A page that could not be read is recorded as not read, and no result is inferred for it. If an earlier scan read the page, the earlier result remains in the score until the page is read again. A failure is recorded as fixed only when a later scan has read the page, using the same tests, and the failure is no longer present. A score of 100 is shown only when no counted test failed, every page in scope has been read by a completed scan, and no reported Level A or AA question remains unresolved. ([`packages/db/src/store.ts`](packages/db/src/store.ts), [`packages/db/src/standard.ts`](packages/db/src/standard.ts))
- **Human decisions are attributed.** A result that the engines cannot determine is counted neither as passed nor as failed, and is referred to a person. The decision is recorded with the reviewer's identity and the date. A reviewer may reject a reported failure as incorrect only by giving a written reason. If every failure behind a test is rejected, that test is counted as passed, and the number of such decisions is shown with the score to signed-in users. ([`packages/db/src/store.ts`](packages/db/src/store.ts), [`packages/db/src/views.ts`](packages/db/src/views.ts))
- **Custody of the records.** The software and its records are held on a server chosen by the organization that runs it. The software sends no usage data to its developer and no findings to an artificial intelligence service. If email is turned on, messages such as alerts pass through an outside mail service. The software is provided under an open-source license, without a subscription, so access to the records does not depend on a contract with a supplier. ([`deploy/compose.base.yml`](deploy/compose.base.yml), [`apps/web/server/utils/mail.ts`](apps/web/server/utils/mail.ts), [`docs/if-the-maintainer-is-unavailable.md`](docs/if-the-maintainer-is-unavailable.md))

Limits of the score. Automated tests can evaluate only part of WCAG 2.1 Levels A and AA. a11yblick identifies the requirements that must be evaluated by a person. A score is evidence of the results of specified tests, on specified pages, on a specified date. It is not a determination that a website conforms to WCAG or satisfies any law, and it is not legal advice.

**What this audit found**

Two high, eight medium, six low and three informational findings. Thirteen are fixed, two are mitigated, three are accepted, and one, low, is open. One of the two high findings was in a version that had not been released. Nobody got past a sign-in, a role or the list of what is public. Not covered: the live server, the containers and the web server in front of them, a real restore, email, the readings from Voicecap, the reading of sitemaps, and timing on the server's own system.

**Overall security assessment, for managers and auditors**

a11yblick is safe to run for its purpose: a private monitor of public websites, on one server, with a small number of known users. It holds no visitors' data and no personal records beyond its users' names, email addresses and activity. The part that opens other people's websites is treated as hostile and holds no keys, and what the public can see is a short list that is tested field by field. Its main gaps are in who can sign in and in how it is looked after, not in its design: there is no second step at sign-in, and one person maintains it.

*What is especially strong or unusual*

- **The part that opens websites holds no secrets.** Pages from other websites run in a separate container, without passwords, keys or the accounts database. Someone who took it over could not sign in or read who the users are. ([`deploy/compose.base.yml`](deploy/compose.base.yml), [`packages/db/src/auth.ts`](packages/db/src/auth.ts))
- **One guarded way out.** The scanner has no direct connection to the internet. Everything goes through a small proxy that refuses private and internal addresses. The proxy uses no outside packages, so there is no supplier to trust for it. ([`apps/egress-proxy/src/proxy.ts`](apps/egress-proxy/src/proxy.ts), [`packages/net-policy/src/index.ts`](packages/net-policy/src/index.ts))
- **A score history that shows tampering.** Every score goes into a ledger where each entry is sealed with the one before it. Checkpoints are kept in a second database the scanner cannot open. A changed or missing entry shows when the ledger is verified. ([`packages/db/src/ledger.ts`](packages/db/src/ledger.ts), [`packages/db/migrations/0008_ledger.sql`](packages/db/migrations/0008_ledger.sql))
- **A database from elsewhere is not trusted.** The app compares the structure of its database with its own before it uses it, and refuses one with parts it did not make. ([`packages/db/src/open.ts`](packages/db/src/open.ts))
- **Personal data is removed before anything is stored.** Form contents, email addresses and phone numbers are masked in stored code and covered in pictures. Recognising them is by pattern, so a rare form can be missed. ([`packages/scan-core/src/redact.ts`](packages/scan-core/src/redact.ts), [`packages/scan-core/src/page-agent.js`](packages/scan-core/src/page-agent.js))
- **A page's answers are checked outside the page.** What comes back from a scanned page is held to limits of size and shape before it is used, so a page cannot flood or confuse the scanner that way. ([`packages/scan-core/src/answers.ts`](packages/scan-core/src/answers.ts), [`packages/scan-core/src/hand-over.ts`](packages/scan-core/src/hand-over.ts))
- **Backups are read back.** A backup is opened and checked after it is written. A restore signs everyone out and turns the public pages off until an admin turns them on. ([`packages/cli/src/ops.ts`](packages/cli/src/ops.ts))
- **Its own faults are published.** Every audit, with every finding and what was done, is on a public page and in the source. An automatic test refuses a release that leaves a critical or high finding open. ([`security/audits.json`](security/audits.json), [`packages/cli/test/audits.test.ts`](packages/cli/test/audits.test.ts))

*Questions a careful reader asks*

- **One person built this. What if they leave?** The source is open, under a licence that lets anyone run and change it. It uses one server and ordinary parts. A one-page guide says how to keep it running without reading code, and it keeps scanning by itself. Nobody else is yet named to take over, which is a real gap.
- **Nobody independent has tested its security.** That is so. These audits are the project's own work, by a red team and a blue team on the same side. They are published in full so that others can check them, but they do not replace an outside penetration test.
- **Could someone quietly improve a score?** Not through the app without a trace: a score comes from a scan, and a person's decision that changes it is recorded. Someone with full control of the server could rewrite both the ledger and its checkpoints. Only a copy kept elsewhere would show that.
- **What would a break-in expose?** Results about public websites, and the names, email addresses and activity of its users. Passwords are kept only as slow, salted hashes. The server's own files hold the settings, among them any email password.

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
| **A second step at sign-in** | Sign-in is by email and password, with a lock after wrong tries. There are no public accounts. | Add two-step sign-in or the organization's single sign-on. This is the largest gap. |
| **A second person** | One maintainer, with written guides for a stand-in. | Name a stand-in who can sign in to the server, and have them carry out a restore once. |
| **Backups on the same server** | A backup is made every night, on the server itself. Copying it elsewhere is done by hand. | Send a copy to another place automatically. The copy would also protect the ledger's evidence. |
| **Nothing outside watches it** | It has a status page and its own checks, which cannot report that the whole server is down. | Point an outside monitor at the health address. |
| **Data is not encrypted by the app** | The databases, pictures and backups are ordinary files on the server. | Use an encrypted disk, and encrypt backups before they leave the server. |
| **Signed releases and a list of parts** | Updates are started by hand and trust the code host. | Sign each release, check it before installing, and publish a list of the packages it contains. |
| **One process reads many pages** | Pages scanned at the same time share a process, so a page that stops it interrupts its neighbours. They are tried again. | Give each page a process of its own. |
| **Parts of a page no engine can see** | Finding 14: a closed part of a page is not tested, and the score does not say so. | List it for a person to check, so that such a page stops at 99.9. |
| **An outside test** | Six audits by the project itself. | Commission an independent penetration test before the app is relied on more widely. |

- **Audited:** commit `48471b8`; fixes in `587dabc`, committed December 25, 2026 at 15:35 UTC
- **Scope:** Everything added since the fifth audit, chiefly the rule that 100 means nothing is left to do, the W3C's exceptions, pages that change while they are tested, failures no longer reported, and the public pictures of real pages; and the scanner and the web app around them. Two halves, worked separately.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, against a copy of the built app and small hostile pages. No request was sent to a running instance. Blue team: a fix for each finding that is not marked accepted or open. Most of the fixes have a new test of their own, and all of the project's tests were run again. Two of the attack pages were run again against the fixed code. Automated reviews of the fixes then found gaps in those for findings 01, 11 and 12. Those that can be closed are closed, each with a test; finding 01 says what is left.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | High | **A small page could end the scanner's process.** The scanner asked the browser to describe a whole page in one answer. An answer longer than about 512 million characters cannot be handled by the scanner's own runtime and ends the process. A page of a few lines could cause that, by building large hidden parts or by holding thousands of phone numbers that each had to be covered in its picture. Pages being read beside it were lost with it, and after three such stops could be given up as if they were at fault. | Before the browser is asked, the scanner counts what the answer would hold: every node, its attributes and text, the addresses of frames, and style sheets. The page's scripts stand still meanwhile. A page over the limit is still scanned and scored, but has no picture. One part cannot be counted from outside, the style sheets of a closed part of a page, so a page made for the purpose may still stop the scanner. The scanner then starts again by itself, and the page is tried last, with nothing beside it, so no other page is lost or blamed. After three stops it is given up and shown as not read. | Mitigated |
| 02 | High | **An update could start without its protections.** At the start, the app does some work on its database before it switches on the rule that tells browsers which scripts may run. If the database was busy at that moment, the start-up work stopped there: the app ran, but its pages did not work, and some start-up jobs were never done. This was in a version that had not been released. | The protection is switched on first. Each start-up job stands alone and is tried again until it is done. Until then the health address says the app is not ready. | Fixed |
| 03 | Medium | **An unfinished check could still give 100.** Reading the text in large images, and the third engine's check, could break off, for example because a page changed itself while its picture was taken. The page then showed 100 although a check had not finished. | The images are read before any picture is taken. If images are left unread or the third engine gives no answer, the page and its site show 99.9 at most, with the reason, and the next scan tries again. | Fixed |
| 04 | Medium | **A person's verdict on an image could disappear.** When the images on a page were not all read, an image a person had already judged a failure was treated as gone. | A question about an image is closed only by a scan that read every large image on the page. | Fixed |
| 05 | Medium | **A scan that never finished could move a score.** What is left for a person to check was read from the live list, which a running scan changes. A scan that was cancelled halfway could leave a site at 100, or take it away from 100. | Each page's result now keeps its own list of what was open. The score reads the last completed scan. | Fixed |
| 06 | Medium | **A page could uncover its picture.** Email addresses, phone numbers and form contents are covered in grey before a page's picture is taken. The covers were checked before the picture, not after. A page could remove them, or move what was under them, in between. | The covers and everything under them are checked again after the picture is taken. If anything differs, the picture is thrown away. | Fixed |
| 07 | Medium | **Pictures on the public Proof page cost too much to ask for.** Anyone could ask for the picture of a real page on Proof, and each request made the app work out the whole Proof page. This was in a version that had not been released. | The app now asks one small question of the database for each request. | Fixed |
| 08 | Medium | **A page taken off Proof kept its public picture.** The picture of a page that was no longer scanned could still be asked for by its number. Found and fixed before the two halves of this audit began, in a version that had not been released. | A picture is served only while its page is on Proof. | Fixed |
| 09 | Medium | **An editor could push a site's past out of its public history.** The public history shows the newest 200 scores. Each verdict that changes a score adds one, so a script signed in as an editor could go back and forth until the real past was off the list. | The first score ever given always stays on the chart, scans and verdicts are counted apart, and there is a limit of 120 decisions a minute. | Fixed |
| 10 | Medium | **An editor could make the score ledger grow without limit.** Entries in the ledger are never deleted, and repeating the same decision wrote a new one each time. | Repeating a decision writes nothing. The limit of 120 a minute covers the rest. | Fixed |
| 11 | Low | **Many verdicts at once could slow the app.** Verdicts did not wait their turn as other heavy requests do. In the first fix, someone signed in who sent a request very slowly kept everybody else's waiting. | They wait their turn now, and a request is read in full before its turn is taken. | Fixed |
| 12 | Low | **One damaged ledger entry hid the others.** If one entry could not be read, the ledger screen and its download failed. | That entry is shown as unreadable, and the others as they are. The verification still reports it. | Fixed |
| 13 | Low | **An emptied list left no trace.** A failure on a broken list that was later emptied was deleted, not recorded as fixed. | It is deleted only when the list is the same as it was. Otherwise it is recorded as fixed. | Fixed |
| 14 | Low | **A page can hide a fault where neither engine looks.** The inside of a closed shadow root, a part of a page that its own scripts cannot reach, is tested by neither engine. Such a page can show 100 and nothing says that a part was not tested. | Not changed at the time of the audit. Fixed on December 27, 2026, in version 1.0.52: each such part is put to a person, and the check counts as not yet passed until that person has answered. The inside of a frame is not searched for such parts. | Fixed |
| 15 | Low | **Some changes a page makes to itself are not noticed.** A page that changes while it is tested is left out of the score. A change made only through a style sheet's script interface, or by attaching a shadow root, is not noticed. | The browser does not report such changes. The text left after a small change is now compared with the text before it, which closes one related gap. | Accepted |
| 16 | Low | **An update trusts the code host alone.** The update command installs what the project's page on GitHub offers. It does not check a signature, or that the tests passed. | None yet. An update is started by hand, by the maintainer, after the tests have passed. Signed releases are on the list below. | Accepted |
| 17 | Informational | **Reviewers' email addresses in the ledger.** Notes in the ledger named the person who gave a verdict, and an entry cannot be changed later. | Notes on new verdicts name nobody. Notes on false positives and on pages set aside still do, on purpose, so that a change to the score has a name to it. Only a signed-in admin can read them. | Mitigated |
| 18 | Informational | **The project's own rules did not list two public counts.** The public summary shows how many pages could not be read or were set aside. The rule that lists what is public did not name those counts. | The rule names them. | Fixed |
| 19 | Informational | **A picture can be replaced while it is being sent.** If a scan replaces a picture at the moment someone asks for it, that one request can fail. | None. Asking again gives the new picture. | Accepted |

**What was attacked and held:**

- Nobody got past the sign-in, its lock after wrong passwords, or a role.
- Requests made from another website on behalf of someone signed in were refused.
- No finding, page address or issue count could be read from the public pages, beyond the real pages a superadmin chose for Proof.
- A picture's file could not be swapped for a link to another file, a folder or a pipe.
- A site's text could not turn into a formula in a downloaded spreadsheet.
- The W3C's exceptions could not be used to hide a failure that is still on the page.
- An entry in the ledger could not be changed without the verification reporting it.
- No package in use had a known security advisory.

</details>

<details>
<summary><strong>December 24, 2026: Fifth red team and blue team audit</strong> (0 critical, 1 high, 5 medium, 3 low, 3 informational; 0 open)</summary>

**Summary of this audit.** 12 findings: 11 fixed, 0 mitigated, 1 accepted (12), 0 still open.

**What was found** The one high finding was a matter of time: a page of 45 KB could stop the scanner for more than a minute, because the search for email addresses and phone numbers slowed sharply on very long words. Four of the five medium findings were of the same family, where something small sent from outside cost the app a great deal of time or memory. The fifth was a gap in the check for a scan database that had been tampered with, which the audit before had introduced.

**What was fixed** The search for addresses and numbers now takes one pass whatever the text, and gave the same result as before on 60,000 random texts. What a page hands over is measured before it is accepted. Reports from the screen reader service are read by a separate process with a memory limit. The definition of every table in the scan database must be one the app itself makes; anything else is refused.

**What was accepted, reduced or left open** One informational point was accepted: who may see a one-page check is written where the scanner could change it. No finding is open. Not tested: the containers, the web server in front of them, the update script, and the ledger download under load.

**How the app was protected on that date** In every attempt made, nothing a hostile page did could change a score, a finding or the record of scores, even with a third engine newly added. Private addresses were refused by whatever route they were tried, and links for new accounts worked once. The weakness was availability: a small page could stop the scanner for over a minute. That high finding and the five medium ones were fixed.

**What could honestly be recorded about the websites on that date** The engines’ failures on this date can be recorded with confidence, since every attempt to falsify them failed. A 100 meant only that no failure had been reported. Images whose description was a file name had been counted as failures only since earlier the same day, so a score that fell then does not show that the website got worse.

**What the project considers unusual** A third testing engine is run only to question the first two. It can hold a score back and can never raise one. The gap in the earlier fix is recorded here as plainly as any other.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

One high finding: a small hostile page could stop the scanner for more than a minute at a time. Five medium, three low and three informational findings. Eleven are fixed; one, informational, is accepted. Nobody got past a sign-in, a role or the list of what is public, and the third engine could not be made to change a score. Not covered: the containers and the web server in front of them, the update script, and the live status and the ledger download under load.

- **Audited:** commit `b644bb1`; fixes in `308db4f`, committed December 24, 2026 at 22:34 UTC
- **Scope:** Everything added since the fourth audit: Check one page, the readings from Voicecap, the third engine, the counts of what has been fixed, images full of text, and the real pages on Proof; and the whole of the scanner, the web app and its operations around them. Two halves, worked separately.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, against a copy of the built app, a hostile Voicecap server and small hostile pages. No request was sent to a running instance. Blue team: a fix for each finding but the one accepted, with a test for most of them, then the red team's own attempts on the web app repeated against the fixed code; that repeat found one more value that broke a screen, which is fixed too. Automated reviews of the fixes found further gaps in them, chiefly in how an answer leaves a page and in giving up a page that brings the scanner down. Those are closed. The W3C's test cases then caught a fault in one of the fixes before it was released: a page that sent the browser on to another address could have been given that page's results. The browser is now asked which document it shows, and only the one that was opened is read.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | High | **A small page could stop the scanner for more than a minute.** Email addresses and phone numbers are masked in all that is kept from a page. The time that took grew with the square of the length of a word. A 45 KB page with a very long element name stopped the scanner for 49 seconds, and a page with more such elements would have for 98. Nothing else was scanned meanwhile, and the time limit for a page could not act. | Masking takes one pass, whatever the text. The work that took 98 seconds now takes a fraction of a second. On 60,000 random texts the new masking gave the same result as the old. | Fixed |
| 02 | Medium | **A page could fill the scanner's memory with its title.** A page's title was cut to length only after it had reached the scanner. A page that gave a title of 200 million characters took the scanner to 1.2 GB. Two at once could have stopped it, and after a restart it would have opened the same page again. | Everything a page hands over is counted in the page before it is sent, and again on arrival, and is refused when it is too much. It comes by the browser's own protocol, not by functions the page can replace. A page that the scanner goes down on three times is recorded as failed and not opened again in that scan. A failed page closes no issue. | Fixed |
| 03 | Medium | **A scanned site could hold up the app through the counts of what was fixed.** The owner of a scanned site could swap thousands of failures for as many different ones. Counting what had been fixed then compared each with each. With 50 pages of 5,000 failures, opening the Sites screen took 73 seconds, and the app answered nobody else in that time. | The failures that are left are gathered once and compared against. The same request now takes about 0.1 seconds. | Fixed |
| 04 | Medium | **Addresses full of slashes could hold up the app.** The time to compare a page's address with Voicecap's grew with the square of the number of slashes in it. 5,000 such pages on a scanned site made its overview take 9 seconds. One address in a Voicecap report stopped the app for 53. | Slashes are taken off one by one, addresses over 2,000 characters are refused, and nothing is compared when no report is held. The overview now takes 0.3 seconds, and with the same report nobody waited longer than 5 milliseconds. | Fixed |
| 05 | Medium | **The check for a tampered scan database could be got round.** The fourth audit's check refused views and triggers that a11yblick had not made, but took any table. A scanner that had been taken over could give a table a column that takes hours to work out. The app, the backup and the command line then stopped answering, and no alert was sent. | The definition of every table, index, view and trigger must be one that our own migrations make. Anything else is refused at once, by the app, by a backup and by a restore, and the superadmins are told. | Fixed |
| 06 | Medium | **A bad Voicecap report could stop the app each time it started.** A report within the limit on size could take many times that much memory once it was read. With the memory the app was assumed to have on a server, it stopped, and would have again at each start. | Reports are fetched and read by a process of its own with a limit on its memory, twenty seconds after a start. The limits on size are lower, and a report has at most 5,000 pages. If the process fails, the app goes on and the last readings stay. | Fixed |
| 07 | Low | **One bad value in the scan database broke screens and the public pages.** A scanner that had been taken over could store a value that is not what it should be. One was enough to break the Sites screen for everyone who may see that site, and the public summary with it. A failed public answer was also worked out again for each visitor. | Each stored list and record is read with care, and what is not what it should be is left out. An answer for the public that fails is kept for thirty seconds, as a good one is. | Fixed |
| 08 | Low | **The result of a one-page check had no limit on how often it was asked for.** Other heavy requests are taken in turn for each account. This one was not. Sixty requests at once for a 20 MB result made others wait 1.9 seconds. | It is taken in turn like the others. In the same attempt the longest wait is now 0.13 seconds. | Fixed |
| 09 | Low | **Proof could show the name of a site nobody chose.** A superadmin chooses real pages for the public Proof page by address. When two sites held the same page, the app took one of them and showed its name, without saying which. | The superadmin is asked which site is meant. The form and the audit log name the site. No page had been chosen on any instance we run. | Fixed |
| 10 | Informational | **A link in the screen reader CSV was not checked.** The screen shows a link to a report only when it leads to the Voicecap site that was set. The CSV gave the address as it was stored, so a scanner that had been taken over could put another one there. | The CSV makes the same check as the screen. | Fixed |
| 11 | Informational | **A restore could turn the public pages back on.** If the public pages were on when a backup was taken and had been turned off since, a restore turned them on again and did not say so. | A restore leaves them off and says so. | Fixed |
| 12 | Informational | **Who may see a one-page check is written where the scanner can change it.** A check that belongs to no site is shown only to the person who asked for it. Their email address is kept in the scan database, so a scanner that had been taken over could show a check to someone else. Found by reading only. | Accepted. A scanner that has been taken over can already write false results, and it cannot read accounts or sign-ins. Checks are deleted after a week. | Accepted |

**What was attacked and held:**

- The third engine could not change a score, a finding or the ledger, or cause anything to be recorded as fixed, whatever a page did to it.
- The fourth audit's high finding was tried again: a page scanned beside a hostile one kept its score and its issues.
- Names that lead to private addresses, and slow name servers, got a page nowhere.
- Check one page: twenty hostile addresses were refused; of forty requests at once three were taken, and of 190 in an hour thirty. Another person's check was not to be seen, by an admin either.
- Voicecap: a redirect was not followed, the token went only to the address that was set, and HTML in what was read did nothing.
- The public summary and Proof gave the fields they are meant to and no other. Thirteen ways round to private pages were refused.
- Accounts: a setup link and an invitation each used eight times at once worked once. Many wrong passwords at once were stopped.
- By reading only: the ledger cannot be shortened or rewritten without its check saying so, and the pull-request check gives its browser no token.

</details>

<details>
<summary><strong>December 24, 2026: Fourth red team and blue team audit</strong> (0 critical, 1 high, 6 medium, 4 low, 3 informational; 0 open)</summary>

**Summary of this audit.** 14 findings: 14 fixed, 0 mitigated, 0 accepted, 0 still open.

**What was found** The high finding struck at the purpose of the app. One hostile page could use up the scanner’s connections, a page tested beside it was then incomplete, and a failure on that second page was recorded as fixed when it was not. Six medium findings followed from asking what a scanned page, or a scanner that had been taken over, could send back: accounts copied into a backup through a link, requests and stored text without limit, forged answers from the scanner’s helper, and an address or phone number kept as part of a name.

**What was fixed** All fourteen findings were fixed. Each page has its own share of connections, and a page that was refused one is recorded as failed and closes no issue. A backup refuses anything that is not a plain file and checks what it copied. What comes from a page has limits on its size and is checked for its form. Addresses and numbers are masked in names as well as in text.

**What was accepted, reduced or left open** No finding was accepted or left open. Several things were not tested and were said not to be: the containers, a page that forges a clean result for itself, embedded frames that forge an engine’s answers, a browser that hangs, and the timing of sign-in.

**How the app was protected on that date** This audit found the most serious fault of the early versions: a page could use up the scanner’s connections, and a failure elsewhere was then recorded as repaired. It was fixed, with a test that fails on the earlier code. Around it the protections held. Thirteen kinds of request from other sites were refused, no role could exceed its rights, and sixteen spellings of private addresses led nowhere.

**What could honestly be recorded about the websites on that date** What was reported as failing can be recorded as failing. What was reported as fixed before this audit deserves more care: under the conditions of finding 01 a repair could have been recorded that had not happened. A later scan that read the page settles the point. A 100 on this date also took no account of images described only by a file name, because that check did not exist yet.

**What the project considers unusual** Failure to read a page is never treated as good news: an issue stays open unless the page was properly read and the fault is gone. This audit found the exception to that rule, and closed it.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

One high finding: a hostile page could make the scanner record another page's failure as fixed. Six medium, four low and three informational findings. All fourteen are fixed. Held: requests from other sites, access between roles, the public pages, addresses of private networks, and formulas in CSV files. Not covered: the containers and the Linux sandbox, a page that forges its own clean result, frames that forge an engine's answers, a hung browser, and the timing of sign-in.

- **Audited:** commit `e0ddd75`; fixes in `fce0a22`, committed December 24, 2026 at 17:28 UTC
- **Scope:** The whole repository at version 1.0.18 with the changes made since: alert emails, the CSV of Needs review, and http addresses on https sites. Two halves, worked separately: the web app with its operations (accounts, downloads, backup, restore, the command line, the pull-request check), and the scanner with everything a scanned page can send it.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, against a copy of the built app and against small hostile pages. No request was sent to a running instance. Blue team: a test that fails on the old code for the findings that could be given one, then the fix, then the red team's own attempts repeated against the fixed code. An automated review of the first fixes found five gaps in them; those are closed, and what is written here is the result.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | High | **One page could use up the scanner's connections, and a failure elsewhere was recorded as fixed.** All pages being scanned shared the 256 connections of the scanner's proxy. One page could hold every one of them. A script of a page scanned beside it was then refused, the page was still recorded as scanned, and the failure that script would have shown was stored as fixed. Shown with two pages: the failure disappeared. | Each page has its own way to the proxy with 64 connections, and the proxy has room for four such pages and more. A page that asks for more than its share is recorded as failed. So is a page refused a connection because the proxy was full or not there, and it is tried again. A failed page closes no issue. In the same attack the page beside the hostile one now keeps its failure. | Fixed |
| 02 | Medium | **A link in place of the scan database put the accounts into a backup.** The scanner can write to the folder of the scan database. A scanner that had been taken over could leave a link to the accounts database there, and the next backup would copy the accounts under the name of the scan backup. | A backup refuses anything that is not a plain file, and checks that what it copied is the database it was meant to be. A restore makes the same check. | Fixed |
| 03 | Medium | **Requests for a rescan could pile up without limit.** Requests to rescan pages of one site are joined into one list, and the list had no limit. After 300 requests, adding to it took 29.5 seconds and 1.2 GB of memory. | A joined list holds at most 10,000 pages and 2 MB. A request past that is refused with a message. The same requests now take about 5 milliseconds each. | Fixed |
| 04 | Medium | **Text on a page could stop the scanner.** Some patterns that look for addresses, numbers, slashes and comments take time that grows with the square of the text. A long message, link or line in robots.txt held the scanner, and nothing else ran meanwhile. | Engine messages are cut before they are masked, at a place where no address or number is cut in two. Addresses over 2,000 characters are left out. The two slow patterns are plain searches, and at most 5,000 rules of a robots.txt are kept, 300 of them with a wildcard; the scan notes how many were not. | Fixed |
| 05 | Medium | **A page could fill the scan database.** Notes of a scan, stored HTML and the names of attributes had no limit on their size, and a site decides what is in them. | Notes, snippets, attributes and names have limits, checked in the page and again outside it. A page whose results would come to more than 25 MB of markup is recorded as failed. The limits are far above what the live instance holds: its longest snippet had 3,758 characters of the 10,000 allowed. | Fixed |
| 06 | Medium | **The scanner believed whatever its helper in the page said.** The part of the scanner that runs inside the page stood under a known name, where the page could put its own in its place. Its answers were used unchecked: a forged one could hold hundreds of thousands of links or places to cover. | The helper has no name in the page and cannot be replaced there. Every answer is checked for its shape, its numbers and its size before it is used, and the work of covering a picture no longer grows with the number of places. | Fixed |
| 07 | Medium | **An email address or phone number could be stored as part of a name.** Broken markup turns words into names: <dana@example.org> is an element, and an unquoted attribute can leave a phone number as the name of another. Values and text were masked; names and element paths were not. None was found in the live instance. | Names of elements and attributes, and element paths, are masked like other text. An issue keeps its identity, which never depended on them. | Fixed |
| 08 | Low | **A bad copy could pass for a backup, or stop a restore.** An empty file was listed as a backup, and a folder planted under the name of one of the database's side files made a restore fail halfway. | A copy is written under another name and takes its own only when it is whole; empty ones are not listed. A restore clears what stands in its way before it changes anything. | Fixed |
| 09 | Low | **A changed scan database could hold up the web app.** A scanner that had been taken over could replace a table with a view that never ends. The web app would wait on it, and with it every person and the alerts. | The web app looks at what the database is made of before it reads it, and does not open one that holds anything but plain tables and indexes. It answers that the database is not available, and superadmins are alerted. | Fixed |
| 10 | Low | **Two kinds of text could be read in a page's picture.** The inside of a closed shadow root, which no script of the page can read, and text that a style sheet writes before or after an element, were not looked at when addresses and numbers were covered. | The browser itself says where closed shadow roots are, and they are covered whole. An element whose style sheet writes an address or a number is covered too. | Fixed |
| 11 | Low | **A server's own words went into the permanent record.** For a page that is not HTML, the content type it was sent with was stored as it came, in the ledger that is never changed. | Only a type in the usual form is stored; anything else is written as not recognised. Every reason is masked and has a limit. | Fixed |
| 12 | Informational | **Control characters could reach an administrator's terminal.** The status and doctor commands printed text from the database as it was, and such text can rewrite what a terminal shows. | Control and formatting characters are taken out before anything is printed. | Fixed |
| 13 | Informational | **The pull-request check ran the browser without its sandbox.** The check opens a pull request's pages on the build machine, and did so with the browser's sandbox off. | The sandbox is used wherever the machine allows it, and the log says so where it does not. The instructions say to use GitHub's own runners and never pull_request_target. | Fixed |
| 14 | Informational | **The host of an embedded frame was stored as it came.** The host name shown for a failure inside a frame was neither masked nor limited. | It is masked and has at most 253 characters, the longest a host name can be. | Fixed |

**What was attacked and held:**

- Requests from other sites: thirteen kinds were tried against a signed-in person, and all were refused.
- Roles: an auditor could not download, rescan or decide; an admin who is not a superadmin could not do what is a superadmin's.
- The public pages gave the fields they are meant to and no other.
- Side files of the databases replaced by links: every attempt failed.
- Sixty bulk verdicts at once, over 40,000 items: the longest anyone else waited was 80 milliseconds.
- A formula in a CSV cell was made plain text, and hostile text in a pull-request report did nothing.
- Private addresses: sixteen spellings, a name with a public and a private address, and port 22 were refused.
- A page of 2,000 images with 400 attributes each, and one with 20,000 email addresses, were given up at their limits, and the scanner went on.
- By reading only: database queries take their values apart from their text, alert emails are limited, the scanner's proxy connects to the address it checked, compressed sitemaps have a size limit, and measurements of contrast and focus never score.

</details>

<details>
<summary><strong>December 22, 2026: Third red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 3 low, 2 informational; 0 open)</summary>

**Summary of this audit.** 7 findings: 7 fixed, 0 mitigated, 0 accepted, 0 still open.

**What was found** The two medium findings were about one user of a shared resource harming the rest. A very large page could still hold the scanner past its time limit, although the second audit had set that limit, because one long calculation could not be interrupted. And one signed-in person could hold up the app for everyone by asking for many large reports at once: 60 requests kept others waiting for up to 38 seconds. The smaller findings included a backup that other accounts on the server could read.

**What was fixed** All seven findings were fixed. The long calculation runs in a thread of its own that can be stopped, with a limit on its memory. Large requests take turns, with a limit for each account. Issue numbers no longer show in the time an answer takes, attempts to sign in are limited across related networks, and backups are readable by their owner only.

**What was accepted, reduced or left open** No finding was accepted or left open. Five areas were examined by reading the code and not by attack: setup links, the restoring of accounts, the serving of page pictures, the build’s permissions, and the landing site’s rules for content.

**How the app was protected on that date** Access control was the strongest part. Fifteen kinds of request against a website the person had not been given were each answered as if it did not exist, and a role made smaller counted from the next request. Text from scanned pages stayed text, on screen and in spreadsheets. No finding was critical or high, and all seven were fixed.

**What could honestly be recorded about the websites on that date** The scores of this date rest on two engines and on the pages they could read. The faults found here could delay a scan or leave a very large page unread. None was found that would have turned a failure into a pass. 100 meant that no failure had been reported, whatever still waited for a person.

**What the project considers unusual** A person who asks for a site they were not given cannot learn that it exists. The audit went further and measured whether the time of an answer gave it away; for issue numbers it did, and that was corrected.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

No critical or high finding. Two medium, three low and two informational findings, all fixed. Held: access between sites and roles, sign-out and role changes taking effect at once, invitations, the address a sign-in leads to, page text shown in the app and in CSV files, and the public pages. The containers were run in a local Docker VM (arm64) with the memory limits of the live server: the scanner found all 20 issues planted in the demo site, and the flood of finding 02 left the web app at 315 of its 512 MB.

- **Audited:** commit `1be91c9`; fixes in `f4d3d5c`, committed December 22, 2026 at 20:50 UTC
- **Scope:** The whole repository at version 1.0.4 with the dependency updates of 1.0.5. Most attention went to what changed since the second audit, to whether its fixes hold, and to what one signed-in account can do to everyone else.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, with large invented pages for the scanner and a copy of the built app holding an invented site of 4,000 pages. No request was sent to a running instance. Blue team: a fix for each finding, and the attempts on 01 to 04 repeated against the fixed code. Findings 01, 02, 04 and 05 have tests of their own. A second review, of the fixes themselves, found four gaps in those for 02 and 04; they are closed, and what is written here is the result.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **A large page could still hold the scanner past its time limit.** The second audit gave each page a limit of five minutes. Alfa's audit is one long calculation, and it ran in the scanner's own process, so the timer that was to end it could not fire until it was over, and nothing else ran meanwhile: no other page, and no sign of life for the Status page. The time grows faster than the page. With the limit set to 20 seconds, a page of 8,000 links held the process for 43; up to 50,000 elements are let in. | Alfa's audit runs on a thread of its own, which is stopped when the page's time is over, has a memory limit, and is ended when a large page has made it grow. The page is recorded as failed and the scan goes on. A page of 40,000 links is now given up at 20 seconds and holds nothing. Both engines still run on every page, and Alfa's results are the same: 25,989 of them, on the twelve recorded pages, were compared. | Fixed |
| 02 | Medium | **One signed-in person could hold up the app for everyone.** A site's overview, its record and the lists of its checks are worked out from every page's result in one go, during which the server answers nobody. Any account that can see a large site could ask for many at once. With 4,000 pages, 60 requests for the record held every other request for up to 38 seconds and took 1.5 GB of memory, where the container has 512 MB. | These requests take turns, with everything else answered in between, and one account may have 12 waiting. Screens are put together two at a time for each account, with 20 waiting. A CSV download waits its turn for each part of the file, and an account may have three running. Past these numbers a request is refused with a message. The same 60 requests now hold others for 5 seconds at most and take 0.6 GB; 20 hold them for about 1. | Fixed |
| 03 | Low | **The time an answer took told which issue numbers exist.** An issue's details were worked out before access was checked. Someone without access to its site was refused either way, but after about 95 milliseconds for an issue that exists and at once for one that does not. It also let them add to the load of finding 02. | Access is checked first, for issues, pages and scans. Both answers now take under a millisecond. | Fixed |
| 04 | Low | **Sign-in attempts from many IPv6 networks were not limited together.** Failed sign-ins are counted for each IPv4 address or IPv6 /64 network. One customer may hold 65,536 such networks. With 80 sign-ins at once, each from a network of its own, every password was checked, and an ordinary sign-in took 25 times as long. | A /48 network is counted as well, at 100 failures in 15 minutes. At most 32 passwords are checked at once, those of slowed sign-ins included; a new sign-in past that is asked to try again, and is not counted as a failure. | Fixed |
| 05 | Low | **A backup could be read by other accounts of the server.** `a11yblick backup --to` a new folder made the folder and the copy of the scan data readable by every account of the machine. The copy of the accounts was closed to them, but only once it had been written. The backup folder of a standard installation was closed already. | The folder is made for its owner alone, and each copy is closed to others before anything is written to it. A folder that already exists keeps its permissions. | Fixed |
| 06 | Informational | **A stored page address became a link whatever it was.** A page's address was made a link without a look at its scheme. The crawler stores only web addresses, but a scanner that had been taken over could write a `javascript:` one. The app's content security policy should stop such a script from running. | Only http and https addresses become links; any other is shown as text. | Fixed |
| 07 | Informational | **The scanner had no processor limit, though the design said it had.** The design promises processor and memory limits for the scanner's container. It had only the memory limit. The web app and the egress proxy had no limit on processes. | The scanner has half of a container's usual share, so the web app comes first when the server is busy; a share and not a ceiling, so that an idle server is used in full. The other two containers have a limit on processes. The design says what is there. | Fixed |

**What was attacked and held:**

- Access between sites: an editor and an auditor of one site tried fifteen kinds of request against another (site, record, report, settings, downloads, pictures, scans, decisions, deletion). Each was answered as if the site did not exist, and the admin screens were refused.
- Roles: an auditor could not download, scan, decide or change settings on their own site; an admin could not list or invite people, make themselves a superadmin, or change the public summary.
- Taking access away: a role made smaller and an account disabled both counted from the next request.
- Invitations: one link used three times at once made one account, and only a hash of the link is stored.
- Where a sign-in leads: twelve hostile addresses all stayed inside the app.
- Text from scanned pages: a script tag in a stored snippet was shown as text, and a spreadsheet formula was made plain text in the CSV file.
- A page with 5,000 failing elements: it was scanned in 9 seconds and held nothing up.
- The public summary, read again and timed: it is answered from its copy in about a millisecond.
- Read only: setup links, restoring accounts, the serving of page pictures, the build's permissions and its pinned actions, and the landing site's content security policy.

</details>

<details>
<summary><strong>December 21, 2026: Second red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 4 low, 3 informational; 0 open)</summary>

**Summary of this audit.** 9 findings: 9 fixed, 0 mitigated, 0 accepted, 0 still open.

**What was found** The second audit asked what a hostile website could do to the scanner. One page with an endless loop could hold it for good, and so stop the scans of every site. A site that invents links could fill the database and slow the scanner. Among the smaller findings, an email address written in an encoded form was kept in stored text, and some build tools had published weaknesses.

**What was fixed** All nine findings were fixed, and so were the two that the first audit had left open. Everything done with one page now has a limit of five minutes, after which the page is recorded as failed and never as repaired. The list of links has a limit. Encoded addresses are masked, live connections are limited, and the build tools were updated.

**What was accepted, reduced or left open** No finding was accepted or left open. The new container images had been run only on the maintainer’s own computer, and not yet on a server.

**How the app was protected on that date** On the day of version 1.0.0 the main barriers were in place and were attacked: the sign-in gate, a role check on every route, the rules for the scanner’s way out, and a chained record of scores verified against checkpoints that the scanner cannot open. No finding was critical or high, and all nine were fixed. The containers had not yet run on a server, so their protection there was still untested.

**What could honestly be recorded about the websites on that date** This is the first date from which scores carry a seal, so a later change to one would show. The scores can be recorded as results of automated tests by two engines. Version 1.0.0 was released that same day, and the software had not yet been run for any length of time.

**What the project considers unusual** The ledger of scores was already in place: each entry is sealed with the one before it, and the seals are also noted in a database that the scanner cannot open. In a trial the scanner found the 20 faults planted in a demonstration site and reported nothing else.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

No critical or high finding in the software that runs. Two medium, four low and three informational findings, all fixed; the two findings the first audit left open are fixed as well. The new container images were built and run in a local Docker VM (arm64), where the scanner found all 20 issues planted in the demo site and nothing else; they have not been on a server yet.

- **Audited:** commit `d91fe13`; fixes in `e31d3c7`, committed December 21, 2026 at 21:29 UTC
- **Scope:** The whole repository at version 1.0.1, with most attention on what the first audit did not try: what a hostile page can do to the scanner's time, memory and disk, what is left in stored snippets, the dependencies of the build, and the two findings the first audit left open.
- **Method:** Red team: a read of the source, then an attempt at each lead on the auditor's own machine, with small hostile pages, a filled crawl list and a local copy of the built app. No request was sent to a running instance. Blue team: a fix for each finding. Findings 01 to 05 and 07 to 09 each have a test that fails on the old code and passes on the new; 06 is checked by pnpm audit.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **One page could hold the scanner for good.** Loading a page had a time limit; testing it had none. A page whose script never yields (an endless loop after it loads) answered no question, so its place in the scanner was never given back. With one page scanned at a time, that stops every site's scans. Shown with two such pages: both still held the scanner when the trial was stopped at 45 seconds. | Everything done with one page now has one limit, five minutes. When it is over the page is closed and recorded as failed, with the reason, and the browser goes on to the next. A page that is not read never counts as fixed. | Fixed |
| 02 | Low | **Names that do not resolve could hold up every other lookup.** The egress proxy looked names up on Node's default of four threads and without a time limit. A page that names many hosts whose name servers do not answer could make the lookups of every other page wait. Shown with slow work standing in for slow name servers: a lookup that took milliseconds took 1.9 seconds behind eight slow ones. | A lookup that takes longer than a connection may is given up and its slot returned. The proxy's image sets 64 threads for lookups; with that number the same trial took 1 millisecond. | Fixed |
| 03 | Medium | **A site that makes up links could fill the database and slow the scanner.** Every new link was written to the scan's list, those it would skip included, up to 5,000 for each page and without a limit for the scan. Each one also counted the whole list. With 60,000 addresses listed, one page's links took 11 seconds, during which the worker did nothing else. | Once a scan's list holds 50,000 addresses, a link that would be skipped is not written down; what is visited does not change. The counts read only what they need: the same trial takes 0.8 seconds, however long the list. | Fixed |
| 04 | Low | **An encoded email address was kept in a stored snippet.** Email addresses are masked before a snippet is stored, but not in the form a link may carry them: ada%40example.org. | Masked in that form too, when the snippet is written. The fingerprint of an issue is made before that step and is unchanged, so no issue changes identity. Snippets already stored stay as they are until their page is scanned again; entries of the scan ledger are never changed. | Fixed |
| 05 | Low | **No limit on live status connections.** Each open Status or site screen holds a connection that reads the database every two seconds. One account could open any number. | At most 20 for each account; the next is refused until one closes. | Fixed |
| 06 | Low | **Build tools with published advisories.** pnpm audit listed 24 advisories (21 high, 3 moderate), all in two packages, tar and minimatch, that Nuxt's build tooling brings in. They are development dependencies, used when the app is built and not when it runs. | Both are held at patched releases. pnpm audit lists none, and the app builds with them. | Fixed |
| 07 | Informational | **The public summary could show a deleted site for thirty seconds.** The copy kept for thirty seconds was renewed when the summary's settings changed, but not when a site was deleted. | It is renewed when the sites change too. | Fixed |
| 08 | Informational | **A page number without end broke a list.** Asking for page 1e300 of a list made the request fail with a server error (signed-in people only). | Page numbers have an upper bound; past the end, a list is empty. | Fixed |
| 09 | Informational | **The audit log named the wrong role for an account made on the server.** a11yblick admin create makes a superadmin, and the audit log said admin. | It says superadmin. Entries already written are not changed. | Fixed |

**What was attacked and held:**

- The access gate: thirteen addresses that try to reach the API or a screen through the exception for the app's own assets (dot segments, encoded and doubled slashes, backslashes, the framework's error page) gave a visitor nothing.
- A scan database replaced by a link to the accounts database, as a worker that broke out of its browser might leave: opening it fails, the change is rolled back, and the accounts database keeps its own tables.
- Sign-in: the lock on an account, the limit for an address, the same answer for a wrong password and an unknown address.
- Authorization on every API route, and the Origin and token checks on every change, read again.
- SQL: every value is bound. No page or component writes unescaped HTML, and no command is built from text.
- The egress proxy's address rules, and the connection to the address that was checked.
- The scan ledger: append-only, hash-chained, and verified against checkpoints the worker cannot open.
- Sitemaps and robots.txt: limits on size, time and number, and no pattern that a hostile file can make slow.

</details>

<details>
<summary><strong>December 20, 2026: First red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 7 low, 5 informational; 0 open)</summary>

**Summary of this audit.** 14 findings: 13 fixed, 1 mitigated (01), 0 accepted, 0 still open.

**What was found** The first audit read the whole app before its first release. It found no way to read another person’s data. The two medium findings were both about sign-in: someone who only knew an address could keep its account locked, and a link to the real sign-in page could send a person on to a false one. Among the smaller findings, the switch for the public page was stored where the scanner could change it, and an administrator’s notices were marked as read by opening a page.

**What was fixed** A sign-in can lead only to the app itself, which is tested with thirteen hostile addresses. The switch for the public page moved to the database the scanner cannot open. Attempts that are refused no longer fill the audit log, and the size of a request is limited. Two findings were left open here and closed by the second audit.

**What was accepted, reduced or left open** One risk was accepted in part. An outsider can still cause an account to be locked, for up to an hour at a time, because without a lock passwords could be guessed without limit. An administrator can lift a lock.

**How the app was protected on that date** The foundations were laid before release: passwords stored with Argon2id, links and sessions kept only as hashes, a session and role check on every route, and a scanner without secrets, shut in a container whose only way out refuses private addresses. No finding was critical or high. Thirteen of fourteen were fixed. The remaining one, that an outsider can cause an account to be locked for a time, was reduced and explained.

**What could honestly be recorded about the websites on that date** Little should be recorded from this date. The software had not been released, its scores were trial runs, and they were not yet sealed in a ledger. They show that scanning had begun and what it reported, and no conclusion about a website should rest on them alone.

**What the project considers unusual** The scanner was built from the start as if every website it opens were hostile. It runs without keys, cannot open the accounts database, and reaches the internet only through a proxy that refuses private addresses.

*Written on December 27, 2026, from the record of this audit. “Unusual” is the project’s own judgment; it has made no survey of similar software.*

No critical or high finding. Two medium and seven low findings; all nine are fixed or mitigated in this release. One residual risk is accepted and stated.

- **Audited:** commit `1ff0ebb`; fixes in `efba658`, committed December 20, 2026 at 17:50 UTC
- **Scope:** The whole repository at the audited commit: the web app's access gate and every API route, the new public summary, accounts and sessions, the worker and its egress proxy, SQL and CSV handling, the compose stack and proxy configurations, the static landing site and the build pipeline.
- **Method:** Red team: an adversarial read of the source, each finding traced end to end through the code before it was reported. No request was sent to a running instance. Blue team: a fix for each finding, with a test that fails on the old code where a test can show it.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **Anyone who knows an address could keep its account locked out.** Five wrong passwords lock an account, and each further failure doubled the lock, to a day. One request a day, from someone who only knows an admin's address, kept that admin out; no admin could lift a lock from the app. | No lock is longer than an hour (accounts.signIn.lockMaxMinutes). An admin can lift a lock (Admin, People). Residual risk, accepted: a lock is still something an outsider can cause for up to an hour at a time; removing it would allow unlimited guessing. An instance with one admin recovers with `a11yblick admin create`. | Mitigated |
| 02 | Medium | **Sign-in could send a person to another site.** The address to return to after signing in was checked with a pattern that let `/\\evil.example` through, which a browser reads as another site. A link to the real sign-in page could end on a fake one. | The address is resolved first and must come out on the app's own origin; anything else goes to the front page. Thirteen hostile forms are tested. | Fixed |
| 03 | Low | **The public summary's switch was stored where the worker can write.** Whether the public summary is on, the contact it names and the sites on it were in the scan database. The worker writes that database and runs untrusted pages: a page that escaped the browser could have published a page of its choosing, with no audit record. | Moved to the accounts database, which the worker cannot open. The scan database's copy is removed by a migration. A deleted site is taken off the summary, so a new site with its number is not public. | Fixed |
| 04 | Low | **Refused sign-ins could fill the audit log.** Every request past the sign-in limit, and every attempt on a locked account, wrote a row to the audit log. One address in a loop could grow the log without end. | One row for an address in a window, and one for a lock, however many requests are refused. | Fixed |
| 05 | Low | **No limit on the size of a request in the Caddy variant.** The app read a request's body whatever its size. Behind Caddy, which set no limit, a very large sign-in request could exhaust the web container's memory. | The app refuses a request over 256 KB before reading it, whatever proxy is in front (instance.requestBodyKb); Caddy now refuses over 2 MB as Nginx already did. | Fixed |
| 06 | Low | **The public summary could show a removed site for thirty seconds.** The summary is counted at most once every thirty seconds. Taking a site off it, or turning it off and on, could serve the earlier copy until the thirty seconds ran out. | The kept copy is tied to the settings it was made from; any change to them is seen on the next request. | Fixed |
| 07 | Low | **The origin check read a header a client can set.** The check that a change comes from the app's own pages compared against X-Forwarded-Host, which the Nginx configuration passed through from the client. Not exploitable alone (the session's token is still required), but a weakened second defence. | The check reads Host only; the Nginx configuration now sets X-Forwarded-Host itself. | Fixed |
| 08 | Low | **Opening a page marked an admin's notices as read.** Reading the System screen's data marked lockout notices as seen. A link from another site, opened by an admin, could hide a lockout. | Reading no longer changes anything. | Fixed |
| 09 | Low | **The About screen showed the newest scan of any site.** An account limited to some sites could see the engine versions and finish time of the newest scan of a site it may not see. | It now reads only the sites the person may see. | Fixed |
| 10 | Informational | **A sort that is not a sort broke a list.** Asking for a list sorted by `__proto__` made the request fail (signed-in people only). | Sort names are looked up as own names only. | Fixed |
| 11 | Informational | **A scan request accepted an address that is not a web address.** `file://` addresses on the site's host name were stored; the worker dropped them later. | Refused when the scan is requested. | Fixed |
| 12 | Informational | **The contact address could carry a ready-written message.** The check on the public summary's contact address accepted `?subject=` and `body=` parts. | An address and nothing more is accepted. | Fixed |
| 13 | Informational | **Images and build actions are pinned by tag, not by digest.** The base images and the GitHub Actions used in CI are named by version tag. A tag can be moved by its publisher. | Not changed in that release. Fixed on December 21, 2026 (second audit): the base images are named by digest and the GitHub Actions by commit, and Dependabot proposes the newer ones. | Fixed |
| 14 | Informational | **The sign-in limit counts single addresses.** An attacker with a whole IPv6 network has as many addresses as they like; only the lock on the account then holds. | Not changed in that release. Fixed on December 21, 2026 (second audit): the limit counts an IPv6 address by its /64 network, the block one customer is given. | Fixed |

**What was attacked and held:**

- The access gate: every route needs a session except the few named ones; odd forms of an address (trailing slash, capitals, encoded characters, dot segments) are refused, not let through.
- Authorization: every API route checks the session, the site or the admin role; a site someone was not given is indistinguishable from one that does not exist.
- Cross-site requests: Origin and a per-session token on every change, compared in constant time.
- Accounts: Argon2id; 256-bit tokens stored only as hashes; the same answer and the same time for a wrong password and an unknown address; sessions end on password change and on disabling.
- SQL: every value is bound; sorting is by lookup, never by concatenation.
- CSV downloads: formula prefixes are neutralized and file names are made safe.
- The worker's way out: private, loopback, link-local and metadata addresses are refused on the resolved address, whatever form they are written in; the connection goes to the address that was checked, so DNS rebinding fails; ports 80 and 443 only.
- The browser: no implicit proxy bypass, no WebRTC, no service workers; the sandbox is proven before any scan.
- The worker's container: no secrets in its environment, no accounts volume, capabilities dropped, read-only root, an internal network only.
- The public summary against an anonymous visitor: no finding, page address, count of issues or person leaks, in the data or in the page's own payload.
- The landing site: a strict content security policy, no cookies, nothing loaded from anyone else.

</details>

<!-- audits:end -->

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md) — how to help, including how to report a false positive.
- [SECURITY.md](SECURITY.md) — report vulnerabilities privately.
- [AGENTS.md](AGENTS.md) — rules for AI coding agents working on this repo.

## License

[MIT](LICENSE) © 2026 Christopher Schweda. Third-party licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

a11yblick is an independent project. It is not affiliated with, sponsored by, or endorsed by Siteimprove A/S, Deque Systems, Inc. or IBM. Siteimprove, axe, and axe-core are trademarks of their respective owners.
