# Changelog

All notable changes to a11yblick are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

Any release that changes scores says so under **Scoring**, with the reason.

## [Unreleased]

### Added

- Design document (`docs/design.md`), Draft 3: v1 cut line, precise scoring and issue lifecycle, page status and block detection, security model with egress proxy, content/code labels, accuracy program with W3C ACT test cases and recorded pages, and permanent reconciliation of the Alfa and axe-core engines.
- Phase 0 kickoff prompt (`docs/kickoff-phase-0.md`).
- README, MIT license, third-party notices, security policy, contributing guide, agent guide.
- Social preview image (`.github/assets/og-image.png`).
- Node 24 pin (`.nvmrc`), `.gitignore`, `.editorconfig`, Prettier config, Dependabot config.
- **Phase 0 (engine spike).**
  - `packages/scan-core`: rendering with fixed emulation, stabilization, page status and block detection, both engines (Alfa 0.121.0, axe-core 4.14.1) behind one interface, node identity by canonical path, normalization, merge and reconciliation, fingerprints, snippets redacted at capture, content/code labels, scoring (formula 1).
  - `packages/cli`: `a11yblick scan <url>`, `scan --har <file>`, `record <url>`.
  - `rule-map/`: canonical checks named after W3C ACT rules, the derived rule map with an unmapped-rule report, overrides with reasons, and the first ACT-based rule-trust table.
  - `corpus/`: W3C ACT test-case runner (pinned to one commit of the W3C repository), 24 trap pages with done-right twins and designed truths, and the recorded-page runner (recordings and verdicts to be supplied by the maintainer). `pnpm corpus` runs all three and writes `docs/phase-0-report.md`.
  - **Alfa and axe-core side by side.** Every page result carries each engine's own outcome per criterion, whether the two are identical, and for each difference what it is and how to reconcile it. The CLI prints it; the report has a section for it. Outcomes and counts only: there is still one score.
  - **Single-page apps.** The scan waits for the page's own requests before testing, so a page that is an empty shell until its API answers is scanned with its content. Recordings are made after the same wait, and a replayed API call whose body carries a timestamp is answered from the closest recorded body. Each result says how many requests were still open, approximated, or unanswered.
  - Stabilization also scrolls the page through once (lazy content) and fires timers due in the next five seconds before the engines run, and stored results are sorted, so the same page gives the same result every time.
  - Unit tests (Vitest), including Chromium-backed tests for redaction, node identity, hydration and replay.
- **Phase 1 (data model, single-site scan, gates).**
  - `packages/db`: SQLite through Node's built-in driver (WAL), numbered forward-only migrations, backup. Sites, scans, pages, attempts, results, checks, issues, occurrences, review items.
  - **Issue lifecycle** (design §8): an occurrence is `fixed` only when its page was scanned again successfully and it was not there; a page that failed, was blocked, was unstable or was not visited changes nothing; a page that is gone moves its occurrences to `page-gone`; a defect that comes back reopens its issue as `regressed`; an element that only moved is the same occurrence. A reviewer's false positive leaves the score and is counted beside it.
  - `a11yblick scan-site --sitemap <url> --max <n>`: scans a site one page at a time into the database. Scanning again creates no duplicates.
  - Sitemap reader (indexes, gzip, plain lists) and URL normalization. It reads sitemap files only from the site's own host, refuses private and local addresses unless the site is declared local, connects to the address it checked, caps the response at 50 MB while streaming, and parses in linear time.
  - `packages/module-api`: the module contract, a harness in which a module cannot change a score or stop a scan, and a dummy module.
  - **Gates** (`pnpm gates`, and in CI): ACT conformance and rule trust, trap truths, score ledger, legal basis, lifecycle, grouping. The **score ledger** pins every corpus result and the trust table; a change fails until re-blessed with a written reason, logged in `corpus/ledger/log.md`. The ACT run no longer rewrites `rule-map/trust.json` by itself.
  - GitHub Actions workflow running typecheck and all gates.
- **Phase 2 (worker, crawler, queue, network safety, compose).**
  - `apps/worker`: crawler (sitemaps, link following, scope patterns, depth and page caps, robots.txt per RFC 9309 with a recorded admin override), full, incremental and URL-list scans, the queue rules of design §6.3, calendar schedules, live status with pages per hour and time left, stall detection, pause and alert when more than 10% of pages are blocked, cancel, browser recycling, and resume after the worker is killed.
  - `apps/egress-proxy` and `packages/net-policy`: the worker's only way out. Names are resolved by the proxy, every address is checked, and the connection goes to the address that was checked; private, loopback, link-local, carrier-grade NAT and metadata addresses are refused, including redirects, subresources, WebSockets and DNS rebinding.
  - `apps/demo-site`: an invented library site with planted, known issues, for checking an installation end to end.
  - `deploy/`: one Dockerfile, compose files for Caddy or an existing Nginx, a demo profile. The worker's network is isolated from the internet and from the host; the worker has no capabilities, a read-only file system and no secrets, and proves Chromium's sandbox is on before it scans.
  - `./rebuild.sh`: the one update command (preflight, backup, pull, build, start, health check, return to the previous images on failure).
  - `a11yblick status` and `a11yblick backup`.
  - Accounts database (`packages/db/src/auth.ts`), separate from the scan data and out of the worker's reach: Argon2id passwords checked against a list of breached ones, sign-in limits per address and per account with lockout, sessions with idle and absolute lifetimes, roles and per-site access, copy-link invitations, the one-time setup token, audit log.
- Design: admins add and delete sites in the app, with no outside party involved (§10.2, §11.2).
- Design: every site shows when it was last scanned, when the next scan starts, and while a scan runs, its progress and estimated time left (§6.4, §11.2).
- Design: `./rebuild.sh` is the one update command, building on the server, with a backup first and a return to the previous images if the health check fails; no process manager and no automatic deploys (§13.2).
- Design: both engines' results are shown side by side with differences explained (§5.8); stabilization additions (§5.1, §5.3).
