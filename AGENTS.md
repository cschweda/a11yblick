# AGENTS.md

Short orientation for AI coding agents (Claude Code, Codex, Cursor, Gemini CLI, etc.) working on this repository.

If anything here conflicts with `docs/design.md`, the design document wins. It is the single source of truth for architecture and scope.

---

## What this project is

a11yblick is a self-hosted website accessibility monitor. It crawls sites, runs two rule engines (Alfa and axe-core) on every rendered page, checks the outcome with a third that never makes a check pass or fail (IBM's), and reports **one score: the automated WCAG 2.1 A/AA score.**

Status: Phases 0 to 4 are built (`scan-core`, `cli`, `db`, `module-api`, `net-policy`, the worker, the egress proxy, the demo site, the compose stack, the web app, retention, backup/restore/doctor, the operations documents, the corpora and their gates). v1.0.0 was tagged on December 21, 2026, on the maintainer's decision and without the success criteria of design §19 being met: design §16 lists, phase by phase, what has not yet been checked, and nothing may say those checks were passed until they are. `docs/phase-0-report.md` lists the design decisions still open.

## Rules that are not negotiable

1. **Only WCAG 2.1 A/AA can move the score.** Best practices, ARIA Authoring Practices, AAA, WCAG 2.2-only criteria, and every module are recorded but never scored, and are shown only for a site whose settings ask for them (off by default, design §7.7). No composite index.
2. **Never say "compliant."** The UI says "Automated WCAG 2.1 AA score."
3. **Never report a fix that didn't happen.** Only pages with status `scanned` count, and not for what a box in front of the page covered or uncovered. An occurrence on a page that failed, was blocked, was unstable, or wasn't scanned stays open. One that is gone after the tests changed is "no longer reported", not fixed: raise `scanning.revision` when a change to the scanner can take findings away and no other version moves. Firewall challenge pages are never scored. (design §5.2, §8)
4. **Uncertain results don't score.** Can't-tell / incomplete results go to Needs review. They are never counted as passed or failed, and neither is the check they are about: **a check with a question no person has judged a pass counts neither as passed nor as failed** (formula 5, decided December 25, 2026; `packages/db/src/count.ts`, the one place every screen counts by). While a page or site has one about A or AA that nobody has judged a pass, a page that was not read, a page that opened with a box in front that switched the rest off (design §5.15), or a check that did not finish (an image not read, a third engine that gave no answer), it shows 99.9 at most: **100 means nothing is left to do** (design §7.2, decided December 25, 2026). A verdict never makes a check fail, nor pass where no engine passed it; only reviewer-asserted false positives leave the failures, audited and counted.
5. **Scores never change silently.** Versions are stamped on every scan; any change in scoring output needs a ledger re-bless with a written reason.
6. **Both engines always run.** Alfa and axe-core run on every page and are reconciled per design §5.8 (union policy, agreement labels, ACT-based rule trust). Never drop or skip an engine to fix a problem. A site has one score, the combined one; what each engine reports alone is shown beside it (overview, record) for comparison, never in its place, and never averaged. The public summary shows them the same way, as how the score is made (decided December 24, 2026). A third engine, IBM's Equal Access Checker, runs after the score is settled and is a cross-check only (design §5.14): it never makes a test passed or failed, never enters `findings`, the ledger or the engine versions, and what only it reports goes to Needs review, which keeps the page from 100, and the check from counting as passed, until a person settles it.
7. **Fingerprints never include WCAG criteria.** Rule-map changes must not churn issue identity.
8. **No keys in the worker.** The worker runs untrusted page JavaScript; secrets live only in the web container. All worker traffic goes through the egress proxy.
9. **Redact at capture.** Stored snippets never contain form values, emails, or phone numbers.
10. **Self-hosted and private.** No public sign-up; every route needs a session except login, invitation acceptance, token-gated setup, and `/health`. One exception, off until an admin turns it on (design §10.5): the public pages: `/summary` and `GET /api/public/summary`, which carry each chosen site's score, how it is made (tests passed and failed, for the site and for each engine alone), its dates, how many of its pages could not be read or were set aside, and how many parts of its address the settings leave out (counts, never which), why a score with no failure is not 100 (in one word, never how much is left), its score history and a picture of its home page with nothing outlined on it (`GET /api/public/picture/<site>`), and nothing else, `/trust`, `/proof`, `/technical`, `GET /api/public/trust` and `GET /api/public/proof`, which carry what the software is and what its tests measured and none of the instance's data, but for the real pages a superadmin has chosen one by one for `/proof` (none until then): each page's address, site name, scan time, figures, the names of the requirements it fails and a clean picture of it with nothing outlined, never an element, its code or an issue (decided December 24, 2026; `packages/db/src/proof-pages.ts`), and `/status` and `GET /api/public/status`, which carry whether the web app, its database and the scanner are up or down, whether a scan is running, the time and the version, and nothing else. Anything added to `publicSummary()` in `packages/db/src/views.ts` becomes public: no finding, page address, issue count or person other than the named contact goes there, and the tests in `apps/web/test/access.test.ts` and `apps/worker/test/views.test.ts` list its fields exactly.
11. **Respect the v1 cut line** (design §3). New ideas go to design §17, not into v1.
12. **Nothing from any commercial accessibility product** (screenshots, exports, text, layouts) goes into this repo. Comparison notes live in the git-ignored `reference/` folder.

## Stack

- pnpm workspace, Node 24 (`.nvmrc`), TypeScript throughout.
- `apps/web`: Nuxt 4 + Nuxt UI v4 (not Nuxt 3, not Nuxt UI v3). Its server loads `@a11yblick/db` at run time (`server/utils/core.ts`), never by a bundled import. Every route goes through `server/middleware/01.gate.ts`; a new API route needs no session code of its own, but must use `siteOf` / `adminOf` / `superOf` (people, the public summary, deleting a site: a superadmin only) from `server/utils/http.ts` and call `record` for anything it changes. `apps/web/dev/seed.ts` says how to run it locally with real data.
- `apps/worker`: scheduler, crawler, scan runner, module host.
- `packages/scan-core`: stabilization, page status, engines, node identity, normalize, merge, fingerprint, score.
- `corpus/`: W3C ACT test cases, trap pages, recorded real pages (HAR).
- The scan ledger (`packages/db/src/ledger.ts`, design §9.1) is append-only and hash-chained. Never add a code path that updates or deletes an entry, never change what `entryHash` covers once entries exist (it would break every instance's chain), and never move its checkpoints into a database the worker can open.
- `packages/db`: SQLite (WAL) through `node:sqlite`, schema and numbered forward-only migrations, issue lifecycle, queue, shared by web and worker. Accounts, sessions and the audit log are a second database (`src/auth.ts`, `migrations-auth/`) that only web opens.
- `apps/egress-proxy` + `packages/net-policy`: the worker's only way out, and the address policy it shares with the sitemap reader.
- `apps/site`: a11yblick.com, the public landing site. Static pages from one Node script (`src/build.ts`), no packages; `netlify.toml` builds it.
- `apps/demo-site`: invented site with planted issues, for end-to-end checks.
- `deploy/` and `rebuild.sh`: compose stack and the update command.
- `packages/cli`: `a11yblick` command (scan, record, scan-site, status, backup, restore, doctor, admin create).
- `ci/`: the GitHub Action around `a11yblick ci`, which compares a pull request's preview with the live site (`docs/ci.md`, design §17.1). Other repositories use it by commit.
- `packages/module-api`: module contract, harness, dummy module.
- Playwright + Chromium for rendering.

## Conventions

- **`a11yblick.config.ts` is the one place a port, a path, a limit or a default is set.** Never write such a value in code, a compose file, the Dockerfile, a script or a document: add it to the config file and read it from there. Files that cannot import TypeScript are written from it by `pnpm config:sync` (rules in `scripts/config-sync.ts`); `pnpm test` fails when one is out of step. Its `scanning` section changes scan results: rule 5 applies.
- Look up current docs (Context7 or the project's README) before using any library API. Alfa's packages and APIs in particular change; don't guess.
- Engine code stays behind one interface in `scan-core`.
- Every new rule mapping goes in `rule-map/`; unmapped rules are flagged, never guessed.
- Interface: Swiss-inspired, dark mode by default (design §11), in the look shared with audit.icjia.app and accessibility.icjia.app: Archivo and Archivo Black, near-black, thick rules, tracked capital labels. Each block of data stands in a `.panel` (square, flat, thick rule on top; `main.css`). No circular gauges, no card shadows, no promotional modals. `apps/site` (a11yblick.com, built by Netlify from `netlify.toml`) follows it.
- **Explanation pages are written for a sceptical auditor or lawyer who may quote them** (decided December 25, 2026): the public summary, trust, proof, technical and security pages, the evidence page's answers, the shared "What this is" text and all of a11yblick.com. Exact, formal, plain sentences that stand alone when quoted; every "always", "never", "only" and "nobody" checked against the code, with its exceptions beside it; limits stated; no slogans, no rhetorical questions, no unsourced superlatives, no "we" or "you" where the subject can be named. One term for one thing: check, failure, "referred to a person", Needs review. No legal pronouncement: say what a rule or standard uses, link to it, and never say what the law requires of the reader.
- **Wherever a score is shown, the notice that automated tests are only part of a review stands with it** (`HumanReview.vue`, whole or `brief`; decided December 25, 2026). Its words are in `a11yblick.config.ts` (`instance.what.human`), its counts in `rule-map/coverage.json`: after a change to the rule map, `node scripts/coverage-sync.ts`.
- No number on the trust page, the Proof page or the landing site is typed: they come from the database, from `rule-map/proof.json`, which `pnpm gates` writes, from `rule-map/traps.json`, which `node corpus/traps/run.ts --write` writes and the trap gate checks against a fresh run, or from `apps/site/src/example.json` (`scripts/site-example.mjs`). A new trap needs its title, what is wrong and what to fix, in plain words, in `corpus/traps/show.json`.
- Commits: no `Co-Authored-By` trailers for AI tools.

## Before you finish a change

- `pnpm typecheck` and `pnpm test` pass (`pnpm test` builds the web app for its access tests; `pnpm --filter @a11yblick/web typecheck` checks the app's server code).
- `pnpm gates` passes (design §15.2; about five minutes; `node corpus/gates.ts --reuse-act` skips the ACT run while iterating). **CI's Linux run is the one that counts:** the ledger is pinned to it, because servers run Linux. On a Mac a few results differ (`corpus/ledger/log.md`, December 21, 2026).
- If scoring output changed: explain why in the PR, and re-bless the ledger from Linux results: download the `gate-results` artifact of the CI run (kept for a week, whether it passed or failed) into `corpus/.results` (`gh run download <run> -n gate-results -D corpus/.results`), then `node corpus/ledger.ts --bless --reason "…"` and `node corpus/proof.ts`. Never edit `corpus/ledger/ledger.json` or `rule-map/trust.json` by hand.
- If you changed `a11yblick.config.ts`: `pnpm config:sync`, and commit what it rewrote.
- Update `CHANGELOG.md`.
- Security audits: `security/audits.json` is the record (newest first). **Every audit ends with an `assessment` of the whole app for managers and auditors** (decided December 25, 2026). It opens, above any finding, with its `purpose`: what the app is built to do that a doubtful auditor, manager or lawyer would want, and what a score does not show. It is written afresh for each audit, never copied from the last (`audits.test.ts` checks). Then: what is especially strong or unusual with the file that shows it, the questions a careful reader asks, and what is safe today but worth looking into, the single maintainer included. Evidence, not claims; nothing about a named competitor. After adding or changing one, `pnpm audits:sync` and commit the README. `pnpm audits:due` says whether a weekly audit is owed. No critical or high finding ships open.
