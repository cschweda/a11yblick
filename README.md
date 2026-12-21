![a11yblick: a commercial-grade accessibility scanner for websites. Scans a web page or a whole website against WCAG 2.1 A and AA. Free, open source, on your own server.](.github/assets/og-image.png)

# a11yblick

[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE) ![Status: version 1.0](https://img.shields.io/badge/status-version%201.0-green) ![Node 24](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white) ![Nuxt 4](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white) ![Audits: WCAG 2.1 AA](https://img.shields.io/badge/audits-WCAG%202.1%20AA-blue)

**a11yblick is a commercial-grade accessibility scanner for websites.** It scans a single web page or crawls a whole website, tests every page against WCAG 2.1 A and AA with two rule engines, and reports one score, with every problem it found and how to fix it. It scans web pages and websites, not files: to check an individual file, use [audit.icjia.app](https://audit.icjia.app/).

**No AI is used.** Every check is a fixed, published rule: deterministic, rule-based testing by two open-source engines. No page, finding or address is sent to an AI service or used to train one. Findings are kept in your instance's own private database, behind a sign-in.

**Everything you expect from a commercial accessibility monitor — free, open source, on your own server.**

**Project site:** https://a11yblick.com · **Source:** https://github.com/cschweda/a11yblick

a11yblick crawls your websites on a schedule, checks every page with open-source rule engines ([Alfa](https://github.com/Siteimprove/alfa) and [axe-core](https://github.com/dequelabs/axe-core)), and reports **one score: the automated WCAG 2.1 A/AA score** — the standard required by [ADA Title II](https://www.ada.gov/resources/2024-03-08-web-rule/) and [Illinois IITAA 2.1](https://doit.illinois.gov/initiatives/accessibility.html). It groups repeated defects into single fixes, tells you whether each is a **content fix** (for editors) or a **code fix** (for developers), and tracks what's new and what's fixed.

- **Free.** No license fees, subscriptions, or per-page pricing.
- **Open source.** MIT licensed.
- **Self-hosted.** Run your own private instance with Docker Compose; your data stays on your server.
- **Private by default.** Every instance requires login. No public sign-up.
- **Honest.** One score, a published formula, and accuracy tested against the W3C's own ACT test cases.

> **Status: version 1.0, released December 21, 2026.** Everything planned for v1 is built and passes its tests and accuracy gates, and a first instance has been monitoring real sites on a real server since December 2026. It was released on the maintainer's decision, after that use, and not because the four tests first set for it were met: it has not yet run unattended for four weeks, its findings have not yet been checked against pages judged by a person, and nobody but the maintainer has installed it. It is maintained by one person. Releases are in the [changelog](CHANGELOG.md). The plan is in [docs/design.md](docs/design.md); what has and has not been checked, phase by phase, is in its section 16.

---

## What it looks like

The app in its default dark mode, with the demonstration site that ships with it. No screen here shows a real site.

| | |
|---|---|
| ![A site's overview: a score of 77.9 set large, a note that every one of the 19 pages was read, the checks behind the figure, when the site was last scanned and the buttons to scan it now](.github/assets/screens/overview.png) | ![Issues grouped under the WCAG success criterion they fail: each with the address of the page it is on, its pages, elements, which engine found it, and a Scan again button](.github/assets/screens/issues.png) |
| **A site's overview.** One number, set large, and the checks it is made of. Last scan, next scan, and **Scan now** so nobody waits for the schedule. | **Issues**, grouped under the success criterion they fail, each with the exact page it is on and a **Scan again** button for when it has been fixed. Every row opens; the full report downloads as CSV. |
| ![One issue: what is wrong, how to fix it, a button to scan its pages again, the addresses of the pages it is on, the WCAG 2.1 success criterion it breaks linked to the W3C, and the rule of each engine that reported it](.github/assets/screens/issue.png) | ![One page's report: 3 success criteria failed in red and 7 passed in green, a bar showing the share, a button to scan the page again, and the list of what failed](.github/assets/screens/page.png) |
| **One issue.** What is wrong, how to fix it, the pages it is on, **Scan its pages again**, the WCAG 2.1 rule it breaks (linked to the W3C), and what each engine says, with each engine's own rule. | **One page.** Every element behind every open issue, and both engines' results side by side. |
| ![Every WCAG 2.1 A and AA success criterion and how the site stands on each](.github/assets/screens/criteria.png) | ![Each engine's own results: Alfa alone and axe-core alone, check by check, beside what the score counts](.github/assets/screens/engines.png) |
| **Success criteria.** Failing, passing, needs review, or not testable by a machine. | **Each engine's own results.** What Alfa and axe-core each reported alone, check by check, beside what the score counts and why they differ. |
| ![A site's record: the combined score with its checks, and each engine's own figure with its checks, each given as passed over settled](.github/assets/screens/record.png) | ![The audit report: a top sheet with the site, the standard, the scan, the engines and the score, made to print and sign](.github/assets/screens/report.png) |
| **The record**, for auditors, counsel and managers. The score and each engine's own figure, each as passed checks over checks settled, so nobody mistakes the score for an average. | **The audit report.** A top sheet to sign, then every test, every page and every figure. Made to print, staple and hand over. |
| ![All sites with their scores, trends, open issues and scan status](.github/assets/screens/sites.png) | ![The status page: all systems operational, each part with its state, scans running now and in the last 24 hours](.github/assets/screens/status.png) |
| **Sites.** Every site you monitor, on one screen. | **Status.** Operational, degraded or outage, for the web app, the database and the scanner, with the scans behind each figure. A dot in the top bar shows it on every screen. |
| ![Admin, People: accounts with their roles, and the form that invites someone by email](.github/assets/screens/people.png) | ![The Security page: each red team and blue team audit with its findings and what was done](.github/assets/screens/security.png) |
| **People.** Four roles: Superadmin, Admin, Editor, and Auditor (reads everything, starts nothing, downloads nothing). No public sign-up; people are invited, by email where the instance has it set up. | **Security.** Every red team and blue team audit, each finding and its fix, with the file it was in. |
| ![The "Can I trust this?" page: counts read from the running instance](.github/assets/screens/trust.png) | ![The public summary: a chosen site's score, its change over time, pages tested and when, open without signing in when an admin turns it on](.github/assets/screens/summary.png) |
| **Can I trust this?** Live counts from the instance, the two engines explained, and what the test suite measured. | **The public summary** (off until an admin turns it on). Scores and their change over time, for people without an account. Nothing else is public. |
| ![The landing site at a11yblick.com](.github/assets/screens/landing.png) | ![The sample reports on a11yblick.com, with a guided tour](.github/assets/screens/samples.png) |
| **[a11yblick.com](https://a11yblick.com)**, the public site (`apps/site`, on Netlify). | **[Sample reports](https://a11yblick.com/samples/)** from a real scan of an invented site, with a guided tour. Every row opens. |

---

## What v1 does

- **Monitors many sites** from their sitemaps, with link-following fallback, scope rules, and page caps — from 10-page sites to 2,000+.
- **Full and incremental scans**: weekly full scans, nightly checks of new and changed pages, rescans of specific URLs, and instant single-page spot checks.
- **Live scan status**: progress, pages per hour, estimated finish, and a fair queue — a rescan requested mid-scan waits its turn and starts automatically.
- **One honest score**, pooled across pages by WCAG success criterion, with a published formula. Shown with how many pages it covers, what automation can't test, and any items a reviewer removed as false positives.
- **Never a false "fixed."** An issue is fixed only when its pages were successfully rescanned and it's gone. Pages that time out, are blocked by a firewall, or weren't scanned prove nothing — and firewall challenge pages are never scored.
- **Success-criterion view** of every WCAG 2.1 A/AA criterion: failing, passing, needs review, not applicable, or not testable automatically.
- **Two engines, one answer**: every page is checked by both Alfa (Siteimprove's open-source engine) and axe-core (the industry standard). Their findings are reconciled into one score; every issue shows which engine found it and each engine's rule ID, and engine rules that fail the W3C's own test cases are trusted less.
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
- **Contrast measured.** Where an engine cannot decide a contrast result, the colors are measured on the rendered page and shown to the reviewer as evidence.
- **A record for auditors**: a per-site record, a print-and-sign audit report, and an admin screen that answers an auditor's questions from the database.
- **A scan ledger that cannot be quietly changed**: every page result is appended to a hash-chained ledger, kept for seven years by default.
- **Four roles** (Superadmin, Admin, Editor, Auditor), invitations by email, and an audit log of who did what.
- **A status page** and a status dot on every screen: operational, degraded or outage.
- **A public summary**, off by default: the chosen sites' scores and their history, and nothing else.
- **Swiss-inspired interface**, dark mode by default with a light mode toggle, fully keyboard accessible.

### A note on scores

Automated testing finds a portion of accessibility barriers, not all of them. A score of 100 means no automated failures were found. It does not mean a site conforms to WCAG, and a11yblick never claims it does.

## After v1

In rough order: CI/CD checks that fail a build on *new* issues · AI-ready fix packs for developers and task lists for content editors · scanning pages behind a login · two-factor sign-in · a one-command installer · page groups · a Best practices module · a public single-page checker on a11yblick.com · keyboard, reflow, and text-spacing checks · Documents, Links, SEO, Readability, and Spelling modules.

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

a11yblick is audited by a red team (attack it) and a blue team (fix what was found) each week in which its code has changed; `pnpm audits:due` says whether one is owed. Every audit is listed here, newest first, with each finding and what was done about it. The same record is on the Security page of a running instance and at [a11yblick.com/security](https://a11yblick.com/security/). To report a problem, see [SECURITY.md](SECURITY.md).

<!-- audits:start (written by pnpm audits:sync from security/audits.json; do not edit by hand) -->

<details open>
<summary><strong>December 20, 2026: First red team and blue team audit</strong> (0 critical, 0 high, 2 medium, 7 low, 5 informational; 2 open)</summary>

No critical or high finding. Two medium and seven low findings; all nine are fixed or mitigated in this release. One residual risk is accepted and stated.

- **Audited:** commit `1ff0ebb`; fixes in `efba658`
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
| 13 | Informational | **Images and build actions are pinned by tag, not by digest.** The base images and the GitHub Actions used in CI are named by version tag. A tag can be moved by its publisher. | Not changed in this release. Planned: pin by digest and commit, with automated update requests. | Open |
| 14 | Informational | **The sign-in limit counts single addresses.** An attacker with a whole IPv6 network has as many addresses as they like; only the lock on the account then holds. | Not changed in this release. The account lock is the control that matters here; grouping IPv6 addresses by network is planned. | Open |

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

a11yblick is an independent project. It is not affiliated with, sponsored by, or endorsed by Siteimprove A/S or Deque Systems, Inc. Siteimprove, axe, and axe-core are trademarks of their respective owners.
