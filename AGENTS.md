# AGENTS.md

Short orientation for AI coding agents (Claude Code, Codex, Cursor, Gemini CLI, etc.) working on this repository.

If anything here conflicts with `docs/design.md`, the design document wins. It is the single source of truth for architecture and scope.

---

## What this project is

a11yblick is a self-hosted website accessibility monitor. It crawls sites, runs two rule engines (Alfa and axe-core) on every rendered page, and reports **one score: the automated WCAG 2.1 A/AA score.**

Status: design phase. Phase 0 (engine spike) is next: see `docs/kickoff-phase-0.md`.

## Rules that are not negotiable

1. **Only WCAG 2.1 A/AA can move the score.** Best practices, ARIA Authoring Practices, AAA, WCAG 2.2-only criteria, and every module are reported but never scored. No composite index.
2. **Never say "compliant."** The UI says "Automated WCAG 2.1 AA score."
3. **Never report a fix that didn't happen.** Only pages with status `scanned` count. An occurrence on a page that failed, was blocked, was unstable, or wasn't scanned stays open. Firewall challenge pages are never scored. (design §5.2, §8)
4. **Uncertain results don't score.** Can't-tell / incomplete results go to Needs review. Reviewer verdicts never change the automated score; only reviewer-asserted false positives leave it, audited and counted.
5. **Scores never change silently.** Versions are stamped on every scan; any change in scoring output needs a ledger re-bless with a written reason.
6. **Both engines always run.** Alfa and axe-core run on every page and are reconciled per design §5.8 (union policy, agreement labels, ACT-based rule trust). Never drop or skip an engine to fix a problem; never show per-engine scores.
7. **Fingerprints never include WCAG criteria.** Rule-map changes must not churn issue identity.
8. **No keys in the worker.** The worker runs untrusted page JavaScript; secrets live only in the web container. All worker traffic goes through the egress proxy.
9. **Redact at capture.** Stored snippets never contain form values, emails, or phone numbers.
10. **Self-hosted and private.** No public sign-up; every route needs a session except login, invitation acceptance, token-gated setup, and `/health`.
11. **Respect the v1 cut line** (design §3). New ideas go to design §17, not into v1.
12. **Nothing from any commercial accessibility product** (screenshots, exports, text, layouts) goes into this repo. Comparison notes live in the git-ignored `reference/` folder.

## Stack

- pnpm workspace, Node 24 (`.nvmrc`), TypeScript throughout.
- `apps/web`: Nuxt 4 + Nuxt UI v4 (not Nuxt 3, not Nuxt UI v3).
- `apps/worker`: scheduler, crawler, scan runner, module host.
- `packages/scan-core`: stabilization, page status, engines, node identity, normalize, merge, fingerprint, score.
- `corpus/`: W3C ACT test cases, trap pages, recorded real pages (HAR).
- `packages/db`: SQLite (WAL), schema and numbered migrations, shared by web and worker.
- `packages/cli`: `a11yblick` command (scan, record, scan-site, admin, backup, restore, doctor).
- Playwright + Chromium for rendering.

## Conventions

- Look up current docs (Context7 or the project's README) before using any library API. Alfa's packages and APIs in particular change; don't guess.
- Engine code stays behind one interface in `scan-core`.
- Every new rule mapping goes in `rule-map/`; unmapped rules are flagged, never guessed.
- Interface: Swiss-inspired, dark mode by default (design §11). No circular gauges, no card shadows, no promotional modals.
- Commits: no `Co-Authored-By` trailers for AI tools.

## Before you finish a change

- `pnpm test` passes.
- Accuracy gates pass (design §15) once they exist.
- If scoring output changed: explain why in the PR, and re-bless the ledger with `--reason`.
- Update `CHANGELOG.md`.
