![a11yblick — open-source accessibility monitoring for one site or many](.github/assets/og-image.png)

# a11yblick

[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE) ![Status: pre-release](https://img.shields.io/badge/status-pre--release-lightgrey) ![Node 24](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white) ![Nuxt 4](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white) ![Audits: WCAG 2.1 AA](https://img.shields.io/badge/audits-WCAG%202.1%20AA-blue)

**Open-source accessibility monitoring for one site or many. Everything you expect from a commercial accessibility monitor — free, on your own server.**

**Project site:** https://a11yblick.com · **Source:** https://github.com/cschweda/a11yblick

a11yblick crawls your websites on a schedule, checks every page with open-source rule engines ([Alfa](https://github.com/Siteimprove/alfa) and [axe-core](https://github.com/dequelabs/axe-core)), and reports **one score: the automated WCAG 2.1 A/AA score** — the standard required by [ADA Title II](https://www.ada.gov/resources/2024-03-08-web-rule/) and [Illinois IITAA 2.1](https://doit.illinois.gov/initiatives/accessibility.html). It groups repeated defects into single fixes, tells you whether each is a **content fix** (for editors) or a **code fix** (for developers), and tracks what's new and what's fixed.

- **Free.** No license fees, subscriptions, or per-page pricing.
- **Open source.** MIT licensed.
- **Self-hosted.** Run your own private instance with Docker Compose; your data stays on your server.
- **Private by default.** Every instance requires login. No public sign-up.
- **Honest.** One score, a published formula, and accuracy tested against the W3C's own ACT test cases.

> **Status: pre-release.** Everything planned for v1 is built and passes its tests and accuracy gates, but it has not yet run on a real server or been checked against pages judged by a person. v1.0 is not tagged. The plan is in [docs/design.md](docs/design.md); what has and has not been checked, phase by phase, is in its section 16.

---

## What it looks like

The app, with the demonstration site that ships with it:

| | |
|---|---|
| ![A site's overview: a large score with what it is made of written underneath, results needing review, and the scan controls](.github/assets/screens/overview.png) | ![Issues grouped under the WCAG success criterion they fail, with pages, elements and which engine found each](.github/assets/screens/issues.png) |
| **A site's overview.** One number, set large, and what it is made of. | **Issues**, grouped under the success criterion they fail. Click through to every page and element, or download the full report as CSV. |
| ![One issue: what is wrong, how to fix it, which engine found it and every page it is on](.github/assets/screens/issue.png) | ![One page: its status, failing criteria and the elements behind each open issue](.github/assets/screens/page.png) |
| **One issue.** What is wrong, how to fix it, whose it is, and where. | **One page.** Every element behind every open issue, and both engines' results side by side. |
| ![Every WCAG 2.1 A and AA success criterion and how the site stands on each](.github/assets/screens/criteria.png) | ![The "Can I trust this?" page: counts read from the running instance](.github/assets/screens/trust.png) |
| **Success criteria.** Failing, passing, needs review, or not testable by a machine. | **Can I trust this?** Live counts from the instance, the two engines explained, and what the test suite measured. |
| ![All sites with their scores, trends, open issues and scan status](.github/assets/screens/sites.png) | ![The landing site at a11yblick.com](.github/assets/screens/landing.png) |
| **Sites.** Every site you monitor, on one screen. | **[a11yblick.com](https://a11yblick.com)**, the public site (`apps/site`, on Netlify). |
| ![The public summary: each chosen site's score, its change over time, and the two engines behind it, open without signing in when an admin turns it on](.github/assets/screens/summary.png) | |
| **The public summary** (off until an admin turns it on). Scores and their change over time, for people without an account. | |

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
- **Swiss-inspired interface**, dark mode by default with a light mode toggle, fully keyboard accessible.

### A note on scores

Automated testing finds a portion of accessibility barriers, not all of them. A score of 100 means no automated failures were found. It does not mean a site conforms to WCAG, and a11yblick never claims it does.

## After v1

In rough order: CI/CD checks that fail a build on *new* issues · AI-ready fix packs for developers and task lists for content editors · scanning pages behind a login · two-factor sign-in and email · a one-command installer · page groups · a Best practices module · a public single-page checker on a11yblick.com · keyboard, reflow, and text-spacing checks · Documents, Links, SEO, Readability, and Spelling modules.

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

Nuxt 4 + Nuxt UI · Node.js 24 · TypeScript · pnpm · SQLite · Playwright + Chromium · Docker Compose + Caddy · Inter typeface

## Roadmap to v1

| Phase | Deliverable |
|---|---|
| 0 | Engine spike: reconcile Alfa and axe-core on recorded real pages and W3C ACT test cases |
| 1 | Data model, issue lifecycle, single-site scans, accuracy gates in CI |
| 2 | Worker, crawler, queue, incremental scans, network safety, Docker Compose |
| 3 | Web app: login, dashboards, review, CSV exports |
| 4 | History, backups, operations docs, **v1.0** |

All five phases are built. What is left before v1.0 is not code: the first real deployment, and the three tests below.

v1 is done when ICJIA's sites have been monitored for four straight weeks without intervention, with results trusted over the commercial tool's on the comparison pages, and a second person has installed it from the docs alone.

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md) — how to help, including how to report a false positive.
- [SECURITY.md](SECURITY.md) — report vulnerabilities privately.
- [AGENTS.md](AGENTS.md) — rules for AI coding agents working on this repo.

## License

[MIT](LICENSE) © 2026 Christopher Schweda. Third-party licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

a11yblick is an independent project. It is not affiliated with, sponsored by, or endorsed by Siteimprove A/S or Deque Systems, Inc. Siteimprove, axe, and axe-core are trademarks of their respective owners.
