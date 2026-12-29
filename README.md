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
| **Can I trust this?** Live counts from the instance, the two engines explained, and what the test suite measured. | **The public summary** (off until a superadmin turns it on). Scores, how each is made and their change over time, for people without an account. No finding, page address or issue count is on it. |
| ![Manual approvals: one row for each decision of a person, with what was approved, the reason, who decided, when, and what it covers](.github/assets/screens/approvals.png) | ![The sign-in page: a box that names Alfa, axe-core and IBM's checker, the fields to sign in, and where to file a ticket](.github/assets/screens/login.png) |
| **Manual approvals.** What a person approved, who, when and why, for an auditor or a lawyer to read. | **Signing in.** A password, and a code from an authenticator app. Both are required of everyone. |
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
- **Always clear which site is on the screen**: each site has a short name, and it is in the address of every one of its screens (`/sites/parks/settings`). An admin can change it.
- **Live scan status**: the Sites screen opens with what is being scanned or rebuilt and what waits, in the order it will run. Progress, pages per hour, estimated finish, and a queue that is kept in the database. At most two scans run at once, and at most two rebuilds; any others wait their turn, survive a restart, and end only by starting or by being cancelled. A site that is slow on purpose, or that brings the scanner down, cannot hold up the others for good: its scan is paused, ended, or gives way. A rescan of a few pages goes ahead of longer scans that wait.
- **One honest score**, pooled across pages by WCAG success criterion, with a published formula: the checks passed, as a share of those passed, failed and waiting for a person. Shown with how many pages it covers, what automation can't test, and any items a reviewer removed as false positives.
- **100 means finished.** A page or a site shows 100 only when no test failed, every page was read, and nothing about WCAG 2.1 A or AA is waiting for a person, the third engine's reports included. A check that waits for a person counts as not yet passed, so the score shows how much is left and rises as questions are settled. It is never reported as a failure. A page not read, or one that opened with a box in front that kept the rest from being fully tested, holds the score at 99.9 at most. The reason stands beside the score.
- **Never a false "fixed."** An issue is fixed only when its pages were successfully rescanned and it's gone. If a11yblick's own tests changed in between, or a box in front of the page covered or uncovered it, that may be the reason, so it is called "no longer reported", not fixed. Pages that time out, are blocked by a firewall, or weren't scanned prove nothing — and firewall challenge pages are never scored.
- **Pages that open with a welcome box**: while such a box is open the rest of the page is switched off and cannot be fully tested. a11yblick says so beside the score, and a site's settings can name the button to press first, so that the page itself is tested ([design §5.15](docs/design.md)).
- **Success-criterion view** of every WCAG 2.1 A/AA criterion: failing, passing, needs review, not applicable, or not testable automatically.
- **Two engines, one answer**: every page is checked by both Alfa (Siteimprove's open-source engine) and axe-core (the industry standard). Their findings are reconciled into one score; every issue shows which engine found it and each engine's rule ID, and engine rules that fail the W3C's own test cases are trusted less.
- **A third engine that checks the other two**: IBM's Equal Access Checker (Apache 2.0) tests every page after the other two. It cannot make a check pass or fail. Its own figure and how often it agrees stand beside the score, and what only it reports goes to Needs review ([design §5.14](docs/design.md)).
- **Two scored checks of its own, which can only lower a score.** An image whose description is just its file name ("Mock Trial Flyer.jpg") passes both engines, because it has a description. The W3C lists it as a failure of 1.1.1 ([F30](https://www.w3.org/WAI/WCAG21/Techniques/failures/F30)), so a11yblick fails it. A page that sets the color of its text and no background color, or the other way round, can become unreadable for people who set colors of their own. The W3C lists that as a failure of 1.4.3 ([F24](https://www.w3.org/WAI/WCAG21/Techniques/failures/F24)). Neither engine is credited with either.
- **Images full of text, pointed out but never scored**: a flyer posted as a picture, whose details are not on the page. The words are read on your server only to compare them with the page, then thrown away. The signed-in screens count the pages, list them, and give a CSV to send to the people who can edit them.
- **What a screen reader said, beside the results** (optional): given the address of a Voicecap site, each page shows the day NVDA read it, its first lines and a link to the rest. Always dated, and never in the score.
- **Third-party content, named as such**: what fails only inside a map, a chart or a video embedded from another address is counted and listed apart from what the site can fix, in a color of its own, on each site and for all sites together, with a CSV and a Word report to e-mail to whoever made it. The report has each item’s address, a picture, what fails, how its author can check it with the supplier’s own guidance and free tools, and what to send back.
- **Notes that stay**: who was told about a problem, and what they answered. A note can be added to a site, a page, an issue, an open question or a supplier’s content. The app has no way to change or delete one, and a site that is deleted leaves its notes behind.
- **Reports for people without an account**: the images of text still to fix, or the third-party content of a site, shared by a link that ends by itself or is turned off.
- **Reflow at 320 pixels**: what is wider than a small phone, or than the window at 400% zoom, is shown to a person with a picture of it (WCAG 1.4.10).
- **Template-level fixes**: one layout defect is one issue across all its pages, ranked by how much fixing it would actually raise the score.
- **Content or code**: every issue labeled for the people who can fix it.
- **History**: new, fixed, regressed, and "appeared after an engine update."
- **CSV downloads** of issues, occurrences, pages, and success criteria, filtered however you're viewing them. Each file says in its last column what it lists, which rows still need work and who has to act, so that a person or an AI assistant given only the file can work with it.
- **Honest about what was not read.** A site whose pages were not all read shows a score marked **Provisional**, with the count of pages it does not cover and the reason each was not read; it is never passed off as the site's score. An interrupted scan picks up where it stopped.
- **Scan now.** Every site shows its last scan, its last full scan and its next one, and a button to scan at once, so a fix can be checked the same day.
- **Rebuild, then scan** (optional): for a site built on Netlify, an admin has it rebuilt and then scanned with one button. The state of its newest build stands beside the button. The address that starts a build is a secret: it is never shown again, and never reaches the scanner.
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
- **Four roles** (Superadmin, Admin, Editor, Auditor): an auditor reads every site and changes nothing; an editor judges open questions, writes notes and scans what changed; only an admin or a superadmin changes a site’s settings or starts a full scan. Invitations by email, and an audit log of who did what. The access of editors and auditors ends by itself, after 30 days unless a superadmin chooses 3 to 365 days or no end. One table shows who has access and for how long, with a button to revoke it.
- **Two-step sign-in, required of everyone.** After the password, a 6-digit code from a free authenticator app such as Google Authenticator, in every role. No setting turns it off. Until a person has set it up, only their own account page opens, and after 72 hours the password alone does not sign in at all. No text message and no outside service. A forgotten password is changed with a link that a superadmin makes; it works once, for a day.
- **A help desk in place of a person** (optional): every screen names it for access, questions, concerns and bugs, and nobody's name or address is shown as a contact.
- **Manual approvals**: every question a person judged a pass and every failure marked a false positive, with who, when and why. Images the scanner could not read are shown side by side, to pass together or fail one by one.
- **A status page** and a status dot on every screen: operational, degraded or outage. `/health` says the same to an uptime monitor. A bar at the foot of every window shows the version that runs and the date of its last commit.
- **Backups**: every night on the server, and once a week, encrypted, in a second place (optional).
- **A public summary**, off by default: for each chosen site the score, how it is made (Alfa alone, axe-core alone, combined), what qualifies it, every scan and its result, a picture of the home page, the files its pages link to, and counts of its content on other services. It follows new results while it is open. It shows no finding and no page address, and names nobody who works with the app, except a contact that the instance may name.
- **Content on other services**: story maps, dashboards, videos and forms that a site links to or shows are listed apart, in purple, with a report for their author, whether or not they could be tested at their own address. Many cannot be tested reliably by a program, so each waits until its author has confirmed it. A person then records the author’s e-mail address and words, and a later confirmation is one more note. They are never in the score.
- **Score verification**: a page that reports attempts to show that the scores are wrong. Real pages are broken on purpose and scanned, other checkers are run on pages that score 100, and what was missed is listed with the rest. Once a day every stored result is compared with the log its scan wrote.
- **Every formula, explained**: beside each score stands the version of the rule that calculated it, and one page lists every version, what it said and why it was changed.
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

a11yblick is audited by a red team (attack it) and a blue team (fix what was found) each week in which its code has changed; `pnpm audits:due` says whether one is owed. Every audit is listed here, newest first, with a short summary, each finding, what was done about it and where it stands. Faults found and corrected between audits are listed separately, above them. The full record of each audit is on the Security page of a running instance and at [a11yblick.com/security](https://a11yblick.com/security/). To report a problem, see [SECURITY.md](SECURITY.md).

<!-- audits:start (written by pnpm audits:sync from security/audits.json; do not edit by hand) -->

### Security fixes between audits

Faults found outside a red team and blue team audit, for example by an automated review of new code.

**December 29, 2026: Checking stored results against the scan ledger** (version 1.0.79, commit `fd1d21c1`, committed December 29, 2026 at 15:28 UTC)

8 findings: 7 fixed, 1 mitigated (01), 0 accepted, 0 still open.

While the scores were being verified, a test on a copy of the database showed a gap that twelve audits had not reported. The ledger proved that its own entries were unchanged, but nothing compared them with the stored results that the scores are made of. From version 1.0.79, every stored page result is compared with the ledger once a day.

An automated security review of the first version of that comparison found five weaknesses, and the project found two more. They are listed as findings 02 to 08. All seven were corrected before release, so no released version contained them.

Before release, the corrected comparison was run on the live record without changing it. No result differed. Nine of 5,017 page results are older than the ledger and could not be compared.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **A stored result could be changed without notice.** Someone able to write to the scan database could turn a stored failure into a pass. The score rose, and the check of the ledger still reported that all was well. In versions up to 1.0.78 this gap was present. No sign was found that it had been used. | Every stored page result is compared with the ledger once a day and whenever an admin asks. A difference raises an alert and is stated on the public summary. Two limits remain. The answers that people give are not compared. And whoever controls the whole server, or takes over the scanner, could write a false result and a matching ledger entry together. | Mitigated |
| 02 | Medium | **A result in an unknown form could count as equal.** The first version compared a stored outcome as it was written. An outcome written in the form that the ledger uses would have matched, although the score leaves such an outcome out. | The comparison reads a result with the same code as the score. What the score cannot read counts as a difference. | Fixed |
| 03 | Medium | **The comparison and the score could look at different results.** The first version compared the newest stored row. The score uses the newest completed scan. A second row could therefore have been compared in place of the one that was shown. | Both now choose the result in the same way, by the newest completed scan. | Fixed |
| 04 | Medium | **A false date could exempt a result.** Results from before the ledger began cannot be compared. The first version recognized them by the date in the result itself, which could be changed. | Only a page that the ledger has no completed result for, with a scan older than the ledger’s first, is exempt. The number of such results may fall. A rise counts as a difference, except after old ledger entries have been removed at the end of their retention period. | Fixed |
| 05 | Medium | **A comparison that failed was silent.** A result that could not be read stopped the first version, and nobody was told. The last good result would have stayed on the public summary. | What cannot be read counts as a difference. A comparison that cannot be completed raises an alert, and the public summary says when the last one is more than two days old. | Fixed |
| 06 | Low | **A check by hand could suppress the alert.** If an admin had started the comparison by hand and it had found a difference, the daily one would have treated the difference as already reported. | Whether an alert was raised is recorded separately. A difference raises one alert, whoever started the comparison. | Fixed |
| 07 | Medium | **A deleted result was not missed.** The first version started from the stored results. If the newest one had been deleted, or its scan marked as cancelled, an older and better one would have been shown and found in order. | The comparison now starts from the ledger, which says which result should be shown. A deleted result, a deleted page and a scan cancelled afterwards are each reported. | Fixed |
| 08 | Low | **Scans of two websites could be confused.** After a website is deleted, the number of its last scan can be given to a new scan. The comparison knew a scan by its number only. | A scan is known by its website and its number. | Fixed |

### Red team and blue team audits

<details open>
<summary><strong>December 28, 2026: Twelfth red team and blue team audit</strong> (0 critical, 2 high, 7 medium, 12 low, 4 informational; 0 open)</summary>

25 findings: 19 fixed, 4 mitigated (02, 19, 21, 22), 2 accepted (12, 25), 0 still open.

**Found and done.** This audit attacked the buttons that start scans and rebuilds, and the queue behind them. The two high findings concerned endurance: a hostile website could bring the scanner down again and again, or hold it for weeks. The first is fixed. The second is reduced: a slow website can hold one of two places for up to twelve hours.

**How the app stood.** No attack gave anyone a right they did not have, exposed data or changed a score, and forced stops lost no waiting scan. The app runs on one small server, and whoever controls that server controls the app.

**The websites’ scores.** The findings concern whether scans run, not what they report. For each website, the date of its last completed scan can be recorded. A scan that was paused, ended or cancelled does not change a score.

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

Audited: commit `c790dd7`; fixes in `1473e7e`, committed December 28, 2026 at 23:01 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 28, 2026: Eleventh red team and blue team audit</strong> (0 critical, 0 high, 4 medium, 11 low, 9 informational; 0 open)</summary>

24 findings: 20 fixed, 2 mitigated (08, 18), 2 accepted (23, 24), 0 still open.

**Found and done.** No critical or high fault was found. The medium findings that matter most to a reader concerned the public summary, which could call a website fully read when its settings or limits had left pages out. It now names what a score does not cover, and such a website cannot show 100.

**How the app stood.** The scanner holds no keys, cannot read the accounts and reached no private address. From this version on, superadmins and admins must use two-step sign-in. An outside test was still missing.

**The websites’ scores.** A score of 100 from before version 1.0.63 should be read together with the website’s settings and limits. For the websites monitored on this date, no limit had been reached. Correction: finding 24 says that the limit on sign-ins for each network address is lost at a restart. It is not.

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

Audited: commit `d4d0fb1`; fixes in `ede1f89`, committed December 28, 2026 at 16:36 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 27, 2026: Tenth red team and blue team audit</strong> (0 critical, 0 high, 4 medium, 4 low, 2 informational; 0 open)</summary>

10 findings: 9 fixed, 0 mitigated, 1 accepted (10), 0 still open.

**Found and done.** This audit looked mainly for untrue statements on the public summary. It could have counted a website’s own content as a third party’s, and a cancelled scan could still have moved a score. Nine of ten findings were fixed. One limit was accepted: the app cannot know that two differently named websites have the same owner.

**How the app stood.** Nothing that belongs behind the sign-in was found on the public summary. The part that opens unknown websites holds no keys and cannot read the accounts.

**The websites’ scores.** The scoring rules did not change, so scores before and after this audit can be compared. How many failures lie only in embedded content can be recorded; before version 1.0.56, that number is certain only if no scan was running.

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

Audited: commit `41abb4f`; fixes in `e546104`, committed December 27, 2026 at 23:14 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 27, 2026: Ninth red team and blue team audit</strong> (0 critical, 0 high, 5 medium, 5 low, 3 informational; 0 open)</summary>

13 findings: 9 fixed, 1 mitigated (06), 3 accepted (11, 12, 13), 0 still open.

**Found and done.** Two-step sign-in held: the right password without a code opened nothing. The weaknesses lay around it. A stolen session of a superadmin was enough to create lasting access. That now needs the password again, and a code where two-step sign-in is on.

**How the app stood.** The second step was not yet compulsory. That finding stayed open until version 1.0.63, a day later. Whoever controls the server can still read the secrets behind the codes, which was accepted.

**The websites’ scores.** Nothing here changed how a score is worked out. Who approved what on each website, and when, can be recorded from the page of manual approvals. That an approval was right cannot.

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

Audited: commit `55589cc`; fixes in `ca4ce3d`, committed December 27, 2026 at 20:22 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 27, 2026: Eighth red team and blue team audit</strong> (0 critical, 1 high, 7 medium, 8 low, 3 informational; 0 open)</summary>

19 findings: 15 fixed, 1 mitigated (08), 3 accepted (16, 18, 19), 0 still open.

**Found and done.** This audit examined the new scoring rule, under which a check that waits for a person counts as not yet passed. The one high finding: a change of the rule could have been recorded as a change of a website. It was fixed before the audit closed, as was a fault that let a person pass items they had not been shown.

**How the app stood.** No verdict could turn a failed check into a passed one, and the score agreed on every screen in 2,450 random states. At that time a password was still the only step at sign-in.

**The websites’ scores.** From version 1.0.45, a score is the share of a website’s automated A and AA checks confirmed as passed. A score from before that version was made by another rule and should not be compared with a later one directly.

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

Audited: commit `b19e2c6`; fixes in `b0f270b`, committed December 27, 2026 at 15:37 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 26, 2026: Seventh red team and blue team audit</strong> (0 critical, 0 high, 5 medium, 6 low, 4 informational; 0 open)</summary>

15 findings: 10 fixed, 4 mitigated (05, 07, 08, 10), 1 accepted (15), 0 still open.

**Found and done.** This audit concerned permanent notes and reports shared by link. It found no way past a sign-in or a role, but the evidence itself could be wrong: a note could appear under another problem or bear a colleague’s name. Both were fixed. Four of fifteen findings are reduced and not removed, and one is accepted.

**How the app stood.** Nothing in the app can alter or delete a note, and a shared link opened its own report and nothing more. Someone who controls the whole server can still interfere with what is on it.

**The websites’ scores.** On this date the checks that waited for a person were left out of the score, so their number has to be recorded beside it. A note shows what its writer entered and when, not that a message was received.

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

Audited: commit `e137d88`; fixes in `8b0c223`, committed December 27, 2026 at 00:09 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 25, 2026: Sixth red team and blue team audit</strong> (0 critical, 2 high, 8 medium, 6 low, 3 informational; 0 open)</summary>

19 findings: 14 fixed, 2 mitigated (01, 17), 3 accepted (15, 16, 19), 0 still open.

**Found and done.** Of the two high findings, one was fixed: an update could have started the app without its protections. The other, a page that could end the scanner’s process, is reduced. Findings of medium weight included a 100 that was shown although a check had not finished.

**How the app stood.** Neither high finding put anybody’s data at risk. Nobody got past the sign-in or a role, and every altered entry in the record of scores was reported. An update still trusts the service that hosts the code.

**The websites’ scores.** From version 1.0.31, 100 is withheld while anything is unanswered or unfinished. An earlier 100 should be recorded as “no failure reported by automated tests”, and as nothing more.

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

Audited: commit `48471b8`; fixes in `587dabc`, committed December 25, 2026 at 15:35 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 24, 2026: Fifth red team and blue team audit</strong> (0 critical, 1 high, 5 medium, 3 low, 3 informational; 0 open)</summary>

12 findings: 11 fixed, 0 mitigated, 1 accepted (12), 0 still open.

**Found and done.** The one high finding was a small page that could stop the scanner for more than a minute. Four of the five medium ones were alike: something small from outside cost the app much time or memory. Eleven findings were fixed and one informational point was accepted.

**How the app stood.** No hostile page could change a score, a finding or the record of scores. The weakness was availability. The containers and the web server in front of them were not tested.

**The websites’ scores.** The failures that the engines reported on this date can be recorded with confidence, since every attempt to falsify them failed. A 100 meant only that no failure had been reported.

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

Audited: commit `b644bb1`; fixes in `308db4f`, committed December 24, 2026 at 22:34 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 24, 2026: Fourth red team and blue team audit</strong> (0 critical, 1 high, 6 medium, 4 low, 3 informational; 0 open)</summary>

14 findings: 14 fixed, 0 mitigated, 0 accepted, 0 still open.

**Found and done.** The high finding struck at the purpose of the app: a hostile page could cause a failure on another page to be recorded as fixed when it was not. It was corrected, with a test that fails on the earlier code. All fourteen findings were fixed.

**How the app stood.** Around that fault the protections held: no role could exceed its rights, and sixteen spellings of private addresses led nowhere. The containers were not tested.

**The websites’ scores.** What was reported as failing can be recorded as failing. What was reported as fixed before this audit deserves more care, and a later scan that read the page settles the point.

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

Audited: commit `e0ddd75`; fixes in `fce0a22`, committed December 24, 2026 at 17:28 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 22, 2026: Third red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 3 low, 2 informational; 0 open)</summary>

7 findings: 7 fixed, 0 mitigated, 0 accepted, 0 still open.

**Found and done.** There was no critical or high finding. The two medium ones were about one user or page holding up everyone else: a very large page could hold the scanner past its time limit, and one person could slow the app with many large reports. All seven findings were fixed.

**How the app stood.** Access control was the strongest part. Fifteen kinds of request for a website the person had not been given were answered as if it did not exist. Five areas were read and not attacked.

**The websites’ scores.** The faults could delay a scan or leave a very large page unread. None was found that would have turned a failure into a pass.

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| 01 | Medium | **A large page could still hold the scanner past its time limit.** The second audit gave each page a limit of five minutes. Alfa's audit is one long calculation, and it ran in the scanner's own process, so the timer that was to end it could not fire until it was over, and nothing else ran meanwhile: no other page, and no sign of life for the Status page. The time grows faster than the page. With the limit set to 20 seconds, a page of 8,000 links held the process for 43; up to 50,000 elements are let in. | Alfa's audit runs on a thread of its own, which is stopped when the page's time is over, has a memory limit, and is ended when a large page has made it grow. The page is recorded as failed and the scan goes on. A page of 40,000 links is now given up at 20 seconds and holds nothing. Both engines still run on every page, and Alfa's results are the same: 25,989 of them, on the twelve recorded pages, were compared. | Fixed |
| 02 | Medium | **One signed-in person could hold up the app for everyone.** A site's overview, its record and the lists of its checks are worked out from every page's result in one go, during which the server answers nobody. Any account that can see a large site could ask for many at once. With 4,000 pages, 60 requests for the record held every other request for up to 38 seconds and took 1.5 GB of memory, where the container has 512 MB. | These requests take turns, with everything else answered in between, and one account may have 12 waiting. Screens are put together two at a time for each account, with 20 waiting. A CSV download waits its turn for each part of the file, and an account may have three running. Past these numbers a request is refused with a message. The same 60 requests now hold others for 5 seconds at most and take 0.6 GB; 20 hold them for about 1. | Fixed |
| 03 | Low | **The time an answer took told which issue numbers exist.** An issue's details were worked out before access was checked. Someone without access to its site was refused either way, but after about 95 milliseconds for an issue that exists and at once for one that does not. It also let them add to the load of finding 02. | Access is checked first, for issues, pages and scans. Both answers now take under a millisecond. | Fixed |
| 04 | Low | **Sign-in attempts from many IPv6 networks were not limited together.** Failed sign-ins are counted for each IPv4 address or IPv6 /64 network. One customer may hold 65,536 such networks. With 80 sign-ins at once, each from a network of its own, every password was checked, and an ordinary sign-in took 25 times as long. | A /48 network is counted as well, at 100 failures in 15 minutes. At most 32 passwords are checked at once, those of slowed sign-ins included; a new sign-in past that is asked to try again, and is not counted as a failure. | Fixed |
| 05 | Low | **A backup could be read by other accounts of the server.** `a11yblick backup --to` a new folder made the folder and the copy of the scan data readable by every account of the machine. The copy of the accounts was closed to them, but only once it had been written. The backup folder of a standard installation was closed already. | The folder is made for its owner alone, and each copy is closed to others before anything is written to it. A folder that already exists keeps its permissions. | Fixed |
| 06 | Informational | **A stored page address became a link whatever it was.** A page's address was made a link without a look at its scheme. The crawler stores only web addresses, but a scanner that had been taken over could write a `javascript:` one. The app's content security policy should stop such a script from running. | Only http and https addresses become links; any other is shown as text. | Fixed |
| 07 | Informational | **The scanner had no processor limit, though the design said it had.** The design promises processor and memory limits for the scanner's container. It had only the memory limit. The web app and the egress proxy had no limit on processes. | The scanner has half of a container's usual share, so the web app comes first when the server is busy; a share and not a ceiling, so that an idle server is used in full. The other two containers have a limit on processes. The design says what is there. | Fixed |

Audited: commit `1be91c9`; fixes in `f4d3d5c`, committed December 22, 2026 at 20:50 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 21, 2026: Second red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 4 low, 3 informational; 0 open)</summary>

9 findings: 9 fixed, 0 mitigated, 0 accepted, 0 still open.

**Found and done.** This audit asked what a hostile website could do to the scanner. A page with an endless loop could hold it for good, and a website that invents links could fill the database. All nine findings were fixed, and so were the two that the first audit had left open.

**How the app stood.** The sign-in, the role checks, the scanner’s restricted way out and the chained record of scores were in place and were attacked. The containers had not yet run on a server.

**The websites’ scores.** This is the first date from which scores are sealed in the ledger, so that a later change to an entry shows. The software had not yet run for any length of time.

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

Audited: commit `d91fe13`; fixes in `e31d3c7`, committed December 21, 2026 at 21:29 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

</details>

<details>
<summary><strong>December 20, 2026: First red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 7 low, 5 informational; 0 open)</summary>

14 findings: 13 fixed, 1 mitigated (01), 0 accepted, 0 still open.

**Found and done.** The first audit read the whole app before its release and found no way to read another person’s data. The two medium findings concerned sign-in. Thirteen of fourteen findings are fixed. One is reduced: an outsider can still cause an account to be locked for a time.

**How the app stood.** Passwords were stored with Argon2id, every route checked session and role, and the scanner ran without keys in a container whose only way out refuses private addresses.

**The websites’ scores.** Little should be recorded from this date. The scores were trial runs of unreleased software and were not yet sealed in the ledger.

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

Audited: commit `1ff0ebb`; fixes in `efba658`, committed December 20, 2026 at 17:50 UTC. Scope, method, the attacks that did not succeed and the full assessment: [a11yblick.com/security](https://a11yblick.com/security/).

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
