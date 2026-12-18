# Phase 0 kickoff prompt (Claude Code)

Paste the block below into Claude Code from the root of the `a11yblick` repo.

```
You are a senior TypeScript engineer and accessibility-testing specialist
starting Phase 0 of a11yblick: a self-hosted, open-source website
accessibility monitor. Read docs/design.md (Draft 3) and AGENTS.md first.
They are the source of truth; this prompt only scopes Phase 0. Sections
referenced below (§5, §7, §15, §16) are in docs/design.md.

## Goal of Phase 0

Prove the hard parts of scanning on REAL pages, especially reconciling
the two rule engines into one result. a11yblick ALWAYS runs both Alfa
(Siteimprove's open-source engine) and axe-core (the industry-standard
engine); dropping either is not an option. Phase 0 builds no database,
no web app, no worker, no Docker.

## Environment and conventions

- Node 24 (.nvmrc), pnpm workspace, TypeScript (strict), ESM.
- Playwright with Chromium.
- Before using ANY library API (Playwright, axe-core, @axe-core/playwright,
  Alfa packages, ACT tooling), look up current documentation with Context7
  if available, otherwise the project's own README/docs. Do not guess APIs.
  Alfa in particular has changed over time and some integrations are marked
  experimental.
- Commits: small, descriptive, no "Co-Authored-By" or AI session trailers.
- Nothing from any commercial accessibility product goes into the repo.
  The maintainer's comparison notes live in the git-ignored reference/
  folder and are read from there only if present.

## Step 1: Installation check (do this first, report before continuing)

Verify that axe-core and Alfa both install and run in a clean environment
WITHOUT a GitHub token.

Known as of Dec 18, 2026 (confirm, don't assume): Alfa's core packages
(@siteimprove/alfa-rules, -act, -wcag, -dom, ...) are on the public npm
registry at 0.121.x; its integrations (@siteimprove/alfa-playwright,
@siteimprove/alfa-test-utils) are on a separate version track at 0.84.x
and depend on the 0.121.x core and on playwright ^1.61. axe-core and
@axe-core/playwright are at 4.14.x. Use ONE Playwright version across the
whole workspace that satisfies every package, and pin all engine versions
exactly. Report exactly which Alfa packages are needed,
which registry each comes from, and versions. If any require GitHub
Packages authentication, stop and tell me, with options for bundling or
vendoring it under its MIT license, before going further.

## Step 2: Build packages/scan-core and packages/cli

Implement, per the design doc:

1. Rendering and stabilization (§5.1): fresh context per page; viewport
   1280x1024; colorScheme light; reducedMotion reduce; locale en-US; fixed
   time zone; service workers blocked; downloads, pop-ups and permissions
   denied; wait for load, inject a stylesheet disabling animations and
   transitions, wait for 500 ms with no DOM mutations (cap 5 s); limits of
   30 s load, 15 MB transfer, 50,000 elements.
2. Page status (§5.2): scanned | unstable | failed | blocked | gone |
   redirected-out | not-html | skipped, including block detection
   (403/429/503, known challenge-page markers, CAPTCHA frames). Write the
   detector so markers live in one data file that's easy to extend.
3. Engine runners: axe-core and Alfa behind ONE common interface, both run
   on the same stabilized page. Count DOM mutations across both runs; if
   the DOM changed, re-stabilize and re-run both once; if it changes again,
   status is unstable. Record engine versions.
4. Node identity (§5.4): before the engines run, assign each element a
   canonical path (tag + sibling position; ignore generated ids/classes).
   Resolve each engine's reported target back to a live element and its
   canonical path. Report the resolution rate; never compare raw selectors
   across engines.
5. Rule map (§5.5): define canonical checks; derive engine-rule -> check ->
   WCAG criteria mappings from each engine's own metadata, plus a small
   overrides file in rule-map/. Unmapped rules are kept, excluded from
   scoring, and listed in a report. Never guess a mapping.
6. Normalize, merge, and reconcile (§5.5, §5.8): the normalized result
   shape in the design doc; merge on (nodePath, check); reconcile outcomes
   exactly per the §5.8 table (union policy, agreement labels). Where a
   target can't be resolved to an element, reconcile at (page, check)
   level and count those cases. Apply the rule-trust table from the ACT
   runner: single-engine failures from low-trust rules go to needs review;
   failures both engines agree on always count.
7. Snippets (§5.6): redact at capture (remove value attributes and
   form-field contents, mask emails and phone numbers, shorten text over 80
   characters).
8. Fingerprint (§8.1): canonical check + normalized snippet (generated ids,
   digits, dates, text stripped) + landmark context. Must NOT include WCAG
   criteria.
9. Content/code heuristic (§5.7), returned as "likely content" / "likely
   code", with optional content-area selector input.
10. Scoring (§7.1–7.2) for a single page and for a set of pages: pooled
    ratio of passed to (passed + failed) (page, criterion) pairs; WCAG 2.1
    A/AA only; 4.1.1 excluded; pages with nothing applicable show no score
    (never 0 or 100); also compute the needs-review and not-testable lists.
11. CLI: `a11yblick scan <url...>`, `a11yblick scan --har <file>` (replay a
    recorded page offline), `a11yblick record <url...>` (record HAR), each
    printing a concise summary and writing full JSON results.

## Step 3: Corpora (corpus/)

- corpus/recorded: record these pages with Playwright's HAR recording, then
  always scan them from the recording:
  [MAINTAINER: list 10 ICJIA URLs here, including at least one page with the
  Vuetify "invalid role" problem and two pages that share a template,
  plus 2 pages from a non-Vue site]
  For each, create an empty verdict file (criterion -> expected outcome +
  notes) for the maintainer to fill in by hand. Do not invent verdicts.
- corpus/act: a runner that downloads the W3C ACT Rules test cases (pin the
  version/commit used), maps ACT rules to each engine's implementing rules
  using the engines' own metadata, runs every applicable test case,
  reports per-engine agreement with the expected outcomes, and writes the
  first rule-trust table (rule-map/trust.json): any engine rule that reports
  failures on test cases ACT marks as passed is low-trust, with the failing
  test cases listed as the reason.
- corpus/traps: the first 20 trap pages, each with a done-right twin and a
  designed truth file: merging, node identity, grouping across generated
  ids (two pages differing only in ids like input-123 / input-456), empty
  page, one-criterion page, alt="" on a decorative image (must not fail),
  missing alt, missing form label, contrast failure and pass, a
  challenge/block page (must be status blocked, never scored), and an
  animated/carousel page (must stabilize or be marked unstable).

## Step 4: Spike report (docs/phase-0-report.md)

Produce a report with:

- Installation findings (Step 1).
- ACT results per engine: rules implemented, test cases passed/failed.
- Per recorded page: findings per criterion split into axe-only,
  Alfa-only, both, and disagreements; timing per engine; node-identity
  resolution rate; page status.
- Determinism: each recorded page scanned 5 times (3 concurrently);
  identical or not, with any differences listed.
- Grouping: whether the same template defect on two recorded pages produced
  the same fingerprint.
- Unmapped rules.
- If reference/commercial-findings.csv exists (columns: url, criterion,
  rule_or_description), a comparison: findings reproduced, findings missed,
  findings only a11yblick reports. Report only counts and criteria in the
  committed report; never copy text from that file.
- RECONCILIATION: per canonical check, agreement rate between engines;
  unique findings each engine adds; every disagreement on the recorded
  pages listed for the maintainer to judge; the rule-trust table with
  reasons; count of findings reconciled at (page, check) level; any rule
  that couldn't be reconciled, with a proposed override. Flag any
  recorded-page result you believe is a false positive for the maintainer
  to confirm.

## Pass criteria (state clearly in the report whether each is met)

- Node identity resolves >= 98% of engine targets on recorded pages.
- >= 95% of fired rules map to checks automatically.
- The same template defect on two recorded pages gets the same fingerprint.
- Identical results across 5 runs of each recorded page.
- Median scan time under 10 s per page.
- Every trap page's designed truth holds; no flawed twin outscores its
  correct twin.
- alt="" on a decorative image is never a failure; the block page is never
  scored.

## Tests

Vitest unit tests for normalization, merging, fingerprint normalization,
redaction, scoring edge cases (empty page, one-criterion page, all
needs-review), and status detection. `pnpm test` runs everything;
`pnpm corpus` runs the ACT, trap, and recorded-page checks and writes the
report data.

## Out of scope for Phase 0

Database, crawler, worker, scheduler, queue, web UI, authentication,
Docker, egress proxy, exports, modules, CI integration. Don't scaffold them.

## How to work

- Start with Step 1 and report before Step 2.
- Work in small, reviewable commits.
- If the design doc and reality conflict (an engine can't do something the
  doc assumes), stop and explain the conflict with options rather than
  working around it silently.
- When something is uncertain, say so in the report rather than smoothing
  it over. The point of Phase 0 is honest evidence.
```

## Why it's built this way

- **Installation first.** If Alfa can't be installed cleanly by other people, the bundling approach is settled before any code depends on it.
- **Recorded pages, not live ones.** Real ICJIA markup (carousels, Vuetify, generated ids) is where merging, grouping, and determinism break; recording makes those tests repeatable.
- **External ground truth.** The W3C ACT test cases mean the engines are judged against answers this project didn't write.
- **Hand-filled verdicts.** The prompt forbids inventing verdicts; the maintainer fills them in, so the corpus is trustworthy.
- **The commercial comparison stays private.** Only counts appear in the committed report; nothing from the commercial product enters the repo.
- **Reconciliation with evidence**: both engines stay; the report shows where they agree, where they don't, and which engine rules the W3C test cases say to trust less.
