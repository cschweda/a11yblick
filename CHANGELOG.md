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
- Design: admins add and delete sites in the app, with no outside party involved (§10.2, §11.2).
- Design: every site shows when it was last scanned, when the next scan starts, and while a scan runs, its progress and estimated time left (§6.4, §11.2).
- Design: `./rebuild.sh` is the one update command, building on the server, with a backup first and a return to the previous images if the health check fails; no process manager and no automatic deploys (§13.2).
- Design: both engines' results are shown side by side with differences explained (§5.8); stabilization additions (§5.1, §5.3).
