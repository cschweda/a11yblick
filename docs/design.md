# a11yblick — Design

**Self-hosted, open-source website accessibility monitoring**
Author: Christopher Schweda · **Draft 3** · December 18, 2026
Repo: https://github.com/cschweda/a11yblick · Project site: https://a11yblick.com

Draft 3 rewrites Draft 2 after an adversarial review. The biggest changes: a hard **v1 cut line**, a precise scoring and issue-lifecycle spec, a stronger security model, content-vs-code ownership, external ground truth (W3C ACT test cases and recorded real pages), and deferral of everything not needed to monitor real sites well. See §22 for the full list.

---

## Contents

1. Summary
2. Principles
3. Scope: v1 and after
4. Architecture
5. Scanning a page
6. Crawling and scanning a site
7. Scoring
8. Issues and their lifecycle
9. Data model
10. Security
11. Interface
12. Exports
13. Deployment and operations
14. Server sizing
15. Accuracy program
16. Phases
17. After v1: features in order
18. Risks
19. Success criteria, maintenance, and sustainability
20. Naming, branding, and licensing
21. Open decisions
22. Changes from Draft 2

---

## 1. Summary

a11yblick monitors websites for accessibility. You add sites, it crawls them on a schedule, checks every page with open-source rule engines, and reports **one score: the automated WCAG 2.1 A/AA score**, the standard required by ADA Title II and Illinois IITAA 2.1. It groups repeated defects into single fixes, says whether each one is a content fix or a code fix, and tracks what's new and what's fixed.

It is **self-hosted software**, not a service. Each organization runs its own private instance with Docker Compose on its own server. Every instance requires login.

- **a11yblick.com**: landing page and docs (static).
- **app.a11yblick.com**: the maintainer's own private instance.

**v1 is done when** ICJIA's own sites are monitored on app.a11yblick.com for two consecutive weeks without manual intervention, with results the maintainer trusts more than the commercial tool's on the comparison pages, and a second person has installed a working instance from the docs alone (§19).

---

## 2. Principles

These are rules, not aspirations. Code review and the accuracy gates (§15) enforce them.

1. **One score.** Only automated WCAG 2.1 Level A and AA results affect it. Nothing else (best practices, ARIA Authoring Practices, AAA, WCAG 2.2-only criteria, SEO, readability, spelling, content freshness) ever raises or lowers it. There is no composite index and no adjustable "site target."
2. **Never claim conformance.** The score is called "Automated WCAG 2.1 AA score." 100 means nothing is left to do (§7.2), and is still not a claim of conformance. Every score is shown with how many criteria automation can't test.
3. **Never report a fix that didn't happen.** An issue is fixed only when the pages it was on were successfully rescanned and it's gone, by the same tests that found it (§8.3). A page that failed, was blocked, or wasn't scanned proves nothing.
4. **Uncertain results are neither passed nor failed.** Engine "can't tell" / "incomplete" results go to Needs review, and their check counts as not yet passed until a person settles it (§7.2).
5. **Scores never change silently.** Engine, rule-map, and formula versions are recorded on every scan; changes to scoring behavior require a written reason in the score ledger (§15).
6. **Private by default.** No public sign-up, no anonymous access.
7. **The app passes its own scan**, in dark and light mode, and works fully by keyboard.
8. **Boring technology.** One server, SQLite, Docker Compose. A single maintainer must be able to run it.

### Positioning

- **Free:** no license fees, subscriptions, or per-site/per-page pricing. Self-hosting still takes some upkeep; say "no fees," never "no maintenance."
- **Open source:** MIT.
- **Built on two open-source engines, reconciled:** Alfa (MIT; the open-source engine developed by Siteimprove, so its rule IDs match what Siteimprove users see) and axe-core (MPL 2.0, developed by Deque). **Both are permanent.** a11yblick's job is to reconcile them into one result (§5.8).
- **Self-hosted:** your scan data stays on your server.

**Required disclaimer** (README, landing page, app About page):
> a11yblick is an independent project. It is not affiliated with, sponsored by, or endorsed by Siteimprove A/S, Deque Systems, Inc. or IBM. Siteimprove, axe, and axe-core are trademarks of their respective owners.

---

## 3. Scope: v1 and after

**The cut line.** Anything not in the v1 column waits until v1.0 ships, no matter how good the idea is.

| Area | v1 (Phases 0–4) | After v1 (§17) |
|---|---|---|
| Scanning | Public pages; desktop viewport; light color scheme; Alfa and axe-core on every page, reconciled | Pages behind a login (form, session, HTTP Basic); dark-scheme and mobile passes; keyboard, reflow, and text-spacing checks |
| Sites | Many sites per instance; sitemaps + link fallback; scope rules; page caps; full and incremental scans; single-page spot checks | Page groups; pause windows; template sampling; deploy hooks |
| Results | One score; Level A/AA breakdown; success-criterion table; issues grouped by fingerprint; content/code labels; Needs review; history; false-positive marking | Guided human review checklists; evidence report |
| Exports | CSV: issues, occurrences, pages, success criteria | XLSX/JSON; AI fix packs with source hints; content task lists |
| Access | Local accounts, Argon2id, login rate limiting and lockout, sessions, roles (superadmin/admin/editor/auditor), per-site access, first-run setup token, copy-link invitations, audit log | Two-step sign-in (built in 1.0.48, §10.2); SMTP email (invitations, digests); email-domain and IP allowlists; OIDC SSO |
| Deployment | Docker Compose (Caddy or existing Nginx), in-container admin CLI, backup/restore, forward-only migrations | `npx create-a11yblick` installer and bootstrap script; DigitalOcean 1-Click |
| Integration | — | CI CLI + GitHub Action; API tokens; MCP server |
| Public | Static landing page | Public single-page checker (paste-HTML first, then URL) |
| Modules | Contract and test harness only | Best practices, Documents (via File Accessibility Audit fleet API), Links, SEO, Readability, Spelling |

**Known v1 gaps** (documented in the UI and README): desktop viewport only; light color scheme only; no pages behind logins; no keyboard-interaction checks; English UI only.

---

## 4. Architecture

```
                 ┌───────────────────────────────────────────────────────────┐
                 │            Your server (e.g. DigitalOcean droplet)         │
  Browser ──────▶│  caddy (HTTPS)  ──▶  web: Nuxt 4 app + API                 │
                 │                        │  holds the encryption key          │
                 │                        │  serves scan-scoped secrets to     │
                 │                        │  the worker over the internal API  │
                 │                        ▼                                   │
                 │                 SQLite (WAL), shared volume                │
                 │                        ▲                                   │
                 │                        │                                   │
                 │  worker: scheduler, crawler, scanner (no keys)             │
                 │     └─ Chromium (sandboxed, non-root)                      │
                 │            │ all traffic                                   │
                 │            ▼                                               │
                 │  egress-proxy: resolves DNS, pins IPs, blocks private/     │
                 │  loopback/link-local/metadata ranges ──────────▶ internet  │
                 └───────────────────────────────────────────────────────────┘
```

### Components

| Component | Responsibility |
|---|---|
| `caddy` | TLS (Let's Encrypt) and reverse proxy. The only service with published ports. (An Nginx variant of the compose file omits it for servers that already run Nginx.) |
| `web` | Nuxt 4 + Nuxt UI dashboard and API; authentication; enqueues scans; the only holder of the encryption key and session secret |
| `worker` | Scheduler, crawler, page scanner. Has no keys. Its network is internal-only; it reaches the internet only through the egress proxy |
| `egress-proxy` | Forward proxy that does its own DNS resolution and refuses connections to non-public addresses (as built: a small proxy of our own in `apps/egress-proxy`, sharing its address policy with the sitemap reader; see §10.1) |
| SQLite | One database file on a local volume, WAL mode, `busy_timeout` set; written by web (sessions, settings, audit) and worker (scan results) |

### Repo layout (pnpm workspace)

```
a11yblick/
  apps/web/              Nuxt 4 + Nuxt UI dashboard and API
  apps/worker/           scheduler, crawler, scan runner, module host
  packages/scan-core/    page stabilization, engines, node identity, normalize, merge,
                         fingerprint, page status, scoring
                         ("/light": the parts that load no engine, for what only reads)
  packages/db/           schema, forward-only migrations, queries (web + worker)
  packages/module-api/   module contract types + harness
  packages/cli/          a11yblick command (scan, scan-site, admin, backup, restore, doctor)
  rule-map/              canonical checks, engine-rule → check → WCAG mappings (versioned)
  corpus/
    act/                 W3C ACT test-case runner and expected outcomes
    traps/               hand-built trap pages with done-right twins
    recorded/            recorded real pages (HAR) with human-verified verdicts
  rebuild.sh             the update command (§13.2)
  deploy/                docker-compose.yml, docker-compose.nginx.yml, Caddyfile,
                         nginx site template, .env.example
  demo-site/             sample site with planted issues (compose profile: demo)
  docs/
```

### Where things run

| Piece | Host |
|---|---|
| a11yblick.com landing page | Netlify (default) or a Caddy site block on the app server. Netlify keeps the public face up while the app server is being updated. |
| app.a11yblick.com and every self-hosted install | A server via Docker Compose |
| Public single-page checker (after v1) | A server, never Netlify Functions (needs Chromium and long checks) |

---

## 5. Scanning a page

Implemented in `packages/scan-core`, shared by the worker, the CLI, and (later) the public checker.

### 5.1 Render

- Fresh browser context per page; no state carried between pages.
- **Frames are scrolled through as well** (December 29, 2026; `scrollFrames` in `scan.ts`, limits in `scanning.innerFrames`): each frame, and each frame in it, is brought into view and scrolled to its end, because a story map or a dashboard loads its parts as they come into view and the page's own scrolling moves nothing inside a frame. *Its limit:* ArcGIS StoryMaps removes its maps and videos again once they are out of view, so they are never all there at once. Such content has to be tested at its own address.
- **Fixed emulation** so results are comparable: viewport 1280×1024, `colorScheme: light`, `reducedMotion: reduce`, locale `en-US`, fixed time zone. Service workers blocked. Downloads, pop-ups, permissions (camera, mic, geolocation, notifications) denied. WebRTC disabled.
- All requests go through the egress proxy (§10).
- Wait for `load`, then **stabilize**: wait for the page's own requests to finish (cap 10 s; WebSockets, event streams and media never hold a scan up), because a single-page app is an empty shell at `load` and gets its content from an API afterwards, with the DOM perfectly still in between; inject a stylesheet that disables CSS animations and transitions, scroll through the page once so lazy content loads, then wait until the DOM has had no mutations for 500 ms (hard cap 5 s). Then move the page's clock forward 5 s, once, so timers the page set for later fire now (a script that patches attributes two seconds after load would otherwise land during the engine run on one scan and after it on the next), and wait for requests and the quiet window again. Each result records how many requests were still open when the engines ran. Optional per-site "wait for selector."
- **The page is told to measure itself again once its web fonts are there** (a `resize` event). Some scripts place things by measuring text, before or after the fonts arrive as it happens, so one real page's menu landed in one of three places, and one link was tested or not. Now it lands in one.
- **Content that arrives late is scrolled to as well.** The page is scrolled through once so that what loads on coming into view does. If anything below the first screen arrives after that, it is scrolled through again, at most `scanning.scrollPasses` times (added in 1.0.14; before it, such content kept its placeholders, and whether that happened depended on how fast the machine was).
- Hard limits: 30 s page load, 15 MB total transfer, 50,000 elements, and 5 minutes for everything done with one page (`scanning.limits`).

### 5.2 Page status

Every page attempt gets exactly one status. Only `scanned` results count anywhere.

| Status | Meaning |
|---|---|
| `scanned` | Rendered and checked successfully |
| `unstable` | DOM kept changing while engines ran, even after one retry; results kept but marked, excluded from fix detection |
| `failed` | Timeout, crash, or limit exceeded |
| `blocked` | Bot protection or WAF served a challenge/denial instead of the page |
| `gone` | 404 or 410 |
| `redirected-out` | Redirected outside the site's scope |
| `not-html` | Not an HTML document |
| `skipped` | Excluded by scope rules or robots.txt |

**Block detection.** Status 403/429/503, known challenge markers (Cloudflare, Akamai, and similar challenge pages; CAPTCHA frames), or a page whose title and structure collapse to a generic interstitial compared with its last good scan. If more than 10% of a scan's pages are blocked, the scan pauses and admins see: "Your firewall may be blocking the scanner," with the scanner's IP address and user agent to allowlist. The docs include an allowlisting guide.

The user agent is honest: `a11yblick/<version> (+https://a11yblick.com/scanner)`.

**A frame whose content did not come** (since 1.0.109). A page can be `scanned` while a frame in it, such as a map from another company, gave a server error, a refusal or no answer. Nothing found inside that frame before is then taken as fixed: it stays open, its criterion stays failed on that page, and the ledger names the frame's host (`framesUnread`). A page with such a frame shows 99.9 at most, as a test that did not finish, until a scan reads the frame. Only frames a visitor would see are counted, and not those the scanner itself refuses.

### 5.3 Run the engines

- Both engines run on the same stabilized page. A mutation counter runs across both engine passes; if the DOM changed, the page is re-stabilized and both engines re-run once; if it changes again, the page is `unstable`. A line of text in which only the numbers changed (a clock, a time since) is not counted as a change (decided December 24, 2026): nothing the engines report depends on a number's value. A change of wording, element or attribute still counts, and so does any change in a `style`, `script`, `title` or `textarea`.
- **Alfa is shown every style rule it can read** (since 1.0.27, `packages/scan-core/src/engines/alfa.ts`). Its code for copying a page gives up a whole style sheet, silently, on meeting one kind of rule it does not know, such as the `@property` that Tailwind 4 writes into every sheet; it then judges the page as if it had no design. On 8 of the first 9 sites monitored it had missed the main style sheet. While it copies the page, the sheets it is shown leave out the kinds it does not know; the package is not changed, and the page is as it was afterwards. What stands inside such a rule (`@container`) is still not seen by Alfa; axe-core reads the finished page and is not affected.
- Stored results are sorted (engine, rule, element), since the engines do not promise an order.
- Engine versions are recorded with every result.

### 5.4 Node identity

Before the engines run, a script in the page assigns every element a **canonical path** (tag names and sibling positions, ignoring generated ids and classes). Each engine's reported target (axe's CSS selector, Alfa's element path) is resolved back to an element in the live page and labeled with its canonical path. Raw selectors from the two engines are never compared directly. Phase 0 proves this works on real pages.

### 5.5 Normalize and merge

**Canonical checks.** The rule-map defines a set of engine-independent *checks* (e.g. `image-alt`, `form-label`, `color-contrast`). Each engine rule maps to one check; each check maps to one or more WCAG success criteria. Mappings are derived from each engine's own metadata plus a small, reviewed override file. Unmapped rules are stored, excluded from scoring, and listed in an admin view.

Each result becomes:

```
{ engine, ruleId, check, outcome: failed | passed | cantTell | inapplicable,
  criteria[], level, nodePath, snippet, message, impact? }
```

**Merge:** results for the same `nodePath` and the same `check` from both engines become one finding with `foundBy: [...]`. How the two engines' outcomes combine is §5.8.

### 5.6 Snippets and screenshots (privacy at capture)

- **A picture an admin supplies** (decided December 30, 2026) can stand in for the scan's picture of a site's home page, on the list of sites and on the public summary: some applications show little until something is entered. It says there that it was supplied, and when. A scan goes on taking its own, which shows again when the supplied one is removed. Pictures that are evidence (of results, and on Proof) are never replaced. Only an admin can supply or remove one, and each time is in the audit log. The browser makes it a JPEG of one fixed size; the server takes nothing else, and leaves out what a camera or a program added (place, names, comments) and anything after the picture's end (`packages/db/src/own-picture.ts`). It is kept in the accounts database, where the worker, which runs other people's pages, cannot write.

- Stored snippets are the element's outer HTML with: `value` attributes and form-field contents removed, email addresses and phone numbers masked, text content longer than 80 characters shortened. Structure is kept; personal data isn't stored.
- One viewport screenshot per page, with the failing elements outlined, JPEG. Off by default for any site that uses a login (after v1).
- *As built:* the picture is of the whole page, to 6,000 pixels down, not of the first screen only, because most failing elements are below it. Outlines are numbered, 60 at most, scored failures first. Form fields, editable regions, frames, email addresses and phone numbers are covered with grey blocks before it is taken, so it holds no more personal data than a snippet does. (One picture is not covered: the small one of a site's home page, §10.5.) The blocks are in the browser's top layer, and if they cannot be shown to be on top, there is no picture. Email addresses and phone numbers are found by pattern, in text that is actually drawn, read both broken at every box and line break and with side-by-side boxes (flex and grid items, inline blocks) run together; whatever either reading finds is covered. A phone number may begin and end at the edge of a piece of text whatever lies beyond it, and its groups may be spaced any way. Pattern matching is best effort: an address or number deliberately written across separate table cells, or across a visible line break, is read as separate pieces and is not covered; a number in a format the pattern does not know is not covered. Known limit: text drawn inside an image, a canvas or a video is not read, so an address in a photograph stays in the picture, as it would on the public page. It is taken last, after both engines, and a page whose picture fails is still a scanned page. Elements inside frames, or not visible, have no outline; the screen says how many. Spot checks take no picture.
- *Since the fourth audit (December 24, 2026):* the inside of a closed shadow root, which no script of the page can read, is covered whole, and so is an element whose style sheet writes an address or a number before or after it. Names of elements and attributes, and element paths, are masked like any other text, because broken markup turns words into names; an issue's identity does not depend on them. What the page agent answers is checked against its own limits outside the page (`packages/scan-core/src/answers.ts`), and the agent has no name in the page. *Since the sixth (December 25, 2026):* how much markup a page has is counted before the browser is asked to describe it, one tree at a time, and a page with more than `scanning.picture.maxMarkupChars`, or more places to cover than `maxCovered`, has no picture; and the blocks and what is under them are checked again after the picture is taken. A page that sets out to forge its own clean result is not covered: it could as well show the scanner other content than its visitors.
- *Since 1.0.34:* a gray cover over a field, an address or a number is not drawn over a box that stands in front of it, so the picture shows the box. The cover is cut only where the box is certain to hide what is behind it: one solid colour or a gradient with no transparency, unfaded, unshaped, wholly on the screen, and in front at 81 points spread over the place where they meet, asked with every part of the page answering to a pointer. Otherwise the cover is drawn whole. After the picture is taken the same is worked out again, and if anything has moved there is no picture.
- *Since the seventh audit (December 26, 2026):* everything that moves is brought to where a picture shows it (an animation with an end to its end, an endless one to its start) before the places to cover are looked for, in open shadow roots too. A page that starts it again each time is stopped where it is. If something could still be moving once the picture is taken, and the page has anything to cover, there is no picture. A box in front that is cut off (`clip`) hides nothing, a dialog of the browser's own is asked about at the same 81 points, and with more than five boxes in front everything is covered.

### 5.7 Content or code

Each finding is labeled **content** (fixed by a content editor in the CMS) or **code** (fixed by a developer in a template or component), always shown as "likely":

1. If the site has a **content-area selector** configured (e.g. `main .article-body`), anything inside it is content, anything outside is code.
2. Otherwise: a fingerprint that appears on a large share of a site's pages in the same position is code (it's in a shared layout); otherwise checks that are typically editorial (image text alternatives, link text, heading structure within body text, table headers in body content) are content, and everything else is code.

The label drives filters, exports, and (after v1) fix packs for developers vs. task lists for editors.

### 5.8 Reconciling the two engines

Both engines run on every page, always. Alfa is what makes a11yblick's findings recognizable to Siteimprove users (same open-source engine, same `sia-r…` rule IDs); axe-core is the engine the industry already trusts. a11yblick never averages two scores. It reconciles their findings into **one set of outcomes**, then scores that (§7).

**Decided December 20, 2026: each engine's own figure is shown beside the score.** The first design showed no figure for a single engine, because the engines test different sets of rules and two such numbers invite a comparison they cannot bear. The owner asked for them twice, for a practical reason: auditors and counsel ask "what does Siteimprove's engine say on its own?", and the record handed to them has to answer. So a site's overview and its record (§11) show, for Alfa and for axe-core, the score's ratio over the checks that engine settled by itself, with the number of checks. They are labelled as the engine's own figure, sit beside the combined score and never replace it, are not averaged, do not apply reviewers' false positives (they are what the engine said), and, since December 24, 2026, are on the public summary too, in a table that says how the score is made (§10.5). The combined score pools more checks than either engine settles, so it can be above or below either figure; the screens say so.

**Per merged finding (same element, same check):**

| Alfa | axe | Reconciled outcome | Label |
|---|---|---|---|
| fail | fail | **Fail** | Both engines agree |
| fail | pass / not applicable / didn't check | **Fail** | Found by Alfa only |
| pass / not applicable / didn't check | fail | **Fail** | Found by axe only |
| fail | can't tell | **Fail** | Alfa failed, axe unsure |
| can't tell | fail | **Fail** | axe failed, Alfa unsure |
| can't tell | can't tell / pass / not applicable | **Needs review** | — |
| pass / not applicable / can't tell | can't tell | **Needs review** | — |
| pass | pass | **Pass** | Both engines agree |

Two scored failures come from neither engine: §5.11 and §5.18.

The policy is **union**: a failure from either engine counts. Monitoring should err toward finding problems, and every single-engine finding is labeled so people can see it.

**Keeping union honest, with evidence instead of opinion:**

- **W3C exceptions** (decided December 24, 2026). Where an engine fails an element that the W3C's own ACT rule for the same check passes, the W3C's rule decides. The cases are `rule-map/exceptions.json`: each names the engine's rule, the exact condition, the ACT rule and the reason in plain words, and the list is printed as it stands on the public technical pages. It is applied to the results as they are merged (`exceptions.ts`): the engine is not modified, its stored result and its own figure keep the failure, and the accuracy figures against the W3C's cases stay the raw engine's. It never applies when another rule, of either engine, fails the element for the same check. The list's version is stamped on each scan with the trust table's. An occurrence recorded before the exception existed is taken back, not called fixed; the ledger keeps what earlier scans said.
- **Rule trust from the W3C ACT test cases** (§15). For every engine rule that implements an ACT rule, the accuracy program records how it does on the official test cases. A rule that reports failures on test cases the ACT says *pass* is marked **low-trust**: its single-engine failures go to **Needs review** instead of the score, until a newer engine version passes. Failures both engines agree on always count. The trust table is versioned in `rule-map/` and published with each release.
- **Per-check overrides** in `rule-map/`, each with a written reason, for cases ACT data doesn't cover (e.g. a known engine bug).
- **Disagreement review.** Single-engine failures can be confirmed or marked false positive by a reviewer like any finding (§8.3). Patterns of reviewer-confirmed false positives per rule feed back into the overrides.

**What users see:**

- One score.
- On every issue: which engine(s) found it, each engine's own rule ID (e.g. Alfa `sia-r110`, axe `aria-allowed-role`), and the agreement label.
- **Both engines' results, side by side.** For every criterion on a page and across a site: what Alfa found and what axe-core found, as outcomes and counts. Where they are identical, it says so. Where they differ, it says what the difference is (one engine has no rule for the check; one engine did not treat the element as in scope; one passed what the other failed; one could not decide; both failed it but name different criteria; the finding was moved to review by rule trust) and suggests how to reconcile it (nothing to do, judge by hand, mark false positive, or record an override in `rule-map/`). The CLI prints the same comparison. It never becomes two scores.
- An **engine agreement** panel per site, in counts, never scores: the failed checks behind the score (a criterion on a page) by who found the failure (both on the same element, each on different elements, Alfa only, axe-core only), and what was moved to review. Asked for on December 20, 2026 as "a score per engine", and answered this way: the engines test different rule sets, so two scores would not be comparable. Filters on the Issues screen for each.
- Teams moving from Siteimprove can filter to Alfa findings and recognize the rule IDs; developers used to axe tooling can do the same with axe.

**If element-level matching falls short.** Reconciliation normally happens per element (node identity, §5.4). Where an engine's target can't be resolved to an element, its finding is reconciled at the **(page, check)** level instead: it still counts and is still labeled; it just can't be paired with the other engine's finding on the same element. The engine-agreement panel shows how many findings were reconciled this way. Dropping an engine is never the fallback.

**Decided December 20, 2026: ARIA attribute checks stay as they are.** For `aria-valid-attr`, `aria-valid-attr-value` and `aria-allowed-attr`, Alfa's rules declare no WCAG criterion and axe's declare 4.1.2. A failure both engines report is scored under 4.1.2; a failure only Alfa reports is shown and not scored. Charging it to 4.1.2 would be this project guessing a criterion the rule's authors did not give it (§5.5), and only WCAG 2.1 A and AA failures may move the score (§2).

**Inside someone else's frame** (added December 24, 2026). axe-core tests embedded charts, maps and videos too. When the frame is from another origin the page cannot reach into it, so such a failure has no element path or snippet. The scan notes the host the frame came from, and only the host, because the rest of an address can carry keys. It is kept with the engine's reason, takes no part in a fingerprint, and changes no result.

### 5.9 Measuring contrast the engines could not decide

axe-core answers "can't tell" for text whose background it cannot work out from the styles: text over a picture, a gradient, a positioned layer. Those items go to Needs review, and on a site with a banner image on every page there are hundreds, each asking a person to open the page and measure.

So the scanner measures. For each `color-contrast` finding left in Needs review (axe-core could not tell, or only a rule not trusted to decide failed it, §5.8), after both engines have run and the result is fixed, it takes two pictures of the place where the words are: one with the text hidden, and one with that place painted in the text's own colour. They give both colours at every pixel behind the words, and WCAG's formula gives the ratio of each; the lowest is the measurement. It records the two colours, the ratio, what WCAG 1.4.3 asks of text that size (4.5:1, or 3:1 for large text), whether the ratio meets it, and, when it does not, the nearest text colour that would. When the text is drawn in another colour than its style sheet gives it, the measurement says so and suggests no colour, because a new one would be changed in the same way.

**Both colours as drawn** (since 1.0.112, January 1, 2027). Before, the text's colour was taken from the style sheet, the background was read at fifteen points, and a see-through grey had its transparency taken off twice. Black text faded by `opacity`, by a filter or by a layer over it measured 21:1 where it was under 3:1, and a narrow dark band behind the first words was missed. The engines see `opacity` on a plain background, but these are the texts they could not decide. The place is painted, and the letters themselves are not read, because W3C's Understanding 1.4.3 says to use the colours from the user agent or the style sheets, "rather than the text as presented on screen": letters have soft edges. Where the pictures vary from pixel to pixel, two more, painted black and white, tell how much of the paint comes through at each. Where none does, the text is cut off or covered, and is left out; text in the colour of its background is told apart from that, and is 1:1. A pixel covered in part is the soft edge of something in front when one that is clear or fully covered lies within two pixels of it, and is left out too; further in than that, the words are faded there, and it counts. Red, green and blue are judged apart, because some machines smooth letters in each by itself. An outline or a shadow round the letters is taken out of the pictures, and the letters are compared with its colour as well: the lowest ratio counts, so neither can make a text look better than it is. One more picture shows whether the background moves (by more than 3 of 255); if it does, there is no measurement. Text in an SVG is painted by a rectangle put in its place. An item measured the earlier way has no `pixels` and is not covered by "pass all". The passes that rested on it were all measured again (§15.6, `corpus/verification/contrast-passes.ts`).

**The measurement is evidence, not a result.** The item stays in Needs review, the score is what it was, and the ledger entry is unchanged: principle 4 holds, because a measurement of one drawing of the page, in one browser at one size, is not a proof. What changes is the reviewer's work: the Needs review list shows the measured ratio beside each item and can be narrowed to the ones that fall short, so the items most likely to be real failures are looked at first and the rest can be passed quickly. Whether a measured failure should one day count against the score is an open decision (§21); it would be a scoring change, with a ledger re-bless.

Limits: at most `scanning.contrast.maxPerPage` elements a page and `budgetMs` in all (200 and 20 seconds since 1.0.17; at 60, long articles with over a hundred footnote arrows were left half measured); an element inside a frame or a shadow tree is not measured; the AAA check (`color-contrast-enhanced`) is not measured. Not looked at by this, nor by the engines: the placeholder of an empty field, words that a style sheet puts in (`::before`, `::after`), and text as it looks under the pointer. Tried on January 1, 2027: neither engine reported pale text of any of these kinds. W3C counts placeholder text and text shown under the pointer under 1.4.3, so a person has to look at them (§17). The measurement is at the scan's one viewport, except for text that has no place on the page at that size (a phone's menu): after everything else that reads the page, including its picture, the page is narrowed to `scanning.contrast.phone` and that text is measured there, and the measurement says so.

**One verdict for the same element on every page.** A header is the same question on every page. Needs review lists such an element once, with the pages it is on, and one verdict covers them all; each item keeps the verdict, who gave it and when. Two items are the same only when their check, place, HTML, reason and measured contrast all are, and a verdict someone else gave is never written over.

**One pass for every control that shows only a symbol** (decided December 26, 2026). WCAG 2.5.3 asks that the words a control shows are in its name; axe-core cannot tell a symbol from a text and asks. An editor can pass, in one step, every item of `label-in-name` where no engine reported a failure, the element shows only symbols or punctuation, holds no picture or field, and has an `aria-label` in words (`packages/db/src/symbols.ts`). The screen lists the symbols first. Each item keeps who, when, and that it rests on this; a later scan that finds anything else in the element, or a failure, opens it again. All can be taken back at once.

**One pass for every contrast that measured well enough** (decided December 23, 2026). An editor can pass, in one step, every item not judged yet where the engines could not tell, the text is on one plain colour, and the measured ratio meets WCAG 1.4.3. Contrast that an engine called a failure, though it measured well enough on one plain colour, has a button of its own, which asks for one written reason and keeps it on every item (December 26, 2026). Never passed in bulk: text over a picture or gradient, because how well words read there is more than a ratio; anything measured the earlier way (before 1.0.112); anything that measured below what WCAG asks for; and anything not measured. The screen counts each kind. Passing one that measured too low, one at a time, takes a written reason. It is still a person's verdict, never the scanner's: the button says how many it covers, asks again, and records who and when on each item, that it rests on the measurement, and one entry in the audit log. It holds only as long as the measurement: when a later scan measures less, finds a picture behind the text, reports a failure that the pass did not answer with a reason, or cannot measure, the item is open again. An item judged on this screen stays in its place, marked as recorded, until the list is asked for again, so that a second click cannot judge the one that would have moved up. Each row has a number that counts what is left; a judged row gives its number up and those below move up by one. The line above and below the list says how many are left, and "Next" begins with the first one not shown yet, because the list gets shorter as it is worked through. All of them can be taken back at once. A verdict makes no check fail; a check counts as passed only when every question about it is judged a pass (§7.1).

### 5.10 Keyboard focus, seen

Whether an element shows that it has the keyboard's focus (WCAG 2.4.7) is left to a person: Alfa asks, and axe-core has no rule for it. For each `focus-visible` finding in Needs review the scanner takes two pictures of the place where the element sits, without focus and with it, and the reviewer sees them side by side. It is done last of all, after the page's own picture, because giving focus can open menus and move the page. The Tab key is pressed once first, for pages that show focus only to keyboard users; then each element is given focus, and is left out unless the browser itself says focus should be visible (`:focus-visible`).

The two are compared pixel by pixel. A second picture from before the focus shows what moves by itself, and that is not counted. "No visible change", "a faint change" and "a clear change" are the three answers; clear means that the pixels that changed by a contrast of 3:1 or more would draw a line one pixel thick around the element. That is a way of sorting the list, not WCAG's test: 2.4.7 sets no threshold. The numbers are in `scanning.focus`. When the element shows no clear change, the box around it whose outline, border, shadow or background changed with the focus is looked at in the same way, and the pictures are then of that box. That covers a card with its outline around the whole of it, also when it is drawn by the button's own `::before` or `::after`. A box with another control in it is not used: an outline around several does not show which of them has the focus.

**Evidence, not a result,** as in §5.9: the item stays in Needs review and the score and the ledger are unchanged. **Privacy:** the comparison is made in memory; in what is kept, form contents, frames, email addresses and phone numbers are painted over by the scanner itself, outside the page, and there is no picture when they moved while it was taken. The files are kept beside the page's picture (§5.6), under the same rules, and only when page pictures are.

**One pass for many** (decided December 27, 2026; `packages/db/src/focus-pass.ts`). One site had 695 of these questions on the same few kinds of link. Whether focus shows depends on how an element is built, not on what it says, so an editor can judge many together, in two ways. *Seen to change clearly:* every item not judged yet where the engines could not tell and the pictures show a clear change, none of it in a part that is blocked out. *Not in a picture:* one group at a time, of elements with the same tag, class, style, type and role in the same kind of place (the path without its numbers). The screen shows the first of the group, how many others built the same way were in pictures and how many of those changed clearly, and the pictures of one. Items with no visible change, a faint one, or one that is blocked out are never passed in either way, nor is anything an engine reported as a failure. It is a person's verdict: the button says how many it covers and asks again; the pass names exactly the items the person was shown, and is refused if the list has changed since (`packages/db/src/shown.ts`; the same for contrast and symbols, since the eighth audit); each item keeps who, when and which of the two ways; there is one entry in the audit log; and all can be taken back at once. A later scan that sees less than a clear change opens the item again, and so does an engine's failure. A scan that took no picture of it opens it only if the element is built differently, because the number of pictures is limited. A group pass also remembers how many elements of that build were seen to change less; if a later scan sees more of them, the whole group is asked about again. What a scan speaks against is only marked while it runs, and opens again when the scan completes, so a running or cancelled scan moves no score; the item then says who had passed it, when, and which scan opened it. At most 50 groups are listed at a time, the largest first. Questions whose answer depends on the words (what a link is for, what an image shows) have no such button.

**What is waiting, by question.** Above the list, one row for each question, with its elements and pages, and a link to judge it many at once, where that is offered, or one by one.

Limits: `scanning.focus.maxPerPage` elements a page and `budgetMs` in all; elements inside a frame or a shadow tree are left out; a text field's blinking cursor, which WCAG accepts as a sign of focus, is not in the pictures, and the screen says so.

---

### 5.11 a11yblick's own check: a file name as a description

Both engines ask whether an image has a text alternative, not whether it says anything, so `alt="Mock Trial Flyer.jpg"` passes both. The W3C documents it as a failure of 1.1.1 (technique F30). On December 24, 2026, 30 images on 28 of 109 pages of one site that scored 100 were found to be flyers described this way. **Decided the same day: it counts,** through the normal formula and not as a flat deduction, which nobody could explain and which fixing most of the pages would not move.

- **Only the certain kind.** An `<img>` that an engine passed under `image-alt`, whose whole name (`aria-label`, else `alt`) ends as an image file does (`packages/scan-core/src/own.ts`). An image marked as decoration, one named by other text (`aria-labelledby`), and a name that starts with "Download" are left alone. A long name cut off at capture is not guessed at.
- **A PDF used as an image** (`<img src="flyer.pdf" alt="Flyer.pdf">`) counts too, when both the image's address and its name end in `.pdf`. Most browsers show it as a broken image, so nobody gets it. A `.pdf` name on a real image is left alone: an icon that links to a document may fairly be named after it. Found on a live page on December 24, 2026, where the first version missed it.
- **It can only add a failure**, never a pass, and is stated wherever the score is explained. The label is `own-check`; `foundBy` is empty; each engine's own figure stays what that engine reported.
- **It is in the rule map** under `own` in `rule-map/checks.json`, with its reason. A further check of our own needs the same: a failure the W3C documents, no judgment in it, and a decision recorded here.
- Trap page 25 holds it.

### 5.12 Images full of text

Agencies post flyers and newsletters as pictures. When the details in the picture are not on the page, someone who cannot see it does not get them, and no engine can tell. Decided December 24, 2026: **a11yblick points these out and never scores them.** Whether the page says the same in other words is a judgment.

- **What is asked about.** A large image in which a text reader finds many words, enough of which are not in the page's text (its description included). The limits are `scanning.imageText` in the config, set from a survey of 188 large images on six sites and 30 news items of a seventh: every flyer had 11 or more missing words and nearly all photos and software screenshots had 9 or fewer. An image the file-name check (§5.11) already failed is not asked about again.
- **Where it goes.** Needs review, under `image-of-text` (1.1.1), label `own-review`. It counts in no engine's figure. When the page links to a PDF, the item says so: a PDF with the same text may be enough.
- **The words are not kept.** They are read on the server, compared, and dropped. How many were read and how many are missing is all that is stored, and no word goes into a log or a snippet (rule 9).
- **The reader** is Tesseract compiled to WebAssembly, using its older engine, which compares letter shapes and has no neural network: "No AI is used to test pages" stays true. It runs in the worker, in a thread of its own that is stopped when an image takes too long; it has no network and opens no file. It forgets each image before the next, so that one image always reads the same. An image it cannot read in time is never taken as fine: it is put to a person by itself, under `image-not-read` (1.1.1, label `own-review`, since 1.0.37), with its page, its place and what to do, and its pair counts as not yet passed until a person judges it a pass or a scan reads it (§7.2). One that was asked about under `image-of-text` in an earlier scan is not asked about twice. Only when the search for images itself breaks off is a number kept instead of a name. The images are read before any picture is taken. Up to 200 a page in six minutes, since 1.0.50 (40 in two minutes before): the time is not taken from what the page itself has (`packages/scan-core/src/page-clock.ts`).
- **One pass for many** (since 1.0.50; `packages/db/src/unread-pass.ts`). Of each large image that still could not be read, the scanner keeps a small picture with what is around it, because most are further down than the page's own picture goes. Form values, email addresses and phone numbers around it are painted over, as in the pictures of keyboard focus (§5.10). An editor sees up to 60 side by side, records a failure for any that holds details the page does not have, and passes the rest at once. The pass covers exactly the images shown, is refused when the list or a picture has changed since, never covers an image without a picture, says on each who gave it and when, and can be taken back whole. If a later scan finds another image in the same place, the question is open again. It is told by the image's code: a file replaced under the same address is not noticed.
- **It misreads.** Small or decorated lettering is missed, and a screenshot of a web page can be asked about. That is why it is a question.
- **Counted by page, beside the score, when signed in** (`packages/db/src/images.ts`): pages with either kind, the file-name kind or this one, each page once, with a list, a CSV for the people who can edit the pages, and the count at each settled score. Before a scan has looked, the screen says so and shows no zero. A person's pass, or a false positive, takes the image off. The count is on no public page.
- Trap page 26 holds it.

**Seeing it.** Every entry in Needs review and every open element of an issue can show the part of the page's own picture around it, outlined (`SeeIt.vue`, December 26, 2026); one without a picture says so. The picture is fetched when it is opened. A reviewer can enlarge a measured colour pair and see the element outlined in the page's own picture. Its place is stored with the item and used only with the picture of the same scan.

### 5.13 What a screen reader said (built in 1.0.24)

Voicecap is a separate program that has NVDA, a screen reader, read a page and keeps every word it speaks. An instance given the address of a Voicecap site shows, beside a page's results, what was said there.

- **Never in the score,** and not a finding: it opens no issue and adds nothing to Needs review. A problem Voicecap flagged is counted beside the reading and explained in its own report.
- **Said as what happened.** "NVDA read this page on" a day. Not that a person listened: no one is said to have. Where Voicecap records that a person reviewed what was said (since 1.0.103), the panel says on how many pages and what was decided, never who; a review of words that have changed since is not counted. Every reading carries its date, and the words that the page may have changed since. A reading that stopped early is shown as one that did, and is not counted among the pages read. When the runs read a copy of the site at another address, that is said too.
- **A sample is shown as a sample** (since 1.0.102). When the report read a sample of a large site, the panel says so, gives the groups of pages with how many of each were read, how the pages were chosen as the report records it, and what a sample cannot show. The pages outside it are listed as that. For a report that declares no sample, and whose every page was read to the end, the panel says that the whole list was read. Nothing about the choice is said that the report does not record.
- **Matched by address:** host, path and query, without the last slash. A page no report has shows nothing. The count for a site is out of the pages in its score.
- **Fetched by the web app, never by the worker** (`apps/web/server/utils/voicecap.ts`), because of the token. Only the https address in `A11YBLICK_VOICECAP_URL` is asked; no redirect is followed; an answer has a time and a size limit (`voicecap` in the config file). The list of reports is asked for every six hours and a report is fetched only when the list says it changed. The fetching and reading are done by a process of its own, with a limit on its memory (`voicecap.childMemoryMb`), which hands back one small line for each report: a report that is too much for it costs that reading and not the app. What comes back is read field by field, kept as data and shown as text, with email addresses and phone numbers masked (§10.4).
- **When it cannot be reached,** the last reading stays, with its date, and the log says why.
- **Signed in only.** It is on no public page.

### 5.14 A third engine as a cross-check (built in 1.0.25)

IBM's Equal Access Checker (`accessibility-checker-engine`, Apache 2.0, pinned and unmodified) tests each page after the results of the other two are combined (`packages/scan-core/src/cross-check.ts`).

- **Never in the score, up or down.** It runs after the results of Alfa and axe-core have been reconciled and scored, and what it says is kept apart from the page's findings. A test scans one page with it and without it and requires the same score, findings and results. It is not in the ledger and not among the versions that mark a step on the trend.
- **Why it does not count.** Adding an engine would move every score on the day it was added with nothing on the websites having changed (rule 5), and a cross-check that is part of the score no longer checks it.
- **What is compared.** Only its rules for WCAG 2.1 A and AA that report violations; its recommendations are left out. A check is one success criterion on one page, as in the score. Its own figure uses the score's formula, and beside it stand how many checks both settled the same way, how many it alone failed and how many the score alone failed. The figures cover the pages in the score.
- **What only it reports goes to Needs review,** under the reason "Only the third engine reports it", with its own message. "Only it" means neither engine failed or questioned the same element for the same criterion. Until a person judges it a pass, the pair it is about waits, and counts as not yet passed (§7.1, §7.2, formula version 6).
- **What it says is not trusted.** It runs inside the page, where the page's own scripts could change its answers. They can at worst mislead the cross-check. The answer is read field by field, against the package's own list of rules, with limits on its size, and email addresses and phone numbers are masked (§10.4).
- **One of its rules is not run:** `style_focus_visible` (`scanning.crossCheck.leaveOut`). It compares each element with each style rule, took the whole time limit on the server for sites with 10,000 of them, and can only pass or ask, never fail. The package is not changed: the rule is switched off by the setting its own list has for each. A test compares the rest with the package as it comes.
- **When it cannot run,** or takes longer than `scanning.crossCheck.capMs`, the page keeps its score, the page is counted as not cross-checked, and what it reported earlier stays open. The limit is generous (a minute): with a tight one, whether a large page is cross-checked depends on how busy the machine is, and the same page no longer gives the same result.
- **How often it is right** is measured on the W3C's test cases, as for the other two (§15), and shown with its misses and false alarms.
- **Signed in only.** The public summary does not carry its figures. The trust and proof pages say how it is used.

**One pass for a group** (decided December 27, 2026; `packages/db/src/cross-pass.ts`). One page listed 100 news items, and the third engine asked the same question about each. An editor can pass a group at once: the same question about elements with the same tag, class, style, type and role in the same kind of place. It is offered only for the rules named in that file, whose answer depends on how an element is built. Whether two regions have different names, or a text enough contrast, is judged one by one. The pass names exactly the items the person was shown, keeps who and when on each, and can be taken back. It falls when a completed scan finds the element built differently, or an engine behind the score reports it.

### 5.15 A box in front of the page (built in 1.0.34)

A page can open with a box in front of itself, such as a welcome message, and switch the rest off while the box is open (`inert`, `aria-hidden`, or a dialog the browser opened as modal). That is right for its visitors. The scanner is a first-time visitor every time, so it always meets the box. axe-core passes over everything behind it; Alfa reads some of it. Found on the ICJIA Markdown Editor, December 25, 2026: with the box open axe-core tested 61 elements of the editor and its toolbar, with it closed 367, and Alfa reported a failure that the box itself had caused.

- **It is recorded and said.** `popUp` in a page's result (`page_results.pop_up`): how many elements were behind the box, the names of its buttons (ten at most, masked), and the one that was pressed. It is asked after the engines have run, of the page they read. A box counts only if it is in front (a modal dialog, or an element with `aria-modal="true"` that is drawn) and something a reader would use is switched off behind it. A carousel's next slide and a cookie notice that switches nothing off are not such boxes.
- **It holds the page and the site at 99.9 at most** (`held: "covered"`, §7.2; formula version 4), and the number of such pages stands beside every score shown to people who are signed in, failures or none. The public summary gives the reason only when no test failed, in one word, and not how many such pages there are.
- **What a box covers or uncovers is never called fixed** (§8.3).
- **The button to press first.** A site's settings can name the button that closes the box (`sites.press_first`). The scanner presses it once, and only in such a box, by its whole name (capitals, spaces and the kind of apostrophe do not matter); then the page settles again and is tested. It presses nothing else, anywhere. If the button leads to another page, the page has no result. If it is not there, or the box stays open, the page is read as it is and the box is reported. The box itself is then not tested, which the page says. Naming a button, or changing it, has the site's next scan read every page again. A check of one page does the same as a scan.
- **The picture** shows the box: see §5.6.

### 5.16 A part of the page that no engine can enter (built in 1.0.52)

A script can build a part of a page and close it (a closed shadow root). Chat boxes and other add-ons do. No script of the page can read such a part from outside, and neither can Alfa, axe-core or IBM's engine, so a fault in it is reported by none of them. Until 1.0.52 such a page could show 100 (finding 14 of the audit of December 25, 2026).

- **A person is asked, once for each part** (`closed-part`, a check of a11yblick's own; `packages/scan-core/src/closed.ts`). The browser itself says where such parts are. The question goes to Needs review under 4.1.2, the criterion for controls that scripts make, though any criterion could be concerned. While it waits the check counts as not yet passed. It never fails anything by itself.
- **Not asked about:** a part with nothing in it but styles, scripts or slots (a slot shows what is in the page itself, which was tested), a part that is not drawn, the browser's own controls, and a closed part inside another, which is covered by the question about the outer one.
- **When it cannot be said whether a page has any,** because the page is too large to be searched, the question is asked about the whole page.
- **Its limit:** the inside of a frame is not searched for closed parts.
- **A pass covers what was in the part that day.** What is inside is not stored: only the element that holds it is named, and a mark (a hash) of the contents is kept with the question (`review_items.evidence`) and with the pass. When a completed scan finds another mark, the question is open again and says who had passed it. A pass given for every page covers only the pages with the same mark. What often differs from visit to visit (`id` and `nonce`) is left out of the mark. For an attribute that names an id, as a label does, the mark has where the element it points at is, or that there is none. Everything else in the contents is in it: words to their end, styles written in the part, and attributes (styles since 1.0.53). For a page that could not be searched there is no such mark, so a pass for it covers that visit alone and the next scan asks again.
- **What the mark does not hold:** a style sheet the part loads from an address or adopts by script. The address is in the mark; what is at the address is not.

### 5.17 Wider than a narrow window (built in 1.0.57)

WCAG 1.4.10 (Reflow) asks that a page can be read in a window 320 CSS pixels wide without scrolling in two directions, but for the parts that need two dimensions to be used or understood. That is what a window of 1,280 pixels shows when it is enlarged to 400%. Neither Alfa, axe-core nor IBM's engine tests it.

- **A person is asked, once for each element** (`too-wide`, a check of a11yblick's own; `packages/scan-core/src/too-wide.ts`, `tooWide` in `page-agent.js`). After everything that decides the page's other results, the page is narrowed to `scanning.reflow.width` and looked at until it stands still. When it is then wider than the window, each outermost element that reaches past the edge goes to Needs review under 1.4.10, with how far what is in it reaches and, where pictures are kept, a picture of it at that width with personal data covered. It never fails anything by itself: whether something is a data table, a map or a diagram, which may be wide, is not for a program to say. While the question waits, the check counts as not yet passed.
- **A page with nothing to ask is not said to pass 1.4.10.** The check only finds; no figure counts it as a pass, and 1.4.10 stays among the criteria no automated rule covers (`notTestable`).
- **What is looked for is what a reader sees:** text, pictures and controls. Not asked about: what is not shown, a picture marked as decoration, an element fixed to the window, and what a box of its own scrolls or cuts off. Where the page cannot be scrolled sideways, an element that begins inside the window and is cut off is asked about, and the question says that the rest cannot be read; one that lies wholly past the edge, as a closed menu does, is not.
- **On a page taller than `scanning.picture.tallPagePx`** the pictures taken before this check, of large images and of the page, are taken inside the window (built in 1.0.59): taking them outside it used up the time, and the check did not finish.
- **When it cannot be measured,** because the look did not finish or the page runs from right to left and is wider than the window, the question is asked about the whole page, and a pass covers that visit alone.
- **A pass covers the element as it is,** while its HTML stays the same and it can still be scrolled to. When a later scan finds that the part past the edge is now cut off, the question is open again.
- **Its limits:** at most `scanning.reflow.maxAsked` elements of a page, the first ones in it. The inside of a frame is not looked at, only the frame. Content that overlaps, or disappears, at that width without reaching past the edge is not noticed. Neither is content that a box of its own cuts off.

Measured on December 27, 2026, on 94 public pages of 13 sites: four were wider than the window, one more was cut off.

### 5.18 Two faults of color that no engine reports (built in 1.0.81)

Found when the scores were verified (§15.6), and decided on December 29, 2026, by the owner: the gaps are closed even where scores go down. `packages/scan-core/src/colours.ts`, `colours` in `page-agent.js`.

**Only one of text color and background color is set (`colour-pair`): a scored failure of 1.4.3.** It is the second scored check of a11yblick's own, under the conditions of §5.11: the W3C documents the failure (F24), there is no judgment in it, and this is the decision. People who cannot read certain colors set their own in the browser. Where a page has set only one of the two, theirs can meet the page's, and the text cannot be read.

- **How it is told what the page set.** The browser is asked for the page's colors twice, with light and then with dark defaults. What the page set stays the same; what it left to the browser changes. No style sheet has to be read, so one from another address counts as well. Transitions are off while this is done, and the page is left as it was.
- **It fails in two cases:** text in a color the page set, with no background color or picture behind it at any level; and text in the browser's own black, on a background color the page set.
- **Left alone, because it is not certain:** a background picture behind text in the browser's own color, a see-through background, a link in the browser's own blue, text in the browser's own buttons and fields, and a part of the page that sets a color scheme of its own. Text inside a frame or a drawing is not looked at.
- **One failure for a page,** shown at the first text concerned, and one issue for the site: the cause is the style sheet.

**A link that only its color, typeface or spacing tells from its sentence (`link-typeface`): a question for a person, under 1.4.1.** Both engines take any other typeface for a mark that can be seen, although Arial and Helvetica look alike. The W3C's F73 names underlining, bold, italics and a difference in lightness, and says nothing of typefaces. Typewriter letters in a sentence can be told apart without color, so a program cannot decide it. Asked about: a link in a block that has text of its own, in another color less than 3 to 1 from that text, with no underline, border, outline, shadow, background, mark before or after it, or other weight, style, size, case or letter spacing, and not raised or lowered as a footnote is. Space around the link is not taken for a mark: one site monitored makes every link a small box with 8 pixels on each side, and neither engine then sees a link in a sentence, whatever its color (found with the planted faults of §15.6). A link in exactly the color of the text is not asked about, since color does not tell it apart either.

When the look does not finish, or a page has more than `scanning.colours.maxLinks` such links, both questions are asked about the whole page, and a pass covers that visit alone. Trap pages 40 and 41 hold the two checks. Tried on December 29, 2026, on 138 pages of 13 sites: nothing was found on them, after one site with the first fault had been corrected that morning.

## 6. Crawling and scanning a site

### 6.1 Crawler

- Seeds: sitemap URLs (indexes supported) and the base URL; link-following fallback for missing or stale sitemaps.
- Scope: include/exclude patterns, page cap, depth cap, per-site handling of hash routes.
- URL normalization: strip tracking parameters, sort query strings, drop fragments unless hash routing is on.
- robots.txt honored by default; an admin can override it per site with a recorded reason (for sites the organization owns). Per RFC 9309: a missing robots.txt (4xx) allows everything; one that cannot be read (5xx, timeout) disallows everything until it can. One that does not answer, or answers with a server error, is asked for again three times over about two minutes before it is taken as unreadable (`crawl.robotsWaitsMs`).
- Sitemaps: the ones configured for the site; otherwise the ones its robots.txt names on the site's own host (at most five); otherwise `/sitemap.xml`. A site in a folder of a larger one (`https://www.example.gov/parks/`) also has the `sitemap.xml` in its own folder read first, if there is one. One discovery reads at most 50 sitemap files in at most five minutes.
- A full scan also revisits every page it already knows, so a page that has dropped out of the sitemap and lost its links is found to be gone instead of keeping its last result.
- Per-host concurrency and delay; frontier stored in SQLite so a restart resumes.
- **SPA caveat:** if a site's links are click handlers rather than `<a href>`, the sitemap is the only reliable source. The site settings page warns when link discovery finds far fewer pages than the sitemap lists.

**One page, two spellings** (decided December 21, 2026). An address with a trailing slash and the same address without one are one page: the first spelling offered to a scan is visited, the one already read when only one was; the other is recorded as set aside with the address it duplicates, and a stored copy of it is retired (status `skipped`, its occurrences neither open nor fixed) at the end of a full or incremental scan in which the kept page was read. A path ending in a file name has no second spelling. `crawl.slashTwinsAreOnePage` turns this off for an instance whose sites serve different pages at the two. The http address of a page on an https site is likewise that page (decided December 24, 2026): the https one is visited, and a stored http copy is retired in the same way. An address a person names for a check of its own is taken as named. `crawl.httpAddressIsHttpsPage` turns it off.

### 6.2 Scan types

| Type | Scans | Typical use |
|---|---|---|
| Full | Every in-scope page | Weekly; after a redesign |
| Incremental | New pages, pages whose sitemap `lastmod` changed, pages whose rendered main-content hash changed on a cheap pre-check, and pages whose last good result is older than the stale limit | Nightly; "I've made changes" |
| URL list | Pasted URLs | "I fixed these pages" |
| Spot check | One URL, immediately, outside the queue | "Did my fix work?" Does not change the site's score, history, or issue statuses |
| Page check | One public URL that belongs to no site, immediately, outside the queue | "What about this page?" Writes nothing to any site |

**Check one page** (built December 24, 2026; asked for by the owner). For editors and admins, not Auditor logins. It is a spot check with no site: the same engines, rules and formula, through the same egress proxy.

- **What may be asked for** is a public web address on ports 80 and 443, without a name or password in it. Private, local and reserved addresses, however they are written, and names only a private network knows are refused when they are typed (`requestPageCheck`). That is a courtesy: the egress proxy decides on every connection, after the name is resolved, and is what stops a public name that leads to a private address, or a page that redirects to one.
- **robots.txt of that server is obeyed,** and nobody can set it aside: there is no site whose admin could.
- **It cannot be used to press on someone's server:** `crawl.spotChecksAtOnce` waiting or running and `crawl.pageChecksPerHour` an hour for one person, and each request is in the audit log with who made it.
- **The result is its asker's alone.** Anyone else, an admin included, gets the answer for one that does not exist. It is not compared with a site's record, even when the page is on one, because whoever asks may not be allowed to see that site. It is deleted after `retention.spotCheckDays`.
- **The score shown is the page's,** by the same formula (§7), and is said to be that.

### 6.3 Queue rules

1. One full or incremental scan per site at a time, and one URL-list scan (a rescan). A rescan may run beside the site's other scan.
2. A requested scan starts when nothing of its kind is running for the site (subject to instance concurrency). A full or incremental scan does not start while a rescan runs.
3. Otherwise the request is queued and starts automatically.
4. At most one queued request of each kind per site; new requests merge into it (full absorbs incremental; URL lists combine). All requesters are notified.
5. Scheduled scans follow the same rules: queued and merged, never silently dropped.
6. Queued requests can be cancelled by an admin, or by their requester where nobody else, and no schedule, has asked for the same scan; a running scan by an admin. A cancelled scan's results are kept for viewing but never update the score.
7. At most `crawl.scansAtOnce` scans (two) run at once, of every kind together and over all sites. Any others wait.

**Two at once, and the rest wait** (decided December 28, 2026). Until 1.0.71 rescans had places of their own, and the limit rose with the number of pages read at once: four scans could run on a server for two pages, and more on a larger one. What holds now, and where:

- **The limit is one number in `a11yblick.config.ts`.** No environment variable, request or option raises it; `Worker` takes the smaller of that and its own.
- **It is checked where the scan is written** (`startNext`, `packages/db/src/queue.ts`): the count, the choice of the request, the new scan and the mark on the request are one database transaction. A process that ends in the middle leaves the request waiting or started, never lost and never both.
- **What counts:** a scan that is being prepared, read, finished or has stalled, and one that is over but whose last picture is being taken. A paused scan gives its place up; when it is resumed it waits for one (`queued`), ahead of requests.
- **One worker for one database** (`packages/db/src/worker-place.ts`). The worker holds a lock on a file beside the database; a second worker waits and scans nothing. The operating system lets the lock go when the process ends, however it ends. The lock is the same whatever link the database is reached by. A lock file that cannot be locked, or that is a link or a pipe, stops the worker, with the reason in its log. A worker whose lock file is deleted or replaced ends within a second or so, and a new one begins nothing for its first three seconds. `restore` takes the same lock, so it refuses while a worker is alive, even a silent one.
- **After a start** (`takeUpScans`) no scan is at work: the pages in progress are given back and each scan waits for a place. However many a crash or a restored backup left, two go on and the others wait.
- **A scan that brings the scanner down** is counted (`scans.lost`) as long as no address is dealt with in between. After two such crashes, or `crawl.scanLostBeside` (3) with another scan at work beside it, it goes on alone, so that it is known which scan is to blame; after `crawl.scanLostAtMost` (5) it is ended as failed, with an alert. Only an address read to the end is progress: not one that is merely listed and left out, which a site can invent without end, nor one that was given up. After `crawl.scanLostInAll` (20) crashes while no other scan was at work it is ended, whatever was read in between. A scan that goes on alone gives way after its turn like any other.
- **A scan that does not end.** After `crawl.slowPagesToPause` (10) pages in a row that used up all their time, it is paused, with an alert. A scan that has been at work for `crawl.turnHours` (12) while others wait gives its place up and goes on, where it stopped, after those who waited at that moment. The longest full scan of a real site takes about 8 hours now, and took up to 14 in early versions; one that long loses nothing by giving way.
- **A cancelled scan** opens no further page; a page in progress is finished first. One that no worker holds is ended without needing a place. The command `scan-site`, which scans without the queue, refuses a database a worker holds.
- **The queue is a table** (`scan_requests`), not memory: a restart, a crash, an update or a night without the worker loses nothing. A request leaves it by becoming a scan or by being cancelled, which is in the audit log, or with its site when a superadmin deletes that.
- **How long it can get:** one waiting full or incremental scan and one waiting list of pages for each site, and at most `crawl.waitingPerPerson` (10) that one person has asked for. A schedule is never refused, and joining a scan that waits is always possible. The overview shows how full the queue is, and says “Your queue is full” with what to do, before a button is pressed.
- **Order:** lists of pages first, then what a person asked for, then schedules; among equals the site that has gone longest without a scan. Whoever has waited `crawl.waitedLongHours` (6) comes before all of these, so that nobody can be kept waiting by others who ask again and again. The top of the Sites screen names what waits in this order (`waitingInOrder`, since 1.0.82), by the rule the scanner itself uses; what cannot start yet, because its own site is being scanned or rebuilt, is named last.

- **While a site is rebuilt from here** none of its scans starts (`sites.held_until`), because its pages would change half way through.
- **How often one may ask:** scans, rebuilds and cancelling together `instance.asksPerMinute` (60) times a minute for each person. A request that changes nothing is not written to the audit log.
- **Sitemaps:** at most `crawl.sitemapMaxEntries` entries of one file are read (50,000, the protocol's own limit) and no more files are noted than can be read. Where something was left out the scan says so, and the site shows 99.9 at most.

A check of one page (§6.2) is not a scan and does not wait for these two places: one at a time runs beside them, for `crawl.spotPageMs` at most (two minutes, and the time for reading images).

**Rescans beside a long scan** (decided December 22, 2026; since December 28, 2026 within the limit of two). Someone who has just fixed a page wants to see it read, and a full scan of a large site takes hours. So a rescan goes ahead of other requests and may take the second place while its own site is being scanned. While two long scans run, it waits. One of at most `crawl.rescanFirstPages` pages takes the next free page slot. The number of pages read at once does not rise, and the site's own delay and page limit are shared by both scans.

**A pasted list** (decided December 31, 2026). On a site's Pages screen an editor can paste up to `crawl.rescanPaste` addresses, and they become one rescan (`pagesNamed` in `packages/db/src/views.ts`). Only pages the site already has are taken, matched with or without the last slash, because a rescan of an unknown address would add it to the site's pages, and to the score. The rest is said back.

The worker goes over the whole queue every two seconds. In between it looks every `crawl.lookMs` whether someone has asked for a check of one page, and starts it if none is running, so nobody sits waiting for the next pass. A rescan waits for the pass: pages asked for one after another join one scan, and starting the first sooner would make more scans, and more ledger entries, of the same presses.

What a page's newest result is, everywhere, is the result of the latest scan that holds it. For that to stay true with two scans of a site at once, no page is read by a scan after a later scan has read it: a full or incremental scan leaves out a page a later rescan has read, waits for one it is about to read, and takes the links found on it; a rescan waits while the earlier scan is on the page at that moment. A rescan that is cancelled or fails counts for nothing, and the long scan reads its pages itself.

### 6.4 Status while scanning

Every site shows a live status card (server-sent events), on the Sites list and on its own overview: when the last scan finished, when the next scheduled scan starts, and state (`queued`, `discovering`, `scanning`, `paused`, `finalizing`, `completed`, `failed`, `cancelled`, `stalled`), pages done of pages found, pages per hour, estimated finish and time left (from the pages-per-hour rate of this scan, or of the last full scan until this one has a rate), current URL, counts by page status (§5.2), and what's next in line. The kind of the scan in progress stands first, by itself, above its progress ("Full scan: every page"), so that it is not mistaken for the kind of the last scan or the next one, which are shown below it (December 27, 2026). A scan with no completed page for 15 minutes becomes `stalled` and admins are notified. Status survives restarts.

**What is new, by email** (decided December 31, 2026). Where email is set up, the superadmins are told what scans found that is new: for each site, the elements that newly fail A or AA (one that came back after a fix is new; `occurrences.opened_scan`) and on how many pages, the new questions for a person, and third-party content seen for the first time. The web app sends it, because the worker holds no keys, once no scan runs or waits, or `mail.news.waitMinutes` after the first of them ended; nothing is sent when nothing is new, and no more than `mail.news.atMostADay` in a day. How far it has got is kept in the accounts database. The scan database is written by the worker, so a message holds numbers and the names of sites only, a name cut to letters, short numbers and plain punctuation: no address, link or telephone number can be put in one.

**The score never changes mid-scan.** The dashboard shows the last completed scan's numbers, with a banner while a scan runs; partial results are viewable on a separate tab. (As built in Phase 2: the score reads completed scans only. Issue and occurrence states are updated page by page as a scan runs, so an issue list opened mid-scan is already partly new. Open point: whether the issue list should also wait for completion.)

A screen left open while a scan waits or runs (issues, pages, one issue, one page, the record) asks every few seconds only how the scan stands, and says so. It reads its own data again when a scan of the site has ended, the long one or a rescan beside it. While pages are being stored it also reads it now and then, at most once a minute and less often when that reading is slow (`openScreen` in the config file); the record does not, and changes only when a scan ends. That a scan ended is told by how many of the site's scans have ended, not by the time they ended, so a clock that is set back hides nothing.

The "main-content hash" of the incremental pre-check is a hash of the content area's markup, not its text, so a fix that changes only an attribute (an `alt`, a label) is noticed. A fix made outside the content area (a shared header or footer) is not noticed by the pre-check; the next full scan, or the stale limit, picks it up.

**What the comparison ignores, and what makes a page be read although it is the same** (since 1.0.109). Values that change at every visit are left out by name: an empty `class`, a `nonce`, and Cloudflare's protected email addresses. Every other value counts; until 1.0.108 any value that looked like a hexadecimal number was left out, so an edit of nothing but such a value was not noticed. A page that is the same is read in full all the same when it leads to other third-party content than before, when a frame in it gave no content the last time, or when its newest result is from a scan that was cancelled or failed.

While a scan prepares (state `discovering`) it says what it is doing: reading robots.txt, reading each sitemap, adding the pages on record and setting duplicate addresses aside (`scans.step`). While it runs, the pages it tried and could not read are listed as they happen, newest first, each with its address and reason, in red, beside the control that cancels the scan (`crawl.notReadShownLive`).

**A page that brings the scanner down is given up.** How often the scanner stopped while it was on a page is kept in the database (`frontier.lost`), because the scanner that would have remembered is the one that went down. After `crawl.lostAtMost` times the page is recorded as `failed` without being opened, which closes no issue, and the scan goes on. A check of one page is given up in the same way.

### 6.5 Large sites

Same pipeline from 10 pages to 2,000+. What makes large sites practical: incremental scans, crawl budgets (stopping calendars, search results, and faceted filters from generating endless URLs), configurable concurrency, browser recycling every few hundred pages, per-page transactions, server-side pagination everywhere, and occurrence storage that doesn't grow per scan (§9). Throughput is measured in Phase 2 and published.

---

## 7. Scoring

### 7.1 Unit and outcomes

The unit is a **(page, WCAG 2.1 A/AA success criterion)** pair, using only pages whose latest result has status `scanned`. For each pair:

| Outcome | Rule |
|---|---|
| **Failed** | At least one merged finding for a check mapped to this criterion failed, and that finding isn't marked false positive |
| **Waiting** (Needs review) | Nothing failed, and a question about the criterion on the page is not judged a pass by a person. Not failed, and in the score as not yet passed (formula version 6) |
| **Settled, not counted** | No engine passed it, no failure of it counts (there was none, or a reviewer marked each a false positive), and a person judged every question about it a pass. In no figure. Until 1.0.100 a check whose failures were all marked false positives counted as passed even where no engine had passed it: a review of the code by another vendor’s model pointed at it, and no score had been affected |
| **Passed** | At least one check mapped to this criterion was applicable, none failed, and no question about it is open |
| **Not applicable** | No mapped check applied to the page |

**A question open means not passed** (decided December 25, 2026, by the owner; formula version 5; it replaces the rule of December 24. Since formula version 6, December 27, 2026, such a pair counts in the score, §7.2). A pair with a Needs review item about its criterion that no person has judged a pass, the third engine's items included, is not failed and is not passed: it waits. When every such item is judged a pass, a pair that a test passed counts as passed. A verdict never makes a pair fail, and never makes one pass that no engine passed. Each stored pair lists its items (`asks`), so a scan that is still running moves nothing. `packages/db/src/count.ts` is the one place this is worked out, for the score and for every screen; every pair not counted can be opened, with its page, the question, how to fix it and the way to judge it.

Criteria that no automated check covers are listed as **not testable automatically**. 4.1.1 Parsing is excluded (the W3C errata treats it as always satisfied for HTML). WCAG 2.2-only and AAA criteria are out of scope.

### 7.2 Formulas

- **Site score** = (passed pairs across all included pages) ÷ (passed + failed + waiting pairs across all included pages) × 100, to one decimal place: the share of the checks that is confirmed as passed. Pooling across pages means a one-criterion page can't swing the site score, and pages with nothing applicable simply don't count.
- **What waits counts as not yet passed** (decided December 27, 2026, by the owner; formula version 6). Until then a waiting pair was left out, and anything left only kept the score from 100. Sites with one question open and sites with thousands all stood at 99.9, which told nobody how much was left. Now each waiting pair is in the denominator, the score rises as questions are settled, and the number that wait stands beside it for people who are signed in (`waiting` in `siteScore`). The public summary says that such tests lower the score, and gives no count. A waiting pair is never called a failure. A site where no pair passed or failed has no score, however many wait. An engine's own figure is still what that engine passed out of what it passed or failed. The gain shown for fixing an issue counts a pair that stops failing with a question open as waiting, so it promises no more than the score will give. Screens that say how a score has moved (the site cards, the public summary) begin at the newest entry a change of the rule wrote (`ruleStep`), because the difference across it is not the site's; the whole history keeps every figure as it was given.
- **100 means finished** (decided December 25, 2026, by the owner; formula version 3; 4 since a box in front of a page holds it too; 5 since a check with a question open is not counted as passed, §7.1). A page or a site shows 100 only when no pair failed, every page of the site was read, and nothing about a WCAG 2.1 A or AA criterion is left for a person. With anything left, it shows 99.9 at most, and less where the share of waiting or failed pairs is larger. Left means: a pair failed (since formula version 2, December 20, 2026: one failure in 2,000 pairs is 99.95 and must not round up); a page that could not be read, set aside or not; a Needs review item nobody has judged, the third engine's among them; or one a person judged a failure; or, since the sixth audit (December 25, 2026), a check that did not finish: a large image nobody read, or a third engine that gave no answer (`held: "tests"`; the next scan tries again); or, since formula version 4, a page that opened with a box in front that switched the rest off (`held: "covered"`, §5.15); or, for a site, since 1.0.92, third-party content it links to or shows that still needs a person (`held: "third"`, §10.9). What is left is never counted as failed. What is not a pair of its own (a page not read, a check that did not finish, a box in front) lowers a score below 100 no further. Judging the last item a pass gives the 100 at once, and `siteScore` says what holds a score back (`held`). AAA, best practices and WCAG 2.2 do not hold it back (§7.7), nor do parts of an address the settings leave out, which every score says beside it. An engine's own figure is still only what that engine reported. After an update that changes the formula, each site with a score gets one entry in its history and the ledger that says the rule changed and not the site, also when its number is the same (`ruleStepNow`). It is written at the start, or before the next scan or verdict is counted, whichever comes first, so that neither is ever taken for the change of the rule. Every ledger entry of a score since 1.0.45 also holds the number that waited, what held the score below 100 (`held`) and the formula, so the score can be worked out again from it alone.
- **Every version is explained to readers** (asked for December 29, 2026, by the owner): on the Technical page (`/technical#formulas`) and on a11yblick.com, with the reason for each change and the same results under each. Wherever the app shows the number of a formula beside a score, it opens onto that list. The words are in `apps/web/app/utils/formulas.ts`; a new version needs its entry there, or a test fails.
- **Page score** = the same ratio for one page. A page with no passed or failed pairs shows "—", not 0 or 100.
- A site with no scored pages shows "—" and says why (nothing scanned yet, all blocked, etc.).

### 7.3 Which results count

- The site score uses each in-scope page's **latest `scanned` result**, from any completed scan type except spot checks. What was left open for a person is read from that same result (`page_results.left_open`, migration 26), so a scan under way, or cancelled, moves no score.
- **A scan that is cancelled or fails leaves the questions for a person as it found them** (since 1.0.101; `packages/db/src/as-it-was.ts`, `review_before`, migration 45). A scan writes to them page by page while it runs. What it writes over is kept until it ends: put back if it did not complete, forgotten if it did. Until then a pass, or the next scan, could build on what only a cancelled scan had seen. A pass or fail given meanwhile on something only that scan had seen is asked again.
- **A result that cannot be read whole counts as a page that was not read** (since 1.0.101). Leaving out only the part that cannot be read could hide a failure.
- **A page that a later scan had taken over is read again by the earlier one if the later one is cancelled.** Should the earlier scan end without it, the site is held under 100 (`limits`).
- Results older than the **stale limit** (default 30 days, or two full-scan cycles if longer) still count but are flagged; the score shows "based on 1,980 pages; 42 results older than 30 days."
- Pages whose latest status is `gone` or `redirected-out` drop out of the score.
- A page the site's own settings (its include and exclude patterns) have left out since it was read drops out too, when the next full or incremental scan completes: it is recorded as `skipped`, with the reason, and its occurrences are neither open nor fixed (built in 1.0.15; until then such a page kept its last result in the score for good). A setting alone never moves the score, and robots.txt never retires a page, because one that cannot be read refuses everything. A page let back in is read again by the next scan.
- Pages whose latest status is `failed`, `blocked`, or `unstable` keep their last `scanned` result, flagged, until the stale limit.

### 7.4 Shown with every score

- Pages included, pages excluded and why.
- Criteria not testable automatically.
- Needs-review count.
- **False positives** count (items removed from the score by a reviewer; see §8.3).
- **Confirmed by review** count (needs-review items a person judged as failing; listed beside the score, not inside it).

### 7.5 Points gained

"Fix this to gain points" is computed by **simulation**: remove the issue's occurrences, recompute the site score, and report the difference. Because a criterion fails on a page if *any* check fails there, fixing one issue may gain nothing until related issues are fixed too. The UI says so: "Fixing this alone: +0.4. Fixing all 3 issues under 1.1.1: +2.1." Progress that doesn't change the score is shown as counts ("38 of 40 images fixed on this page"), never as a second score.

### 7.6 Versioning

Each scan records the formula version, rule-map version, and engine versions. A change to any of them puts a marker on the trend chart with a short explanation: since December 30, 2026 (asked for by the owner) a numbered dotted line on the chart of a site’s overview and on the public summary, and below the chart what each line was: the date, the score before and after, what was changed and why, with a link to the formula where it was one (`milestones.ts`, `ScoreLines.vue`). The public pages have for this the versions two scores differ in (`tools` in `PublicScore`), and nothing else. The small charts on the Sites screen have no lines.

**Decided December 20, 2026: no score for part of a site.** A site has a score only when every one of its pages is covered by a result. A page that could not be read (the scanner was restarted, the server did not answer, a firewall blocked it, the page would not hold still) and has no earlier scanned result to stand for it leaves the site **Not scored**, with the count ("Not scored: 32 of 35 pages could not be read"), rather than with a figure for the pages that happened to be read. A 100 over three pages of thirty-five says more than was measured. Pages that are gone, lead elsewhere or are not HTML are not pages of the site and do not count. A page that failed this time but has an earlier scanned result keeps that result, as before, and is marked as scored from it. The setting is `scoring.requireEveryPage` in `a11yblick.config.ts`.

**Decided December 21, 2026: a provisional score for part of a site.** The rule above proved too strict on its first large site: 13 pages of 4,500 that would not load left the whole site with no figure, and the people responsible for it with nothing to work from. A site with pages that could not be read now shows the score over the pages that were read, marked **Provisional** wherever it appears: in words first ("Provisional score: 13 of 4,513 pages could not be read, so this figure covers only the 4,500 that were"), with a link to the list of those pages and the reason for each. A score for which every page was read is marked "Every page read". (Until December 22, 2026 colour carried this too, green for complete and amber for provisional; it now says how high the score is, §11.1.) The public summary carries the same mark (`provisional` in `publicSummary()`), and the score history records which points were provisional. Nothing is assumed about a page that was not read. The setting is `scoring.whenPagesUnread` (`"provisional"`, or `"none"` for the rule of December 20), which replaces `scoring.requireEveryPage`.

**Decided December 21, 2026: a page that cannot be read can be set aside.** Some pages will not be read for a long time (a vendor's calendar that times out, a page behind a login), and each one keeps the site's score provisional for as long. An admin can set such a page aside, with a reason, from the page's own report; it is then not counted among the site's pages, the score stops waiting for it, and scans do not visit it (the address is recorded as skipped, "set aside by an admin"). It can be put back at any time, after which the next scan visits it and the score waits for it again. Three limits keep this from becoming a way to improve a figure:

- Only a page with no scanned result can be set aside. A page that was read has findings, and stays in the score.
- The score never says "Every page read" while a page is set aside. It says how many pages it covers and how many are set aside ("This score covers 4,500 pages. 13 pages were set aside by an admin"), with a link to the list and each reason. The public summary carries the count (`pagesSetAside` in `publicSummary()`), and nothing else about those pages.
- Setting a page aside and putting it back are each a step in the score's history and an entry in the ledger and the audit log, with who and why. If a scan already under way reads the page after all, it is a page of the site again.

"Set aside" is not a page status (§5.2): no scan gives it, and the page keeps the status of its last attempt. It is called "set aside", not "blocked", because `blocked` is already the status of a page a firewall answered for.

---

### 7.7 What is shown

Decided December 24, 2026. The standard the law names is WCAG 2.1 A and AA. A list that also holds AAA advice, WCAG 2.2 or best practices, however it is labelled, is read by a manager or an auditor as a list of failures. So a site shows only results about A and AA criteria. Its settings can add **AAA**, and **WCAG 2.2 and best practices**, each by itself; both are off to begin with, for sites that already existed too.

- It is about showing. Both engines still run in full, everything is stored, and ticking a box later shows what was there. It never moves a score.
- One rule, in `packages/db/src/views.ts` (`isShown`, `shownIn`), stands under every list, count, record, report, spot check and CSV. A screen cannot forget it.
- An issue that is not shown is not found by its address either: the answer says that it is outside the standard the site is checked against.
- An item about both an A or AA criterion and an AAA one is A or AA work, and is shown.
- Where such results are shown, each says "Not required for WCAG 2.1 AA".

## 8. Issues and their lifecycle

### 8.1 Identity

- An **occurrence** is one failing finding on one page.
- An **issue** is a group of occurrences with the same **fingerprint**: canonical check + normalized snippet (generated ids, digits, dates, and text stripped) + landmark context (header, nav, main, footer, etc.).
- Fingerprints deliberately **don't include WCAG criteria**, so rule-map changes don't create mass "new" and "fixed" churn. An issue stores its criteria as a list, updated when the rule-map changes.
- If a canonical check is ever split or renamed, a migration maps old fingerprints to new ones.

### 8.2 Occurrence states

| State | Meaning |
|---|---|
| `open` | Seen on the latest `scanned` result of its page |
| `fixed` | Its page was successfully rescanned (`scanned`) and the occurrence is absent |
| `page-gone` | Its page is now `gone` or out of scope |

An occurrence whose page wasn't scanned, failed, was blocked, or was unstable **stays open**.

- "Out of scope" includes a page that now answers as something other than HTML (`not-html`) or that scope rules exclude (`skipped`).
- **An element that only moved is the same occurrence.** Within one issue on one page, occurrences are matched to the new result by element path first; what is left over on both sides is paired in order. Adding a paragraph above a defect therefore does not produce one "fixed" and one "new".

### 8.3 Issue states

| State | Meaning | Score |
|---|---|---|
| `open` | At least one open occurrence | Counts |
| `fixed` | Every occurrence is `fixed` (none merely unscanned) | — |
| `page-gone` | Every remaining occurrence is `page-gone` | — |
| `not-reported` | Like `fixed`, but at least one occurrence was gone the first time its page was read after the tests changed | — |
| `false-positive` | A reviewer asserts the engine is wrong, with a reason; audited | Removed, and counted next to the score |
| `acknowledged` | Real, accepted for now (e.g. third-party widget), with a reason | **Still counts** |

An issue that reappears after being `fixed` reopens as **regressed**.

**No longer reported is not fixed** (decided December 25, 2026). An occurrence that is gone is `fixed` only if the scan that last found it and the scan that did not carry the same engine, rule-map (with trust and exceptions) and formula versions. If they differ, the change of tests may be why it is gone: it is marked `by_update`, shown as "No longer reported", left out of every count of fixes, and does not come back as regressed. A fix made between those two scans is worded the same cautious way. It is judged page by page, because an incremental scan reads only some pages. `scanning.revision` in the config file is raised when a change to the scanner itself can do this and no other version moves. An occurrence the W3C exceptions take back (§5.8) is removed, because there the reason is known. The same goes for a page that had a box in front of it (§5.15) in the scan that last found the occurrence or in the one that did not, or in which another button was pressed first: what a box covers or uncovers, nobody fixed.

### 8.4 Labels on new issues

- If engine, rule-map, or formula versions changed since the site's previous completed scan, new issues from that scan are labeled **"appeared after an engine update — may be a rule change rather than a site change."** The label is honest about the uncertainty.
- Otherwise new issues are **new**.

### 8.5 Needs review

Each needs-review item can be judged `pass` or `fail` by a person, with name, date, and note. Judgments are kept across scans while the fingerprint persists. They never make a pair fail, nor pass where no engine passed it; a pair with an item not judged a pass counts neither way (§7.1). Confirmed failures are shown beside the score (§7.4). A score reaches 100 only when every item is judged a pass (§7.2), and a verdict that changes the score is written to the history and the ledger.

**A false positive carries its reason.** An item an engine behind the score reported as a failure (low trust, or one failed it and the other could not tell) is judged a `pass` only with a written reason. An item an engine only asked about may be judged without one.

**What a person said is never told from the scan.** The comparison of the two engines is kept as it was when the page was read; whether its questions are open, who judged them, when and why, and whether a failure was marked a false positive, are read from the verdicts each time it is shown (`engineDetail`, `pageDetail`). Every figure opens onto its pages, how to fix each failure, and a way to set one aside (decided December 25, 2026).

**WCAG 2.1 A and AA first** (decided December 23, 2026). The work a reviewer has to do is about the criteria the score is about. Every count of Needs review (overview, pages, record, report, trust page) and of failures confirmed by review counts only items about a WCAG 2.1 A or AA criterion that can score, and the list opens on those. Items about AAA, WCAG 2.2 or best practices are kept, can be listed and judged, and are named as what they are: on the first large site they were 57,199 of 89,187 items, and hid the rest.

---

## 9. Data model (core tables)

| Table | Key fields |
|---|---|
| `sites` | id, name, base_url, sitemap_urls, scope rules, page cap, depth cap, schedules (full, incremental), content-area selector, robots override + reason, enabled_modules |
| `scans` | id, site_id, type (`full` / `incremental` / `urls`), trigger (`schedule` / `user` / later `hook` / `ci`), state, counts by page status, rate, eta, current_url, started/finished, last_progress_at, engine versions, rule-map version, formula version |
| `scan_requests` | id, site_id, type, urls, requested_by[], status (`queued` / `started` / `cancelled`), created_at |
| `pages` | id, site_id, url, first_seen, last_seen, latest_status, latest_scanned_result_id, content_hash |
| `page_attempts` | scan_id, page_id, status (§5.2), http_status, timing, error |
| `page_results` | id, page_id, scan_id, passed/failed/review/na pairs (JSON by criterion), screenshot_path, created_at |
| `checks` | canonical check id, name, criteria[], typical owner (content/code), help text (from rule-map) |
| `issues` | id, site_id, fingerprint, check_id, criteria[], owner (content/code), severity, state (§8.3), reason, first_seen_scan, last_seen_scan, label (`new` / `engine-update` / `regressed`) |
| `occurrences` | id, issue_id, page_id, node_path, snippet (redacted), found_by[], state (§8.2), **first_seen_scan, last_seen_scan, fixed_scan** |
| `review_items` | id, site_id, fingerprint, page_id, check_id, verdict (`unreviewed` / `pass` / `fail`), reviewer, note, reviewed_at |
| `spot_checks` | id, url, user_id, results, created_at (deleted after 24 h) |
| `jobs` | id, type, priority, site_id, payload, status, attempts, locked_at, run_after |
| `users`, `user_sites`, `sessions`, `invitations` | roles, per-site access |
| `audit_log` | actor, action, target, details, at |

Added while building Phase 1, all in the first migration:

- `page_results.pairs` holds, for each failed criterion, the ids of the issues that fail it on that page. That is what lets a reviewer's false positive leave the score (§7.1) without rescanning. It also holds the side-by-side engine comparison (§5.8).
- `occurrences` also carries the agreement label and the criteria that finding is charged to.
- `review_items` carries `present`: an item a person has judged is kept, marked absent, when it disappears from the page; an unjudged one is dropped.
- `module_runs` and `module_findings` hold what modules report. Nothing that computes a score reads them.
- The database is opened with Node's built-in SQLite driver (`node:sqlite`): nothing native to compile into the image, and the Nuxt server can import the same package.

**Occurrences are stored once and updated**, with first-seen, last-seen, and fixed-in scan ids, instead of one row per scan. A 2,000-page site with 50 occurrences per page holds about 100,000 occurrence rows whether it's been scanned 5 times or 500. Per-scan history comes from `page_results` and scan-level counts, which are small. Retention prunes `page_results`, `page_attempts`, and screenshots older than N scans.

---

### 9.1 The scan ledger

Decided December 20, 2026. The working tables keep page-by-page detail for a site's newest ten scans (§9, retention). That is enough to run the product and not enough to answer "what exactly did the scan of last March find on this page, and how do I know nobody changed it?" The people who ask that are auditors and counsel, and the answer has to be something that came out of the application unaltered.

- **`scan_ledger`**: one entry when a page is stored by a scan (its address, status and reason, what each success criterion came to, each engine's outcome per criterion, the scored checks that failed and on how many elements, the versions), one when a scan ends (its counts and the score it settled), and one when a reviewer's decision moves a score. No snippet of a page is written, so no personal data is.
- **Chained.** Each entry stores `prev_hash` and `hash = SHA-256(JSON([prev_hash, seq, at, kind, site_id, scan_id, url, entry]))`: the whole row, in an unambiguous encoding. The first entry follows from 64 zeros.
- **Append-only in the database.** Triggers abort any update, and any delete of an entry younger than `ledger_policy.keep_years` (from `retention.ledgerYears`, 7 by default). The table has no foreign keys: an entry outlives its site, page and scan.
- **Checkpoints out of the worker's reach.** The worker writes the ledger and runs untrusted pages. Every thirty seconds the web app copies the newest (seq, hash) into `ledger_checkpoints` in the accounts database, which the worker cannot open.
- **Verification** (`verifyLedger`; Admin → Answers for auditors; written to the audit log) recomputes every hash in order and compares the chain with every checkpoint. A ledger that does not begin at entry 1 verifies only if a checkpoint of a removed entry is itself older than the retention period, and no younger checkpoint's entry may be missing.
- **What this is not.** Tamper-evident, not tamper-proof. Someone who controls the server can rewrite the ledger and the checkpoints together. The newest hash is shown to admins and belongs on printed records and in off-server backups: a copy held elsewhere pins everything before it. Anchoring it to an outside service is §17 material.
- **Cost.** About 1.5 KB for each page of each scan; a 2,000-page site scanned weekly is roughly 160 MB a year.

**Compared with what the scores are made of** (since 1.0.79). A whole ledger shows only that the ledger was not changed. The score verification of December 29, 2026 changed a stored failure to a pass in a test copy: the score rose, the ledger verified, and nothing said that the two disagreed. Once a day (`recordCheck`), a process of its own now compares the result that the score reads for every page with the newest one that the ledger records for it from a completed scan (`compareWithLedger`), so that a result that was removed, or whose scan was called off afterwards, is found too: each criterion's outcome and the counts. A question beside a pass is stored as the pass and its question, and the entry has it as a question; that is not a difference. People's decisions are not in it, because they are kept beside a result and never in it. What cannot be read counts as a difference. Results from before the ledger began have nothing to be compared with; their number may fall and never rise. The outcome is kept in the accounts database, which the worker cannot open; a difference raises an alert, as does a comparison that cannot be made, and is on the public summary in counts. Whoever controls the whole server can still rewrite all of it, as above.

## 10. Security

### 10.1 The worker runs untrusted code

Every scanned page runs its own JavaScript in Chromium on your server. So:

- **No keys in the worker.** The encryption key and session secret live only in the `web` container. After v1, when sites need logins, the worker requests one site's decrypted session for one scan over the internal API with a scan-scoped token, injects it into that scan's browser contexts, and discards it.
- **Chromium sandbox on.** Chromium runs as a non-root user with its sandbox enabled, in a container with every capability dropped, a read-only file system and `no-new-privileges`. The seccomp profile (`deploy/docker/seccomp-chromium.json`) is the one Playwright publishes for Docker, with two changes: `chroot` is allowed (Docker allows it only to a container that holds the chroot capability, the worker holds none, and Chromium's sandbox calls it inside its own user namespace), and `io_uring` is not. **The worker proves the sandbox is on before it takes any scan, and refuses to start otherwise.** The proof is what only a sandboxed renderer shows: a user namespace of its own and one seccomp filter more than the container's. ("Under a seccomp filter" proves nothing in a container, where every process is.) `A11YBLICK_ALLOW_NO_SANDBOX=1` switches the sandbox off for a developer's own machine; it is not set in any compose file.
- **Accounts are out of the worker's reach.** The worker shares the main database with `web`, so a page that broke out of the browser could read scan results. Users, password hashes, sessions, invitations and the audit log are therefore in a second database (`accounts.db`) on a volume only `web` mounts. Session and invitation tokens are stored as hashes even there.
- **Network enforcement, not just interception.** The worker container sits on an internal-only Docker network that is also isolated from the host (no host address on its bridge; Docker Engine 27.1 or later), so nothing listening on the server itself can be reached from it. Its only route out is the egress proxy (`apps/egress-proxy`, a small proxy of our own: every decision in it is this project's address policy, `packages/net-policy`, the same code that guards the sitemap reader), which resolves DNS itself, connects only to the IP it vetted (so DNS rebinding can't work), and refuses private, loopback, link-local, carrier-grade NAT, and cloud-metadata ranges on every connection, including redirects, subresources, and WebSockets. Service workers and WebRTC are disabled in the browser as well.
- **Each page has its own way to the proxy** (`packages/scan-core/src/relay.ts`), with a share of its connections (`egressConnections`). A page that asks for more than its share is `failed`. So is one that was refused a connection because the proxy was full or not there, and it is tried again: a page that did not get everything it asked for may be missing the very part that fails, and its issues would be reported as fixed.
- **Limits:** a memory and a process limit on every container that faces the network, and half the usual processor share for the worker, so the web app comes before a scan when the server is busy; per-page timeouts, which also end an engine's own work (Alfa's audit runs on a thread that can be stopped); browser recycling.

### 10.2 Web application

- TLS everywhere; HttpOnly, Secure, SameSite cookies; CSRF protection on state-changing routes; security headers (CSP, frame-ancestors, referrer policy).
- Compression: the app's scripts and styles are compressed at build time. Pages and API answers are compressed by the proxy. The Nginx template does it only for requests the browser marks as the app's own or the person's (`Sec-Fetch-Site`), so that another site cannot use the size of a page to guess the CSRF token in it (BREACH). The Caddy variant compresses for every request.
- Every route requires a session except login, invitation acceptance, a link to choose a new password, first-run setup (token-gated), `/health` (a state for each part of the system, the time and the version; for an uptime monitor), and, when an admin has turned it on, the public summary (§10.5). A report someone has shared opens to whoever holds its link (§10.6).
- Passwords: minimum 12 characters, checked against a common/breached password list, Argon2id.
- Login protection: per-IP and per-account rate limits, progressive delays, temporary lockout, admin notice in the app.
- **Two-step sign-in** (built December 27, 2026; `packages/db/src/two-step.ts`): a code from an authenticator app after the password, by the open standard those apps follow (TOTP, RFC 6238: SHA-1, 6 digits, 30 seconds, one step either side). **It is required of everyone, in every role, without exception, and no setting turns it off; whoever has no authenticator app, or does not want one, cannot use the app** (since 1.0.88, decided December 29, 2026, by the owner; from 1.0.63 it was required of superadmins and admins, and a setting could change that). Someone who has not set it up is let in to their account screen and nowhere else, by the page and by the API, until they have (`01.gate.ts`). There are 72 hours for that (`accounts.twoStep.setupHours`), from the day the account is made, a link for a new password is used, or a superadmin turns it off for that person; after that the password alone does not sign in at all, and a superadmin makes a link for a new password. Without that end, whoever learned the password of an account nobody had finished setting up could have added a phone of their own, however long afterwards. It counts only once a first code was typed in, within 15 minutes. **Turning it on ends every session of that person, the one it was done in as well,** and puts a new one in its place, so that a copy of a cookie from before the second step is worth nothing after it. **Another phone** is set up with the password and a code; the old one works until the new one has shown a code. Nobody can turn it off for themselves. On the account screen wrong codes are counted apart from wrong passwords, so a right password does not clear them; five of either end every session. The code is looked at, and used up, only after a right password; someone without the password is not told that a code would be asked for. No code works twice. A wrong code is a failed sign-in like any other, and a right password without a code puts the count of failures back as it was and does not clear it, so it cannot be used to guess codes without limit. The lock slows a guesser and does not stop one, so there is an end as well: after 20 wrong codes in 30 days (100 until 1.0.108), each with the right password (`accounts.twoStep.wrongCodesMost`), somebody else has that password, and it stops working. The person needs a link for a new one; superadmins are told, and the audit log has it (`account.password-ended`). A right password without a code is no failure, but costs a whole check of the password: one network may do it 40 times in 15 minutes for one account (`accounts.signIn.codeAsksMost`). Ten backup codes of 80 bits, kept as hashes, each good once. Setting up another phone, making new backup codes, or changing the password needs the password and a code. A right password without a code is written to the audit log (`sign-in.code-asked`), once in 15 minutes for each address, so that someone whose password has become known can see it. A superadmin may turn it off for another person, and `a11yblick admin two-step-off` does so on the server; both end that person's sessions and are in the audit log. A screen that was left open leaves for the sign-in page within seconds of its session’s end (`live.ts`). **Tests that keep this so:** `apps/web/test/access.test.ts` reads every screen and every address of the API from the file system and asks each one as a visitor and as each role with a password alone, so that a new one that opens fails the build. **Limits:** the secret has to be readable to work out a code, so it is in the accounts database as it is, and in its backups: whoever can read that file can make codes, though not learn the password. A code can be passed on by a false sign-in page at the moment it is typed (a passkey could not). A restore puts back two-step sign-in as it was when the backup was taken, but a backup code works only if it still worked just before, and the restore names whose password or phone is again the one from before the backup (since 1.0.63). The session cookie bears the prefix `__Host-` (since 1.0.63), so a browser takes it only from this host, over TLS.
- **Emails to an account's owner** (since 1.0.89, all but the first kind since 1.0.90; `packages/db/src/owner-mail.ts`, `apps/web/server/utils/sign-in-mail.ts`): where email is set up, the owner is sent one when the account is signed in to from a network it has not used in 90 days (`accounts.signIn.networkKnownDays`) or since its password was changed: an IPv4 address, or an IPv6 /64; when the account is made with an invitation; when an authenticator app, a password or backup codes were set for it, but for the very first app when it is set up from a network the account is in use from; and when somebody gave the right password and no right code from a network the account has not used, at the sign-in page or in an open session. The last waits 15 minutes and is dropped when a sign-in from there was finished. Each says when, from which network address, and what to do. None has a link, and none repeats what the browser said of itself, because whoever signed in could have written that. A network becomes known by a finished sign-in or by making the account there, and not by setting up a phone in a session, which may have been copied. A message is written to the accounts database in the same step as what it tells of, so that neither is there without the other; it holds nothing up, and is tried again for most of a day (`accounts.ownerMail.waitMinutes`), with the same key each time, so that the mail service sends it once. None is sent that is older than a day. In 24 hours there are at most 10 of one kind for one account, and 3 about a typed password, so that one person cannot use up what the mail service allows for everyone; the last says so. The audit log says what became of each (`sign-in.new-network`, `account.owner-told`). **Limits:** a message tells and does not prevent. None is sent for a sign-in from a network the owner uses too (an office has one address for everyone in it), nor for what is done with a copied cookie other than the above; and the mail service learns the owner's address, the network address and the time.
- **A title** (since 1.0.89): what a person is called at work, typed by whoever may manage the account. The person sees it in place of the name of their level, with what the access opens; Admin → People shows both. No right hangs on it, and there is no further level for people who only read: that is the Auditor's (decided December 29, 2026).
- **What a level does not allow is marked** (since 1.0.89; decided December 29, 2026, by the owner; `NeedsLevel.vue`): in teal, which means nothing else, and with a lock, so that color is never the only sign. The notice names the level needed, and sends the person to the help desk where the instance names one, and not to the web developer. Auditors read and download everything (CSV and Word), and change nothing.
- **Not planned** (decided December 29, 2026, by the owner): passkeys, because the people who sign in do not have them and the agency's IT department is not set up to support them; and a penetration test by an outside firm, which the agency is not expected to commission. The limits this leaves are stated wherever the security is described: a false sign-in page can pass on a code while it is valid, and no outside firm has tested the software.
- **Asked for on the sign-in page** (built December 31, 2026; `askReset`, `apps/web/server/utils/forgotten.ts`): where email is set up, anybody can type an address on `/forgot`. The answer is always the same and is given before anything is looked up. If the address has an account that is open and has two-step sign-in on, a link goes to it, made from the instance's own address and never from the request. It works once, for an hour. It changes nothing until it is used: the old password works, sessions go on, and it ends no other link, or anybody could end the one its owner has. Three a day for one account (`accounts.forgotten`). It does nothing for an account without a second step, also when that is taken off after the link was made: the mailbox would then be all that is needed. Wrong codes stay counted when it is used, and once too many of them have ended a password (`users.password_ended_at`) no such link is made or works until a superadmin has made one: whoever reads the mailbox gets no new guesses. Each request that is worked on for an account is counted (`password_asks`: one row for each 24 hours, with the number of requests and of emails, for 90 days), whether or not it sent an email. The owner sees the rows on `/account`, and whoever may manage the account sees the newest on Admin → People. The audit log holds each link sent. Neither holds a network address, and nothing is kept for an address without an account. Requests dropped in a flood are not counted, and the screen says so. **Limit:** somebody can cause three emails a day to a person whose address they know, and the person then has to ask a superadmin for a further link that day; the three that came work.
- **A forgotten password, by a superadmin** (built December 27, 2026): a superadmin makes a link with which that person chooses a new password; on the server, `a11yblick admin reset-password` does. It works once, for 24 hours; only the newest works, and only while its maker is still a superadmin. Only its hash is kept. Using it ends every session and lifts a lock, signs nobody in, and leaves two-step sign-in on. Nobody makes one for their own account in the app: that needs the present password. A superadmin can therefore take over another account by using the link themselves; the audit log then holds that they made it. A change of the password that was under way when the link was used is refused, because the session it came from has ended. **Limit:** whoever knows the old password and changes it before the link is used ends the link; the link then says that it is not valid, and a new one is made.
- **Changes to other people's accounts** (since 1.0.53; `apps/web/server/utils/confirm.ts`): before an invitation, a link for a new password, a change of role, of sites or of name, disabling or enabling, or turning off someone's two-step sign-in, a superadmin types the password again, and a code where two-step sign-in is on. It holds for ten minutes and for that session. A stolen session alone therefore gives nobody lasting access. Signing a person out and lifting a lock do not ask for it.
- **A request is judged when it is whole.** The session and the role are read again after the last byte of a request that changes something, and again after any wait for a turn, so a request held open does not keep rights that have ended since.
- Sessions: idle timeout and absolute lifetime; revoked on password change; "sign out everywhere." Whenever all sessions of a person are ended, the invitations and links for a new password that they made and nobody has used end too: whoever else had a session may have made them.
- Roles: `admin` (users, all sites including adding and deleting them, instance settings), `editor` (assigned sites: settings, scan requests, review, false positives), `viewer` (assigned sites: read and export).
- Audit log: sign-ins, failures, lockouts, user/role changes, sites added and deleted, site settings, false-positive and acknowledged decisions, review verdicts.

**Decided December 20, 2026: four roles.** *Superadmin*: everything. *Admin*: every site, adding sites, their settings and schedules, scans, reports, verdicts, and the admin screens that read (audit log, ledger, answers for auditors, system); not people and their access, the public summary, lifting a sign-in lock, or deleting a site, which are a superadmin's, because they decide who sees what and what the public sees, or cannot be undone. *Editor*: on the sites they are given, scans, settings, verdicts and reports. *Auditor* (stored as `viewer`): on the sites they are given, everything on screen, down to the element, and nothing that changes anything or leaves the app: no scan, no setting, no verdict, no CSV. A report on paper or in a file is asked of an admin. The instance always has a superadmin who can sign in. **Since 1.0.66** (decided December 28, 2026, by the owner) only an admin or a superadmin changes a site's settings, starts a full scan or rebuilds a site (§17.3), because each is work for a server, and only they acknowledge an issue or mark it a false positive, because that takes a failure out of the score. An editor scans what changed, once the whole site has been scanned, and single pages, passes or fails items under Needs review, writes notes, and downloads and shares reports. An editor changes or takes back only their own verdicts; an admin anybody's, and only an admin takes back all passes of a kind at once. What holds for the whole app, such as the list of file servers, and a site's webhook, which is a secret, are a superadmin's; deleting a site asks for the password again. A superadmin may do everything the app can do; what nobody can do in it is change or delete a note or a ledger entry, or read a kept secret. An auditor reads every site, prints and downloads its reports, and reads the evidence and the ledger; starts and changes nothing (no scan, rebuild, setting, verdict, note or shared link); and does not see the audit log, the people or the System screen, which hold addresses of staff and details of the server. An editor still sees only the sites they are given. Where a level does not allow something, the field is disabled or the button absent, and the screen says which level is needed and to ask the help desk for it. **Since 1.0.111** (decided December 31, 2026, by the owner) an editor starts scans of every kind on the sites they are given, a full scan and the first scan of a site included, to see how what they published does. Rebuilding a site, its schedule and cancelling a scan that runs stay an admin's. An auditor still starts nothing. **Since 1.0.70** (decided December 28, 2026, by the owner) an admin also manages editors and auditors: invites them, changes one into the other, sets an editor's sites, revokes and restores their access, signs them out. An admin cannot act on an admin or a superadmin, cannot make one, and does not make a link for a new password, turn off two-step sign-in, lift a sign-in lock or decide who must use two-step sign-in; those stay a superadmin's. The same confirmation (password, and code where two-step sign-in is on) comes first. **The access of an editor or an auditor ends by itself**, 30 days after they accept unless a superadmin chose another number from 3 to 365, or no end (`accounts.access` in the config); an admin gives and renews 30 days and nothing else. The end is checked at every request and at sign-in, so an open session stops at that moment; the account and the record of what it did stay, and the access can be renewed. Only somebody who gives the right password is told that access has ended. Admins and superadmins have no end date. Accounts that were there before 1.0.70 have none until one is set (accounts migration `0011`). **Admin → People** shows every account in one table: level, sites, days left, last sign-in, and a Revoke button that asks once more. A superadmin is stored as an admin with a flag (accounts migration `0004`), so no table was rebuilt; accounts that were admins before it are superadmins.

**What the audit of December 31, 2026, left as it is.** Whoever can read a person's mailbox can ask for a link to a new password. The code from the phone is still needed, and such a link neither gives back guesses at the code nor ends a lock that wrong codes caused. An admin reads the whole audit log, sign-ins of superadmins included; it holds no password, code or link. A restore of the accounts database brings back no password that had ended because its codes were guessed, keeps the wrong codes counted since, and keeps a phone that was connected since the backup.

### 10.3 First-run setup

On first start, `web` prints a one-time setup link (60 minutes). Without the token, a new instance shows only a "setup pending" page, so a stranger who finds the domain first can't claim it. Setup creates the first admin and destroys the token. `a11yblick admin create` (run inside the container) is the fallback.

### 10.4 Data

- Snippets are redacted at capture (§5.6).
- Backups contain everything; the docs tell admins to store them encrypted and off-server.
- The worker can write the scan database and its folder, so neither is taken on trust (audit of December 24, 2026). The web app reads nothing from that database while it holds anything whose definition is not, word for word, one that our migrations make: a table, an index, a view, a trigger or a virtual table (`foreignSchema`; the fifth audit got past the first form of this check with a computed column). Values are not trusted either: each stored list or record is read by `packages/db/src/stored.ts`, which leaves out what is not what it should be: it answers 503, the status page says the database is down, and the superadmins are told by email. A backup is taken only from a plain file, bears a backup's name only once it is whole and holds the tables it should, and is checked the same way before it is put back.
- Nothing from any commercial product (screenshots, exports, text) is stored in the repo or the app. Personal comparison notes live in the git-ignored `reference/` folder.

### 10.5 The public summary

Decided December 20, 2026. The first design had nothing public. The owner needs one address to give a manager, an auditor or a lawyer that shows the sites are being checked, without making accounts for them.

- **Off by default.** An admin turns it on (Admin → Public summary), chooses which sites are on it, and names the contact. Each change is in the audit log. Turned off, the page and its address answer as any other closed route does.
- **The figures on the sign-in page** (decided December 30, 2026, by the owner), in the look of the document checker’s home page: pages tested, checks made and files linked to, for the whole instance, beside what the tests of the software measured (`GET /api/public/figures`). The numbers of scans and of sites are left out, by the owner’s decision: beside the number of pages, a reader who takes a page for a site would think that most had not been scanned. The first two are counted from the scan ledger (§9.1), which keeps every result, so they never go down when old results are cleared. No site, address, score or grade is in them. With the public pages off, there are none. a11yblick.com shows the same totals of the project’s own installation on its home page, with the time they were counted: built in when the site is built, and brought up to date once a minute while the page is open, by way of the site itself (`/figures` in `netlify.toml`), so that a visitor’s browser talks to that site alone.
- **What it shows:** for each chosen site its name and address, the Automated WCAG 2.1 AA score, the number of pages in that score, the date of the last completed scan, how many scans have completed, and the score each time a scan settled it. Then what the two engines are, with links to their makers' own pages, how to read a score, what a score does not show, and who to contact.
- **How each score is made** (decided December 24, 2026, by the owner, who is asked it by people outside the team; until then no per-engine figure was public): the tests passed and failed and the score for Alfa alone, axe-core alone and the two combined, and in words how they are combined and that the result is not an average.
- **Every number the score is made of** (decided December 27, 2026, by the owner: this page is the first thing an auditor, a lawyer or a manager sees, and has to be exact). The number of tests that wait for a person stands beside those passed and failed, so that a reader can work the score out. Until then the page said only that something was waiting, and showed 100.0 for each engine beside 99.9 for the site with no figure that explained it. Where the score is lower than both engines’ own, or leaves out failures an engine reports, the card says why, from the results themselves (`whyNotCounted`): the published exceptions, a person’s verdict, a question still open, or a failure marked as incorrect, each with its number. The chart ends at the score as it is now, also when a person’s decision has moved it since the last scan, and the card gives the day the way of scoring changed, before which no score is shown.
- **A small picture of each home page** (decided December 24, 2026, by the owner), so that a reader sees that these are different sites: the top 800 pixels, taken by the scanner when it reads the home page, with nothing outlined. Until 1.0.52 form contents, email addresses and phone numbers were covered in it as in §5.6; the owner decided on December 27, 2026 that it shows what any visitor sees, with nothing covered. The scanner is never signed in, so it can show nothing that is not public. It is taken last, once its images can be drawn, and until two in a row are the same, because the first picture the server took of a page could lack an image that the next one had. **Every scan that is completed takes a new one, full or partial** (decided December 27, 2026, by the owner): a scan that reads the home page takes it then, a nightly scan that finds the home page unchanged takes it as it looks, and a scan of other pages opens the home page for the picture alone, once it has ended, for `picture.homeLookMs` at most, which changes no result and no score. No scan opens the home page a second time for it. The old picture stays when the home page cannot be read, when the site's settings or robots.txt leave it out, or when an admin has set it aside. It is on the Sites cards too. `GET /api/public/picture/<site>` answers only for a site on the summary, while the summary is on. A page's own picture, which outlines failures, is never public. **A page chosen for Proof** (§11) gets a second, clean picture of the whole page, covered in the same way, the next time it is read (decided December 25, 2026): choosing it marks the page for the scanner (`pages.proof_picture`), and `GET /api/public/picture/proof/<page>` answers only while the page itself is on Proof, by the choice kept in the accounts database.
- **Each site's tags** (decided January 1, 2027, by the owner; §11.2): what kind of thing it is, such as a website or a web app, with the same links and the same notice as on the Sites screen. The figures at the top of the page stay those of every site on it.
- **What the score does not cover** (since 1.0.63; `apps/web/app/utils/standing.ts`, where each sentence is made from the figures and tested): whether a scan of the whole site has come to its end; at least how many addresses, or lists of them, the last one left out because of its limits or because a list did not open; how many the site’s robots.txt keeps scanners from; whether the settings keep scans to some parts of the address, and how many; and, for a site without a score, why in one word. Counts, never which. “Every web page in scope was read” is said only when none of these speaks against it, and a site with pages past its limits, or without a completed scan of the whole, shows 99.9 at most (§7.2).
- **The files its pages visibly link to** (the count since 1.0.61, their names and links since 1.0.66, both decided December 28, 2026, by the owner; §17.2): how many, said not to be in the score, and “at least” that many while a page of the site is not in the score, is still to be read for files, or has more links than are read; how many of them are local (on the organization’s own servers) and how many external, once a server has been named; and each file’s name, which opens it. A setting of each site, “Show detailed file information on public summary”, turns the names and links off, as for an intranet (decided the same day): such a site gives its counts alone, and the list answers as if it did not exist. It is on for a site just added, which has no files until its first scan. It is kept in the accounts database (`filesUnnamed`), which the worker cannot open, and each change is in the audit log. After a restore the summary is off; the setting is then as it was when the backup was made, and has to be checked before the summary is turned on again. The card names the first few (`publicSummary.filesOnCard`), and `GET /api/public/files/<site>` answers with the whole list, for a site on the summary, while the summary is on. Never their grades, nor which pages link to them.
- **Content on other services** (since 1.0.79, asked for by the owner on December 29, 2026; §10.9): how many story maps, dashboards, videos and forms the site's pages lead to, how many of them were tested at their own address and how many fail there. Counts, never which, and said not to be in the score.
- **Whether the stored results are what the scans recorded** (since 1.0.79; §9.1): the last daily comparison with the ledger, in counts for the whole instance.
- **What it never shows:** a finding, a page address, an issue count, what is waiting for a person (only how many tests do), a download, any person but the contact, or any site not chosen. `publicSummary()` in `packages/db` is the only source of the page's data, and tests list its fields exactly.
- With it, four more pages are public: "Can I trust this?", "Proof", "Technical details" and "How this was built" (`/trust`, `/proof`, `/technical`, `/built`, `GET /api/public/trust`, `GET /api/public/proof`), and since 1.0.79 "Score verification" (`/verification`, `GET /api/public/verification`; §15.6). "How this was built" (since 1.0.51, decided December 27, 2026) answers how one developer can offer this: who made each part, what is shared with Siteimprove and what is not, how to check the results independently, that an AI coding assistant helped to write the software, and that there is one maintainer. Its words are in `apps/web/app/utils/built.ts`, for the app and a11yblick.com alike. They say what the software is and what its test suite measured; the instance's own counts on the trust page are shown only to people who are signed in. The Security page is never public in the app.
- **Real pages on Proof** (decided December 24, 2026): a superadmin may choose up to 12 pages, one by one, to show there with their real scores. None is shown until then. Each shows its address, site name, scan time, its score, each engine's own figure, how many results wait for a person or were set aside, and the names of the requirements it fails; never an element, its code or an issue (`packages/db/src/proof-pages.ts`; the tests list the fields). A page that is in more than one site is not guessed: the superadmin is asked which, because the site's name is shown. The choice is kept in the accounts database and written to the audit log. A link opens the page in WebAIM's WAVE; a11yblick itself sends WebAIM nothing.
- The switch, the contact and the chosen sites are kept in the accounts database, which the worker cannot open (security audit of December 20, 2026). A restore turns the switch off, as it may have been turned off since the backup.
- **At most two public pages at once are worked out for one network,** and 60 more wait (`instance.publicPagesPerNetwork`); beyond that the answer is 429. This is no protection from a flood out of many networks, which belongs in front of the server.
- **The totals on the sign-in page cover every site,** also those that are not on the summary. They are sums over all sites since the first scan, with no site named. Somebody who watches them all day could learn that some site was scanned and about how many pages it has.
- **A page for each site** (since 1.0.92, decided December 30, 2026, by the owner, so that a site can link to its own result): `/summary/<short name>`, with `GET /api/public/summary/<short name>`. It shows what the summary shows of that one site, taken from the summary’s own answer (`publicSitePage()`), so the two cannot differ and nothing more is public: where the site stands, in sentences that stand alone when quoted (`inWords()`), a large chart of its scores, every scan and its result, how the score is made, the files, the counts of third-party content, and how the testing is done. It is read-only: only `GET` is let through, and the page has no form. It opens while the summary is on and the site is on it. A site that is not on it answers as one that does not exist. The short name is the one in the site’s settings (§11.2); changing it breaks links to the page, which the settings say.
- The summary is one page (`/summary`), a page for each site, and read-only addresses for both (`GET /api/public/summary`, and the same with a short name). An open page asks again every `publicSummary.everyMs` (five seconds), with a button to pause it. The server works a site out again only when something was written to the database: at once when its score moved or a scan of it ended, and otherwise after `publicSummary.restTimes` as long as the work took, because the largest site takes more than a second (`apps/web/server/utils/kept-sites.ts`). Until 1.0.66 the page asked once a minute. With the summary on, a visitor to `/` who is not signed in is sent to it; it links to sign-in. It asks search engines not to index it.
- **Status** (`/status`, `GET /api/public/status`) is public with the rest: one state for each of the web app, its database, the scanner, the nightly backup, the off-site copy (where one is set up) and the disk, whether a scan is running, the time and the version, and nothing else. `/health` says the same to an uptime monitor, from the same code (`apps/web/server/utils/health.ts`), so the two cannot disagree: it answers 503 when the database cannot be read, and 200 with `"status":"degraded"` when scores can be read but the scanner is silent, the backup or its off-site copy is late, or the disk is nearly full (`instance.diskLowPercent`). The header of every page carries it as a dot and a word: green, yellow when degraded, red when the database cannot be read. Signed in, the status page goes on to the queue, the last day of scans by kind (full, incremental, chosen pages), for an admin the sites added and deleted in that day (from the audit log), what each part last reported, the ledger, the disk and, for an admin, the server's memory and swap, with a warning when little memory is available (`instance.memory`; an alert is kept when it lasts) (`GET /api/status`): counts and times, no site named. Every page ends with a bar: the version, the time of the last commit it was built from, the same indicator as a mark and a word, and links to the changelog, the security audits and the source. What an admin needs beyond that stays on Admin → System.
- It never says "compliant" or "conforms": it says what was measured, and that a person still has to check what a machine cannot.

### 10.6 Reports shared by link

Decided December 26, 2026, by the owner. Some failures can be fixed only by people who have no account and should not need one: those who write a page, and the companies whose content is shown inside it. They need a page that can be sent to them, that explains the problem in plain words and says exactly what to change.

- **Two reports, one site each.** *Images of text* (`imageReport`, §5.12): each image once, with every page it is on. *Third-party content* (`othersReport`): failures of WCAG 2.1 A and AA inside a frame from another address, known by the frame's host (§5.8), by supplier and page. Both show only what still stands, so they get shorter as pages are fixed and scanned again.
- **Who makes a link:** anyone who may change the site. It is in the audit log, without the link. **Who reads it:** whoever holds it. It cannot be guessed (256 random bits), works for `accounts.sharedReportDays`, and stops at once when it is turned off, when the site is deleted or when a backup is restored. It outlives the account that made it, because the reader still needs it; the site's screen lists every working link, with who made it, for anyone who may change the site to turn off.
- **What it carries:** the site's name and address, the time of its last scan, the pages and results of that report, and those pages' pictures. No score, no other issue, no person. The pictures are the ones the app keeps (§5.6), with form contents, email addresses and phone numbers covered; they also show the outlines the scan drew for other results, and the report says so. The fields are listed in `apps/web/test/access.test.ts`.
- **Kept in the accounts database,** as a hash, because the worker opens the other one and must not be able to make a link. Counted at most once every thirty seconds for each link. Search engines are asked not to index it.
- **Never for a site behind a password** (since 1.0.109). No link can be made for one. When a password is set, the links the site had end, and stay ended when it is removed (`setSitePassword`); the audit log says how many.
- **Exact about its limits.** An image listed for its text is a question for a person, and the report says so. A supplier's own page that the site only links to is not in the report, and the report says that too. Content in which no failure was recorded is not called accessible.
- **Third-party embeds are told apart from the site's own content wherever the score is explained** (decided December 27, 2026, by the owner, who cannot correct them and has to be able to show it). A test that fails, or waits, only because of content in a frame from another address is counted apart (`countEmbedded`), on the site's overview with the suppliers' names, and on the public summary as two counts with none. An issue whose every open element is in such content is listed as a third party's, and the issue list can show those alone. They stay in the score: visitors meet them on the page. A test the page's own content fails as well is never counted as an embed's. Content from the site's own address, or from one under its name, is the site's, though it stands in a frame that no engine can place an element in; where one frame is inside another, the innermost says whose content it is. What is counted is what stood in the last completed scan, as for the score: a scan under way changes neither. **Since December 29, 2026 (by the owner) what is left to fix is counted apart as well** (`thirdPartyFailures()` in `packages/db/src/embeds.ts`): "Pages with failures", elements and groups are of the site's own content and code, and "Third-party content issues" stands beside them on the site's card and overview, with the pages, the suppliers and a link to the report. A page with both kinds is in both. The score counts both, and the cell says so. The issues list, "Fix first" and a site's full CSV hold only the site's own unless asked (`owner=all` in the address, which every link from a figure that counts both carries). `/third-party` lists such content on every site the reader may see, with a CSV (`exportOthers`). The words for who can fix it are in `ThirdPartyWhose.vue`: whoever made or supplies it, since the organization can be the author of a chart made with a supplier's tool. `othersLetter` makes the same report as a Word document (`docx.ts`, no field codes) for e-mail; its type of content is what the supplier is known for (`contentKind`), and it says so. Page titles are kept for it (`pages.title`, redacted, migration 38).
- **Where third-party content is on a page** is recorded with the page's picture since 1.0.39: the host and the place, asked of the browser and not of the page, and nothing more of the address. It takes no part in any result.

### 10.7 Notes

Decided December 26, 2026, by the owner. Some problems can be corrected only by people outside the team, and some of them answer that they cannot or will not. An auditor or a lawyer has to be able to see that the problem was found, that those people were told, and what each of them said.

- **A note is permanent.** Notes are added one after another, without a limit on how many, to a site, a page, an issue, an entry in Needs review or a third-party supplier. None can be changed or deleted: no route does it, and triggers in the database refuse it. A correction is another note. Adding one is always optional.
- **What a note holds:** the date and time, set by the server; the name and address of the account that wrote it down; what happened (told; they will fix it; they cannot; they will not; something else); optionally who; the words as they were pasted, up to `accounts.noteMaxChars` (without the unseen characters that turn the direction of text); and, in words, the site, the page and the problem, so that it can be read when those are gone. The writer's address stands beside the name on every screen and report, because people can change their own name in the app and not their address. The time is when the note was added. It does not say when a pasted message was sent, and the report says so.
- **Tamper-evident, not tamper-proof.** Each note carries a hash of its whole row and of the note before it, as the scan ledger does (§9.1). Control characters other than tabs and line breaks are left out when it is written, and it is read back and checked before it is kept. `doctor` and the report check the chain. A person who controls the server could write the whole record anew, or cut off its latest entries; the hash of each note is also in the audit log, so a note missing from the end of the record is noticed too, as is a missing or altered trigger (seventh audit); and a copy of the latest hash held by someone else fixes every note up to it.
- **Kept for good.** No retention rule applies. Notes outlive their page, issue, site and author. They are in every backup, because they are in the accounts database, which the worker cannot open. A restore reads the notes of the database it replaces and adds those written since the backup, with what the audit log said of each, vouching for none anew: one changed or taken away before the restore is reported after it too; when it cannot, or the two records differ at any number they share, it says so and names the file that holds them. It refuses to run while the accounts database is in use, unless forced.
- **No script can fill the disk with them.** One account can add `accounts.notesPerHour` in an hour and `accounts.notesPerDay` in 24 hours (seventh audit).
- **Known by what they are about, not by a number.** A note on an issue is kept under the issue's fingerprint and one on a page under the page's address, because numbers can be given again after a restore (seventh audit). The report says how many notes carry the site's number or address and are not shown under it.
- **Who sees them:** whoever may see the site reads them, an Auditor login included; whoever may change it adds them and downloads them. An admin downloads every note of every site, deleted sites included, and `a11yblick notes` prints the same. They are never in a report shared by link, on a public page or in an address the public can ask, and they never move a score or the state of an issue.
- **The report** (a site's "Notes" screen, made to be printed) lists each matter with what was found and when, what is wrong and how to fix it, how it stands now, and every note in order.
- **An entry in Needs review** is dropped and made again as scans come and go, so a note on one is kept under its check, place and HTML and not its number. When those change, the note no longer shows beside the entry; it stays on the page's screen and in the report.

### 10.8 Manual approvals

`/sites/:name/approvals` (decided December 27, 2026; `packages/db/src/approvals.ts`) answers "what did a person approve, who, and when?" for an owner, an auditor or a lawyer. An approval is a question in Needs review judged a pass, or an issue marked as a false positive. One row is one act: what was given with one press of a button, by one person, at one time, for one check. It opens onto every element covered, on every page, and says which are no longer reported there. Passes given to many at once that a later scan ended, and that nobody has judged since, are listed below with that scan. The screen shows what stands; an approval taken back by a person is in the audit log. Everyone who may see the site may read it; the download is for those who may change it. It is never public.

---

### 10.9 Content published on another service

Decided December 29, 2026, after a story map with 13 failures, linked from the pages a person looked at, was in no list.

- **What it is.** An item on a service listed in `elsewhere.services`: a story map, a dashboard, a video, a form. Any other outside website is not opened. A list of all outside links, with those that are broken, is a possible later item (§17), not decided.
- **Its address.** Noted when a page is read, from its visible links and its frames. Spellings of one item become one address, and nothing of the query is kept but what says which item it is, because an address can carry a token or an e-mail address.
- **The rule** (decided December 30, 2026, by the owner; since 1.0.92; it replaces the author's confirmation and the question whether the organization published an item, both of December 29). The list says where the content is, what it is, and what is left to do. Content **shown on a page** is tested where that is possible. Content that is **only linked** is not tested, because other organizations' websites are not scanned. What fails, could not be tested, was not tested, or has a question only a person can answer, **a person fixes or passes by hand**. What is shown on a page, and in which the test finds and asks nothing, needs nobody.
- **A pass always has a note,** of 10 characters at least: an e-mail that says the content may pass, pasted, or the person's own reason. It is kept with the item, and as a permanent note (§10.7) under the item's own address, so a later one is added and taking a pass back leaves them all. No pass is kept without its note. The same holds for a question in Needs review about an element inside a frame from another address: it is passed with a note, and no pass for many covers it (`NOT_FRAMED`, `packages/db/src/embeds.ts`; `setVerdict`). A passed item is not tested, counted or flagged again.
- **What the cross-check alone fails in the content is a question about it, and a test of which a part did not finish is no clean result** (since 1.0.101): either needs a person, as an item that could not be tested does.
- **Until it is passed, the site's score is 99.9 at most** (`held: "third"`, §7.2). What each page led to is kept with its result (`page_results.third_party`, migration 42), so that a scan under way, or cancelled, moves no score; a pass, one taken back, and a test that changes the score are each in its history and the ledger. The calculation is the same, so the formula keeps its number; a site that stood at 100 gets an entry in its history that says that a case was added and the site did not change. The scores of single pages are not held by it.
- **The test.** The worker opens one item at a time, only while no scan runs, through the egress proxy, and obeys the service's robots.txt. What is not to be tested is opened for its title and its picture alone. It is opened again after a week. A test that could not be made leaves what was found before, with its date and the reason.
- **Not tested, though it is shown:** an address on YouTube, Vimeo, Google Docs (all but its forms) or Issuu, which opens a page of the supplier's own website with the content inside it (`inside` in `elsewhere.services`). A test of it reported on that website: one video was listed with 336 failing elements, 333 of them one fault in YouTube's page. What was found there before is no longer shown.
- **Never counted in the score.** The score counts the site's own pages and what is shown on them. What fails at another address is listed by itself, and is on no public page and in no report shared by link.
- **Its limit.** Some story maps load a part only while it is in view and remove it afterwards, so a part can go untested. The page says so.
- **Finding it comes before testing it** (decided December 29, 2026, by the owner; since 1.0.82). Every item is in the site's list, the list for all sites, the CSV and the Word report, whatever a test said. One with no result is said to need a person, and never that it passed or failed. The Word report asks for an answer and says what to check with: the supplier's guidance first, then extensions that run in the reader's own browser (`elsewhere.checking`). It never gives a note. The public summary has the number passed by a person.
- **Its picture** is taken when it has opened and before it is tested, so that one too slow to test has one. What is private in it is covered, as in a page's picture. It is `content-<id>.jpg` beside the site's other pictures, for people who may see the site and in the Word report, and nowhere public.
- **The test is an extra, and short:** `elsewhere.pageMs`, once in `elsewhere.testAgainDays`.
- **At most `elsewhere.perSite` items and `elsewhere.linksPerSite` places are kept for a site** (since 1.0.109 the first is said and the second exists): a page is not trusted to be modest, and a list without an end once filled the web app's memory. Past either, the list says that it is not complete and the site shows 99.9 at most, whatever was passed.
- **A scan that is cancelled changes nothing here:** what its pages led to before is put back.
- **On a site's card:** two numbers, each under a label of its own, which are never added up: the elements that fail inside the site's pages, which are counted in the score, and the items a person has to fix or pass, which keep the score from 100. What the test came to adds up to the number of items. The sources and the first few items by name (`elsewhere.onCard`) open under “Details” (since 1.0.92). An item whose title is only the name of its service, as a video's can be, is named by its kind and the number in its address.
- **The page on the site comes first** (asked for by the owner on December 30, 2026; since 1.0.91): in the site's list, the list for all sites, the CSV and the Word report, the pages that link to an item or show it stand before the item's own address, in sight and not behind a count.

## 11. Interface

### 11.1 Look and feel

A new design, deliberately unlike commercial dashboards, **inspired by Swiss (International Typographic Style) design** and built with Nuxt UI v4:

- Strict 12-column grid, asymmetric left-anchored layouts, generous space.
- One family look, shared with the sister sites audit.icjia.app and accessibility.icjia.app so that moving between them is easy (decided December 20, 2026): Archivo for text and Archivo Black for headlines and figures, both self-hosted; near-black pages; thick white rules; small tracked capitals for labels; flush-left text. The landing site (`apps/site`) uses the same.
- **The score is a number, not a gauge**: a large numeral with a thin trend line, a dot on it for each time the score was settled, and the dates. No dials, rings, or donuts.
- **The sign-in page opens as the public summary does** (decided December 29, 2026, by the owner): a block of the accent that says what a11yblick is, the form in the outlined box beside it, the three engines below under rules in the data color. The form is first in the page, so also on a phone and for the keyboard. The invitation, new password and setup pages share the layout (`layouts/bare.vue`).
- **One bar at the foot of every window** (decided December 29, 2026, by the owner): the same in the app, signed in or not, on the sign-in page, in a shared report and on a11yblick.com. The version that runs, the last commit, the status, and links to the changelog, the security audits and the source. It stays in sight while the page scrolls, except in a window lower than 30 rem, as when a page is enlarged, where it would take too much of it. The version and the status are asked of `/health` when a page opens, once a minute, and when its window is looked at again; a page left open through an update says so and offers to load again. a11yblick.com asks its own address (`/running`), which Netlify passes on to the project’s installation. The parts are in `apps/web/app/utils/bar.ts`; `apps/web/test/bar.test.ts` compares the two.
- **Each block of data stands in its own panel** (decided December 22, 2026; before that, hairlines and space alone separated them, and with several sites and many figures on a screen it was hard to see where one ended): one panel for each site in the list, and one for each block on a data screen. A panel is square and flat, with a hairline round it and a thick rule on top; rules inside it are thin. Long tables are broken by a heading row where the subject changes (the four WCAG principles; scored and not scored). Passages of text keep rules and space. No shadows, no rounded corners, no gradients or illustrations. On paper there are no panels. Since December 25, 2026 a panel is also a clearly different shade from the page (dark theme: lighter; light theme: darker than a near-white page; made stronger the same day), on a11yblick.com too, and where several sites share a page each card has its site's name in a bar across the top: readers could not tell which figures belonged to which site.
- Near-black, near-white, greys, one accent color: red, for the brand, buttons, links under the pointer, the focus ring, section labels and what is selected. **What was measured is not drawn in the accent** (decided by the maintainer December 23, 2026): red beside a figure reads as an alarm. Data has colors of its own, one to a meaning and the same everywhere: blue for a score's history, a scan's progress, counts and the evidence a reviewer is shown; magenta for Alfa; cyan for axe-core; purple (`--third`) for third-party content, which is neither the site's own failure (red) nor a question for a person (amber). They are muted, to keep glare down on near-black, stand 4.9:1 or better on a dark panel, can be told apart with red-green color blindness, and never replace a word. A result keeps its status color. Status always has a word or symbol, never color alone. **A score is green at 90 or above, amber from 70 to 89.9 and red below 70** (decided by the maintainer December 22, 2026; `scoreColours` in `a11yblick.config.ts`), judged on the figure as shown; a key says so beside the scores. The colour is not a grade or a claim of conformance, and the figures each engine reports alone are not coloured.
- Tables are the main working surface: tabular numerals, sticky headers, server-side sort and filter. The list of sites is the exception: a panel each, with the same figures in the same columns.
- No pop-ups, promotions, or tours.

**Dark mode by default**, with a light/dark/system toggle saved per user. Both themes come from one token set; both pass WCAG 2.1 AA contrast, with body text targeting 7:1.

**Times** are shown in the server's own zone (`instance.timeZone`), or in the one a person chooses under Your account, and always name the zone. Schedules stay in the server's zone.

**Evidence of a fix.** A fixed issue says when its last page was read without it, by which scan, and that scan's ledger entry (§9.1). Every screen of a site can be printed as it stands, headed with who printed it, when and from which address. Beside each engines cell an icon opens what each engine answered about that element and its own reason (`engine_notes`, kept once per distinct answer, redacted like snippets); the score never reads it, and a result from before reasons were kept says so.

**The app's own accessibility:** full keyboard operation, visible focus, skip link, landmarks, proper table semantics, polite and rate-limited live announcements for scan progress, reduced motion respected, usable at 400% zoom / 320 px width.

**Tables** (decided December 26, 2026). Every table has the number of each row in its first column. In a list with pages the numbers go on from one page to the next, and the line that says which rows are shown, with the links to the others, stands above the table, where it stays in sight, and below it. In Needs review the numbers count what is left (§5.9). A table has no such column only when it sets a few fixed rows of figures side by side, where a row number would read as one more figure, or when its first column already is a number: it says which in `data-uncounted`, and a test checks every table. On a11yblick.com the build adds the numbers.

### 11.2 v1 screens

| Screen | Contents |
|---|---|
| **Sites** | Every site: score, trend, open issues (content / code), and its scan status in plain words: **when it was last scanned**, **when the next scheduled scan starts** (or "no schedule"), and, while a scan is running or queued, **that it is in progress, pages done of pages found, and the estimated time left** (§6.4). A list above the sites sets their order: name (A to Z at first), last scan or score, kept in the address (since 1.0.69). Above them, a link for each tag in use lists the sites that have it, with a notice of how many are not shown (decided January 1, 2027, by the owner). The tags are `instance.siteTags` in the config file, a fixed list, so that one kind has one name; an admin sets them in the site's settings. A bar at the top names the scans and the rebuilds started from here that run now, with how far each scan is and how long each rebuild has lasted, and what waits or is paused; it covers the sites the person may see (since 1.0.74). **Add site** and **Delete site** for admins, done in the app with no outside party involved: adding takes a name and a base URL and opens Site settings; deleting asks for the site name to be typed, cancels any running scan, and removes the site with its pages, results, and history |
| **Site overview** | The score with its trend line and version markers; engine agreement panel (counts); pages included/excluded; untestable, needs-review, false-positive, and confirmed-by-review counts (§7.4); Level A / AA breakdown; **Fix these first** (by simulated points gained, with pages affected and owner); **Recently fixed** and **Regressed**; live status card; Request scan; Check a page |
| **Success criteria** | All WCAG 2.1 A/AA criteria: failing (pages, issues), passing, needs review, not applicable, not testable automatically |
| **Issues** | Filter by owner (content/code), criterion, level, state, label, engine (both / Alfa only / axe only / moved to review by low trust); download CSV |
| **Issue** | Plain-language explanation, criterion, check and rule ids, engines and agreement, owner, affected pages, redacted snippet, screenshot with outline, how to fix, history, mark false positive / acknowledged (editors, with reason) |
| **Page** | Every finding on one page, its page-status history, score |
| **Scans** | History with page-status counts; partial results of a running scan |
| **Needs review** | Items to judge pass/fail |
| **Manual approvals** (`/sites/:name/approvals`) | What people approved, by whom, when and how, and every element each approval covers (§10.8) |
| **For auditors** (`/sites/:name/evidence`) | One site's record, made to be printed: score, dates and the ten questions of Admin → Answers for auditors, with the first rows of each. Open to an Auditor login for its own sites; the downloads stay with admins |
| **Proof** (`/proof`, decided December 24, 2026) | What does not score 100: every trap page with its picture, its fault, each engine's own score, the combined score and the repaired copy's; those with an A or AA fault pooled as one site; pages given no score, and pages where nothing failed and something waits for a person, whose scores count it as not yet passed. (Until December 25, 2026 those were shown at 100 with two that only miss AAA or best practices, under “Not perfect, and still 100”: no reader could be expected to accept that. The two stay in the release gate.) Each real page has a clean picture. All of it from `rule-map/traps.json`, which `corpus/traps/run.ts --write` writes; the trap gate fails when a fresh run differs |
| **Site settings** | Name, short name, sitemaps, scope, caps, schedules, content-area selector, robots override. Until the first scan is asked for, a "Scan now" at the top saves the form and requests a full scan; a nightly incremental is ticked to begin with |
| **Admin** | Users and invitations, roles and site access, audit log, unmapped rules, instance settings |
| **About** | Version, engine versions, disclaimer, how the score works |
| **Can I trust this?** | In the main navigation. This instance's own counts, read when the page is asked for and again every ten seconds (pages read, checks settled, results kept out of the score, failed checks by which engine found them); what Alfa and axe-core each are, why they disagree and how they are reconciled (§5.8); and what the accuracy gates last measured (`rule-map/proof.json`, written by `pnpm gates`, never by hand) |

---

## 12. Exports

### 12.1 v1: CSV

A download button on every table; the file matches the current filters and sort. UTF-8 with byte-order mark, ISO 8601 dates, streamed. Filenames: `a11yblick-<site>-<export>-<YYYY-MM-DD>-<HHMM>.csv`, in the reader's time zone. Since 1.0.89 (asked for by the owner) four lines stand above the table (`apps/web/server/utils/csv-top.ts`): that the file is from a11yblick, when it was downloaded, where to ask (the help desk where one is named, and not the web developer), and that automated tests find some problems and not all. An empty line follows, so that a spreadsheet takes the names of the columns as the head of the table. Every download is the same button (`DownloadButton.vue`; a test finds one that is not).

| Export | One row per | Columns |
|---|---|---|
| Issues | issue | id, owner (content/code, "likely"), check, criteria, level, rule ids, found by, engines agree, severity, state, label, pages affected, open occurrences, points gained alone (simulated), first seen, last seen, what's wrong, how to fix, CSS selector, example URL, example HTML (redacted, untruncated), help URL |
| Report | element on a page | site, site address, page URL, WCAG success criteria, criterion names, level, counts toward the score, issue id, issue, check, what's wrong, how to fix, whose, severity, element path, HTML (redacted), found by, engines, state, label, first and last seen on the page, help URL, what the engines said. For open issues, open elements only. Offered per site (with the Issues filters) and for every site the user may see, in one file |
| Occurrences | issue × page | issue id, page URL, node path, CSS selector, snippet, found by, state, first seen, last seen |
| Pages | page | URL, latest status, last scanned, page score, failed criteria, open issues, needs review |
| Success criteria | criterion | criterion, name, level, status, pages failing, issues |
| Needs review | element, or element on a page, as listed | site, page URL, number of pages, other pages, criteria, check, issue, why it is uncertain, what's wrong if it fails, how to fix, element path, HTML (redacted), measured contrast, keyboard focus, what the engines said, verdict, reviewer, note, help URL |
| An auditor's question | row of its answer | as on Admin → Answers for auditors: ten questions about one site (score, scans, criteria failed, what is open, worst pages, what was fixed, how long problems have been known, pages not read, people's decisions, what waits for a person). `packages/db/src/questions.ts`; admins only; A and AA only; each download is in the audit log |

Rows are self-contained so they're useful to people and to AI coding assistants alike.

### 12.2 After v1: fix packs and task lists

- **Developer fix pack** (code issues): `FIXPACK.md` (instructions and rules: fix in source; never hide findings with `aria-hidden`, `role="presentation"`, or removing content; prefer native HTML; fix shared components once; leave alt-text meaning and other judgment calls as marked TODOs), `issues.jsonl`, `occurrences.csv`.
  - **Source hints:** per-site settings mapping URL patterns or landmarks to repo paths ("header → `src/components/AppHeader.vue`"), so an assistant knows where to look. Without hints, the pack says plainly that the source location is unknown.
  - **Local verify loop:** the pack documents running the site's dev server and `a11yblick check http://localhost:3000/<path> --fingerprint <id>` with the CLI, so verification doesn't need a deploy.
- **Content task list** (content issues): per page, what to fix in the CMS, in plain language, for editors.

---

## 13. Deployment and operations

### 13.1 v1 install

```bash
git clone https://github.com/cschweda/a11yblick.git
cd a11yblick/deploy
cp .env.example .env                    # domain, email; secrets generated on first start
docker compose up -d                    # or: -f docker-compose.nginx.yml
docker compose logs web | grep setup    # one-time setup link
```

`--profile demo` adds a sample site with planted issues so a new install has something to scan.

- **Two compose files:** `docker-compose.yml` (Caddy, automatic HTTPS) and `docker-compose.nginx.yml` (no Caddy; web listens on 127.0.0.1; a generated Nginx site config, for Forge-style servers).
- **Admin CLI runs inside the container**, so the host needs only Docker: `docker compose exec web a11yblick <command>` with `admin create`, `admin reset-password`, `backup`, `restore`, `doctor`, `status`.
- **Images** for web and worker are published to GitHub Container Registry for each release; the worker image's Playwright version matches the npm version exactly.

### 13.2 Updates and migrations

- **Migrations are forward-only.** Every update takes a backup first.
- **`./rebuild.sh` is the update, one command, the same every time.** It lives at the repository root and is run by hand on the server by whoever maintains the instance. The default is **build on the server**: the images are built from the git checkout, so the instance needs no registry and no outside build service.
  1. Preflight: Docker and Compose present, enough disk and memory to build, `.env` complete. `./rebuild.sh --check` runs only this step and changes nothing.
  2. Back up (`a11yblick backup`).
  3. `git pull`, then `docker compose build`. The running containers are untouched while this happens: a failed build changes nothing.
  4. Tag the images that are running now as `previous`, then `docker compose up -d`. On start, web runs migrations, then health checks. The worker finishes or re-queues the page it is on; a scan in progress resumes (§6.4).
  5. Wait for `/health`. If it does not come up, start the `previous` images again and print the command that restores the backup from step 2.
  6. Everything is written to a timestamped log outside the checkout.
- **Nothing else is needed to keep it running.** Docker restarts the containers after a crash or a reboot (`restart: unless-stopped`), so there is no process manager (PM2, systemd units) to install or configure, and no Node on the host.
- **Updates are not automatic.** A push to GitHub does not rebuild an instance: no webhook, no deploy action, no inbound access from GitHub to the server. An update is a decision someone makes, with a backup taken first. (Deploy hooks are in §17.)
- Installers who prefer the published images use `docker compose pull && docker compose up -d` instead of steps 3 and 4.
- **If an update fails,** the recovery is: restore the pre-update backup and pin the previous image tag. Data written after the update is lost; since the backup is taken seconds before, that's normally nothing. `doctor` prints the exact commands.

### 13.3 Backups

`a11yblick backup` uses SQLite's backup API for a consistent snapshot into a folder to sync off-server. (As built: the accounts database is copied with it; page pictures are not, since the next scan takes them again.) `restore` reverses it. A round-trip test is part of Phase 4.

**Every night** (added in 1.0.18, modelled on the File Accessibility Audit's), the web app takes one by itself at the hour in `retention.nightly`, in a process of its own, into the folder `nightly` of the backups volume. It is the web app's work because the worker may not read accounts (§10) and because it then runs on every install with nothing to set up. A copy is checked, compressed, read back and checked again before it has a backup's name; only sound copies count towards the number kept; a failed night removes nothing, is tried again after `retryMinutes`, and raises one alert. How it stands is shown to admins on the status page and by `doctor`; the public status page does not mention it (§10.5). These copies are on the same server, so they do not replace off-server ones.

**Every week** (decided December 27, 2026), where a second place is set up, the web app sends the newest nightly backup to a storage bucket elsewhere (`packages/db/src/offsite.ts`; DigitalOcean Spaces). It is weekly and not nightly because the sites change slowly; a superadmin can send one at any time. It is encrypted before it leaves (AES-256-GCM, the file's name covered by the seal), read back, opened and compared, and only then counted and anything older removed: the newest of 12 weeks and the first of 12 months are kept, by the copies there are, so that nothing goes when copies stop. An old nightly backup is never sent as a new one. The keys are given to the web container and, by it, only to the program that sends. The bucket's access key can delete, so whoever controls the server can delete the copies: accepted, and said in the operations guide.

The copy is made inside one read transaction. SQLite starts a backup again from the first page whenever another connection writes in between, and the worker writes every two seconds: without the transaction, a database that takes longer than that to copy would never be finished.

### 13.4 Operations docs (v1)

- Install guide (both compose variants), firewall guide (22 restricted, 80, 443), WAF allowlisting guide, backup/restore, update/rollback.
- **Runbook:** what each alert means and what to do.
- **If the maintainer is unavailable:** one page for someone who doesn't know the code.

### 13.5 After v1: installer

`npx create-a11yblick` (and a short, checksummed bootstrap script for bare servers) wraps the same steps: server checks (Docker, memory, disk, ports, DNS), a few questions, compose file and `.env` generation, start, and the setup link. It adds convenience, not new capability, so it waits until v1 is stable.

---

## 14. Server sizing (DigitalOcean reference)

Chromium is the main cost: roughly 300–500 MB of RAM and most of a vCPU per page being scanned at once.

| Tier | Droplet | Pages at once | Good for | 2,000-page full scan (estimate) |
|---|---|---|---|---|
| Minimum | 2 GB / 1 vCPU / 50 GB + 2 GB swap | 1 | Trying it out; small sites | 5–8 h |
| **Recommended** | **4 GB / 2 vCPU / 80 GB** | 2–3 | Up to ~10 sites, one or two around 2,000 pages | 35 min–2 h |
| Large | 8 GB / 4 vCPU / 160 GB | 4–6 | Many sites, several large | 20–60 min |
| Heavy | 16 GB / 8 vCPU, dedicated CPU | 8–10 | Agency-wide fleets with frequent full scans | under 30 min |

`WORKER_CONCURRENCY` defaults from detected memory (about one page per 1.5 GB). Basic droplets share CPU; dedicated-CPU plans give steadier throughput for all-day scanning. Docker images take about 3–4 GB of disk; screenshots about 80 KB each. Phase 2 replaces these estimates with measured numbers.

---

## 15. Accuracy program

Unit tests prove the code runs. These prove the **auditing** is right, following the approach proven in the ICJIA File Accessibility Audit.

### 15.1 Three corpora

| Corpus | What | Ground truth |
|---|---|---|
| **W3C ACT test cases** (`corpus/act`) | The ACT Rules Community's published test cases (passed / failed / inapplicable) for the rules the engines implement | **External**: written by the W3C community group, not by this project |
| **Trap pages** (`corpus/traps`) | Hand-built pages for a11yblick's own logic: merging, node identity, grouping across generated ids, content/code labeling, scoring edge cases (empty pages, one-criterion pages), `alt=""` on decorative images, block-page detection. Every trap has a done-right twin | Designed by the maintainer |
| **Recorded real pages** (`corpus/recorded`) | Real pages (starting with 10 ICJIA pages and 2 non-Vue pages, growing to 50) recorded once with Playwright's HAR recording and replayed offline | **Human-verified** verdicts per criterion, with notes |

Recorded pages make real-world tests reproducible: the same bytes every run, no live site needed, carousels and all.

### 15.2 Gates

| Gate | Guarantees | CI |
|---|---|---|
| **ACT conformance and rule trust** | For every ACT rule an engine claims to implement, its outcome on each test case matches the expected one, or the mismatch is recorded. Mismatches produce the rule-trust table (§5.8), which changes only with a written reason. Per-engine results are published. | Yes |
| **Trap truths** | Every trap's designed verdicts hold; a flawed twin never outscores its correct twin; the Proof page's figures are this run's | Yes |
| **Recorded-page verdicts** | Results on recorded pages match the human-verified verdicts, or the difference is recorded as a known engine limitation | Yes |
| **Score ledger** | Exact scores, verdicts, and groupings for all corpus pages are pinned; any change fails until re-blessed with a written reason, appended to a log | Yes |
| **Legal basis** | Every point below 100 traces to a failing WCAG 2.1 A/AA criterion or to one that waits for a person (or, at exactly 99.9, to a test that did not finish or a box in front, §7.2), and every failing criterion affects the score | Yes |
| **Lifecycle** | Scripted scan sequences: a fixed occurrence on a rescanned page becomes `fixed`; on an unscanned, failed, or blocked page it stays `open`; a 404 page becomes `page-gone`; a reappearance becomes `regressed` | Yes |
| **Grouping** | Same template defect across pages groups into one issue; different defects never merge | Yes |
| **Determinism** | Each recorded page scanned five times (three concurrently) gives identical results | Yes |
| **Self-scan** | The app's own UI, both themes, has zero automated A/AA failures | Yes |
| **Public site** | Every page in a11yblick.com's menu, both themes: zero automated A/AA failures, nothing wider than a 320-pixel screen, a menu that works from the keyboard (`corpus/site-scan.ts`) | Yes |
| **Production sentinels** | Weekly: a live instance scans the demo site and must return the known answers; TLS certificate has more than 14 days left | Scheduled |

User-reported false positives and misses become trap or recorded pages.

### 15.6 Score verification

Decided December 29, 2026, by the owner, who gave it its name. People who are not technical see many scores near 100 and ask whether they were typed in. A security audit answers whether the app can be broken into. This answers whether a high score is earned, by trying to show that it is not. Its results are on `/verification`, and `rule-map/verification.json` holds them.

- **Real pages, broken on purpose** (`corpus/verification/breakages.ts`): one fault at a time is put into the scanner's own copy of a page. What is not noticed is published first. The file keeps how many pages, never which.
- **Other checkers** on pages drawn at random from those at 100. Each kind of Level A or AA failure that they report is examined and is confirmed, refuted, a technique the W3C recommends and does not require, or left open. On December 29, 2026 one was confirmed: text with a color and no background color (technique F24), which neither engine reports. a11yblick tests for it since 1.0.81 (§5.18).
- **What is stored, compared with the ledger** (§9.1), once a day.
- **Passes given by people:** what each rests on, counted from the database as the page is opened, and a spot check. Only for people who are signed in: it is this instance's data. A second look by an AI model is called that, and never a second person's.
- It says who made the tests, and that this is not an independent audit.

---

**The passes on measured contrast, measured again** (January 1, 2027, with 1.0.112; `corpus/verification/contrast-passes.ts`). When the measurement of §5.9 was corrected, every pass that rested on the earlier one was measured again on its live page, all of them and not a sample, and then once more with the text faded on purpose, to show that the method sees the fault there. The counts are in `rule-map/verification.json` (`contrastCheck`) and are shown to people who are signed in, without naming a site. The addresses are given to the script and never kept.

## 16. Phases

Each phase ends with checks that must pass before the next starts. **Phases 0–4 are v1.**

### Phase 0: Engine spike

**Goal:** prove the hard parts on real pages before building anything else, especially **reconciling Alfa and axe** into one result (§5.8).

**Build:** `packages/scan-core` and a CLI: rendering and stabilization (§5.1), page status and block detection (§5.2), both engines, node identity (§5.4), canonical checks and the derived rule-map with an unmapped-rule report (§5.5), merge and reconciliation with the first ACT-based rule-trust table (§5.8), fingerprint, redacted snippets, content/code heuristic, scoring (§7). Recorded-page corpus of 12 pages; ACT test-case runner; the first 20 trap pages with twins.

**Checks:**
- Both engines install and run in a clean environment **without a GitHub token** (or the spike documents exactly how Alfa must be bundled).
- ACT runner reports per-engine pass rates.
- On the recorded pages: per-criterion table of axe-only / Alfa-only / both; per-engine timing; node-identity resolution rate; determinism (5 runs identical).
- Against the maintainer's private notes of the commercial tool's A/AA findings on the same pages (kept in `reference/`, never committed): how many of its findings a11yblick reproduces, and which it disagrees with and why.
- **Pass if:** node identity resolves ≥98% of engine targets; ≥95% of fired rules map to checks automatically; the same template defect on two recorded pages gets the same fingerprint; results are identical across 5 runs; median time per page under 10 s.
- **Reconciliation report:** per check, how often the engines agree; unique true findings each engine adds; every disagreement, judged by the maintainer; which rules the ACT data marks low-trust; how many findings needed (page, check)-level reconciliation.
- Both engines run on every page; any rule that can't be reconciled is listed with a proposed override, never silently dropped.

### Phase 1: Data model, single-site scan, gates in CI

**Build:** `packages/db` (schema per §9, forward-only migrations, Nitro-compatible SQLite setup), sitemap parsing, sequential single-site scan from the CLI, issue and occurrence lifecycle (§8), `packages/module-api` with a dummy module, CI running all gates except sentinels.

**Checks:**
- `a11yblick scan-site --sitemap <url> --max 200` populates the tables; re-running creates no duplicates.
- A known template defect appears as one issue with many occurrences.
- The lifecycle gate passes: fixed / still-open / page-gone / regressed behave exactly as §8.
- Changing a check's criteria mapping in the rule-map changes no fingerprints.
- The dummy module runs, writes findings, and when forced to throw, the core scan still completes; the score is identical with it on or off.

### Phase 2: Worker, crawler, queue, network safety, compose

**Build:** `apps/worker` (job queue with priorities and per-site fairness, scheduler, crawler with link fallback, robots.txt, full and incremental scans, URL-list scans, queue rules §6.3, status and stall detection §6.4), egress proxy and internal network, sandboxed Chromium, browser recycling, first compose stack (web placeholder, worker, egress proxy, demo-site profile), `rebuild.sh` (§13.2: preflight, backup, build on the server, health gate, return to the previous images), images built in CI.

**Checks:**
- On a fresh droplet, the demo profile starts and the worker finds every planted issue in the demo site.
- **Network safety:** a test page that loads `http://169.254.169.254/`, a private-IP image, a hostname that resolves to a private IP, a redirect to a private IP, a WebSocket to a private IP, and a DNS-rebinding domain: every one is blocked by the proxy and logged.
- The Chromium sandbox is confirmed active in the running container.
- The worker container has no encryption key or session secret in its environment or files.
- Kill the worker mid-scan; it resumes and finishes; status survives.
- Queue rules: a request during a scan queues; three more merge into one; a scheduled scan due mid-scan queues; the queued scan starts automatically.
- A block-page fixture (challenge page) is classified `blocked`, not scored; at >10% blocked, the scan pauses and alerts.
- Scale: a 10-page site in under a minute; a ~2,000-page site (icjia.illinois.gov; its front end is served by Netlify, not from behind DoIT's firewall, so no allowlisting is needed for it) completes a full scan within 3 hours on the 4 GB tier, with flat memory. Record pages per hour.
- An incremental scan with no changes takes a small fraction of the full scan; editing one page rescans only that page.

**Phase 2 as built (2026-12-18).**

- Checked and passing: network safety (real Chromium through the proxy: metadata address, private-address image, private name, redirect to a private address, WebSocket, HTTPS to a private address, DNS rebinding, all refused and logged, none reaching the stand-in server); resume after `kill -9` (same scan finishes, no page twice); queue rules; block page classified `blocked` and the scan paused with an alert above 10%; editing one page rescans only that page; a removed page is `gone`.
- Checked in a local Docker VM (Ubuntu 24.04, Docker Engine 29.5, arm64), not yet on the droplet: the demo profile starts and the worker finds all 20 planted issues and nothing else (14 pages in 9 s at three pages at once); the sandbox proof passes with the sandbox and fails without it; the worker runs as uid 1000 with no capabilities, a read-only file system and no secret-looking variable; it cannot reach the internet, the host, or the web container directly, and through the proxy cannot reach the metadata address, private addresses or the other containers; `rebuild.sh` runs end to end (preflight, backup, build, start, health). Memory at rest: worker about 120 MB, 390 MB while scanning three pages at once; web 70 MB; proxy 35 MB.
- **Not yet checked:** the same on the droplet (Docker is not installed there yet; Ubuntu 26.04's AppArmor rules for user namespaces may need a line of their own); the 2,000-page scale run and its pages-per-hour figure; `rebuild.sh`'s return to the previous images on a failed health check; the images on amd64; CI.
- Incremental with nothing changed took about 70% of a full scan's time on the 14-page demo site (6.7 s against 9.2 s): the pre-check still renders every page whose sitemap date gives no answer, and on so small a site start-up dominates. This does not yet meet "a small fraction"; the scale run will show the real ratio, and sites whose sitemaps carry `lastmod` skip the rendering altogether.
- Differences from the plan: the egress proxy is our own (about 300 lines) instead of an existing one, so that one address policy serves the proxy and the sitemap reader; the demo site is `apps/demo-site`; schedules are calendar rules (`{every: "day" | "week" | "month", hour, weekday?, day?}` in the instance's time zone), a missed run fires once; compose is `deploy/compose.base.yml` plus one small file per front (Caddy, or an existing Nginx).

### Phase 3: Web app

**Build:** `apps/web`: authentication and access (§10.2–10.3), the v1 screens (§11.2), Swiss design with dark default (§11.1), live status, request scan, spot checks, false-positive and acknowledged marking, needs-review judgments, CSV exports (§12.1), Caddy and Nginx compose variants.

**Checks:**
- **Lockdown:** with no session, every route except login, invitation acceptance, token-gated setup, and `/health` returns a redirect or 401; there's no sign-up page; setup can't be opened without the token and stops working after use.
- Brute force triggers rate limiting and lockout; an expired or reused invitation link is rejected.
- Non-admins see only assigned sites; viewers can't change anything.
- The site overview shows exactly one numeric score, with the §7.4 context; no other score, grade, or dial appears anywhere in the UI or exports.
- Marking a false positive changes the score and the false-positive count, and is audited; marking acknowledged doesn't change the score.
- Simulated "points gained" matches the actual score change after the fix on a test site.
- Each CSV export has the specified columns, respects filters, streams for the 2,000-page site, and opens cleanly in Excel with accented characters intact.
- Self-scan passes in both themes; a manual keyboard pass and an NVDA pass of the main flows find no blockers.
- ICJIA's sites are configured on app.a11yblick.com.

**Phase 3 as built (2026-12-18).**

- Built: the web app (Nuxt 4, Nuxt UI 4) with every v1 screen of §11.2: sign-in, first-run setup, invitation, Sites, site overview, success criteria, issues, issue, pages, page (with Alfa and axe-core side by side), scans, scan, needs review, site settings (schedule, scope, limits, robots.txt, delete), check a page, admin (people, audit log, system) and About. Live scan status over server-sent events. Four CSV exports. `a11yblick admin create`; backups now include the accounts database. The app is not bundled with the scan library: the server loads `@a11yblick/db` from the workspace at run time, since it reads files beside itself.
- Checked and passing (`apps/web/test/access.test.ts`, 36 tests against the built server; `packages/db/test/auth.test.ts`; `apps/worker/test/views.test.ts`): lockdown (signed out, every API route answers 401 and every page redirects, except sign-in, invitation, setup and `/health`; no sign-up page exists; setup needs the token and works once); CSRF (no Origin, a foreign Origin, or a wrong token is refused); a site a person was not given answers exactly like one that does not exist; viewers cannot change anything; only admins add or delete sites, set robots.txt aside, or reach admin screens; sign-in lockout and rate limits; invitation links work once; a disabled account's session stops at once; a false positive moves the score by what "points if fixed" said, is counted and audited; acknowledged does not move it; CSV columns, filters and the formula guard.
- **Self-scan gate is active:** 22 screens, in both themes, scanned by both engines through the built server: 0 automated A/AA failures. It found and I fixed three on first run (an empty toast list injected by the UI kit, a scrollable code block that could not be focused, button names that did not contain their visible text). What it leaves for a person: repeated links with the same text, and a few contrast results on text over hairlines.
- Checked by driving a browser through the built app, not yet kept as a test: sign-in returning to the page asked for, the skip link first in tab order, filters and sorting, an issue decision made and withdrawn, a review verdict, settings saved and a bad one refused with its message, a spot check with its comparison against the last scan, a requested scan appearing and ending without a reload, the theme surviving a reload, an invitation link. The web image was built in the local Docker VM and run read-only with all capabilities dropped: it prints the setup link, answers `/health`, and uses about 90 MB.
- **Not yet checked:** a manual keyboard pass and an NVDA pass (needs a person, and Windows); CSV files opened in Excel; a 2,000-page export; the app on the droplet; ICJIA's sites configured. `.vue` files are not type-checked (the server code and the app's plain TypeScript are): `vue-tsc` has not been tried against TypeScript 7.
- **Differs from the plan above:**
  - No screenshots with outlines (§5.6): scan-core does not capture them yet. Issues show the element's path and its redacted HTML. Moved to Phase 4, and built there.
  - Checks that only Alfa has (45 of them) are named in this project's own words (`packages/db/src/help.ts`), written from what each rule's open-source code tests; only the ~45 most common checks have their own "what is wrong / how to fix" text, the rest link to the W3C or the engine's public rule page.
  - Rules an engine reports that the map does not know are raised as an alert at the end of a scan and listed on Admin → System; until this phase they were only in each page's result.
  - The theme is kept in a cookie as well as on the account, so the first paint is already in the right theme.
  - The issue list shows scored issues; others (AAA, best practice) only where the site's settings ask for them (§7.7), and they can never move the score.

### Phase 4: History, operations, v1.0

**Build:** trend charts with version markers, recently fixed and regressed views, engine-update labeling, retention, backup/restore, `doctor`, production sentinels, install/firewall/WAF/runbook/if-the-maintainer-is-unavailable docs, user docs for content editors, "How the score works" page.

**Checks:**
- Fix a real issue on a test site and rescan: `fixed`, score changes as simulated. Break it again: `regressed`.
- Upgrade an engine on a test instance: new findings carry the engine-update label; the trend chart shows a marker.
- Retention keeps the database size flat across 20 simulated scans.
- Backup/restore round-trip on a populated instance; a deliberately failed update is recovered using `doctor`'s instructions.
- A second person installs a working instance from the docs alone.
- **v1 success criteria** (§19) are met; tag v1.0.

**Phase 4 as built (2026-12-18).**

- Built: retention (`packages/db/src/retention.ts`; ten scans of page detail for each site, the default the design left open), `restore`, `doctor`, `deploy/sentinel.sh`, page pictures (§5.6), and the documents in `docs/`: install, operations, runbook, if-the-maintainer-is-unavailable, guide-for-editors. Trend with version markers, recently fixed and regressed, and "How the score works" were built with the web app in Phase 3.
- Checked, by tests that run with `pnpm test`:
  - Fix, then break again: `fixed`, then `regressed` (lifecycle gate, since Phase 1).
  - A change of tool versions: new findings carry the engine-update label and the trend has a marker at that scan (lifecycle test). This was done by changing the rule map's version, not by installing another engine release.
  - Retention: twenty scans of a test site; the database file is the same size after the twentieth as after the twelfth, the score never moves, all twenty scans and trend points remain.
  - Backup and restore round trip on an instance with scans, a decision and accounts: every table identical afterwards. A database left ahead of the code by a rolled-back update: `doctor` says so and its instructions recover it.
- **Not checked:**
  - Anything on a real server. On a local Docker VM (arm64, Engine 29.5), the stack was started and updated with `rebuild.sh`, the sentinel's scan of the demo site found all 20 planted issues and nothing else, pictures were written by the sandboxed worker and served to a signed-in user only, and a backup was restored by following `doctor`'s printed steps (which is how it was found that `restore` refused straight after `stop`; fixed). Not done: the same on the production server and on amd64; the sentinel's certificate check against a real certificate; `rebuild.sh`'s own rollback against a deliberately broken build.
  - "A second person installs a working instance from the docs alone": nobody but the author has read the documents.
  - The v1 success criteria (§19). They need two weeks of real monitoring (four until December 22, 2026; §19) and the recorded-page corpus, which is still empty. **v1.0.0 was tagged on December 21, 2026 without them** (§19): they are still not checked.
  - Database size at 2,000 pages. The retention test uses a four-page site.

---

## 17. After v1: features in order

Each ships as its own release with its own checks. Suggested order, highest value first:

1. **CI/CD:** `a11yblick ci` (baseline-based "fail on new"), Markdown and SARIF output, GitHub Action, API tokens, deploy hooks, optional upload of CI results to an instance.
2. **Developer fix packs** with source hints and the local verify loop; **content task lists**.
3. **Pages behind logins:** form-login recipes, stored session state, cookies, HTTP Basic auth; secrets served per scan by web (§10.1); screenshots off by default for these sites. Wanted for an intranet (asked for December 28, 2026, by the owner; no date set): a user name and password entered in the site’s settings, never shown again. To settle first: the scanner runs untrusted page code and keeps no secrets (§10.1), so it is given a sign-in for one scan only, for an account that can read and change nothing; links that sign out or change something are never followed; and nothing of such a site is public by default: not its home page picture (§10.5), its file names, or its files’ addresses sent for grading (§17.2).
4. **Account hardening and email:** two-step sign-in is built, and required of everyone (§10.2); SMTP for invitations and digests, email-domain and IP allowlists.
5. **Installer:** `npx create-a11yblick` and bootstrap script. **A settings screen** (asked for December 29, 2026, by the owner; no date set): a superadmin changes the help desk's name, the sentence after it and the disclaimer of CSV files on the screen. The domain, passwords and keys stay in `deploy/.env`.
6. **Page groups, pause windows, template sampling.**
7. **Best practices module** (first module; uses results already collected).
8. **Public single-page checker:** paste-HTML mode first (rendered with network off, labeled "without your site's live styles"), then URL mode with the guardrails in Appendix A, on its own small server.
9. **WCAG checks the engines don't do:** keyboard walk (2.1.2, 2.4.3, 2.4.7, 2.4.1), reflow at 320 px (1.4.10; looked for and put to a person since 1.0.57, §5.17), text spacing (1.4.12), dark-scheme pass.
10. **Guided human review** checklists and an **evidence report** (dated record of monitoring and fixes; a record of effort, not a claim of conformance).
11. **Documents:** the list of files pages link to is built (§17.2); and each is graded by a File Accessibility Audit instance. Then Links, SEO, Readability, Spelling. **Content health** (asked for December 28, 2026, by the owner, for a later date): one page for each site that brings together its reading level, likely misspellings, links that lead nowhere and pages that have not changed for a long time, each opening onto the exact pages. No effect on the score, and no single figure for the whole (§2). Reading level is WCAG 3.1.5, which is Level AAA. Spelling needs a list of the organization’s own words, and the language each page declares.
12. MCP server (to read results only), OIDC SSO, white-labeling, DigitalOcean 1-Click. **Visitor statistics** (put on the list December 31, 2026, by the owner; no date set): how many people read a page, so that the pages read most can be corrected first. From the organization’s own server logs or a statistics service it already uses; a11yblick puts no tracker on a site. No effect on the score.
13. **Lighthouse module** (asked for December 21, 2026; for a later phase, after the open items of the first releases are settled): Lighthouse's own category scores for a site (Performance, SEO, Best Practices, and whatever categories the Lighthouse version in use has by then; check its documentation, do not assume), each shown as Lighthouse's number under Lighthouse's name, beside the accessibility score and below it. Lighthouse's Agentic Browsing category was experimental on that date, needed Chrome 150 or later, and has no score from 0 to 100, only a count of checks passed out of those run (<https://developer.chrome.com/docs/lighthouse/agentic-browsing/scoring>): if it is shown, it is shown as that count, not as a score. They are never combined with each other or with the accessibility score, and there is no index over them (principle 1). Lighthouse's own Accessibility category is not shown: it would be a second accessibility figure.

**Next, in this order** (decided December 24, 2026, by the owner; they come before the list above):

- **Check one page:** built; see §6.2.
- **Voicecap beside the pages:** built; see §5.13.

Modules never change the accessibility score; each module's checks include "the WCAG score is identical with the module on or off." A module produces no score of its own, with one exception to be settled when item 13 is built: the Lighthouse module reports the scores Lighthouse itself computes, labelled as Lighthouse's.

---

### 17.1 The check before a site goes live (built in 1.0.12)

`a11yblick ci --preview <url> --live <url>` scans the pages of a pull request's preview and the same pages of the live site, on the same machine and at the same time, with both engines and the rules everything else uses. Its question is one only: **what fails on the preview that does not fail on the live site?** An old problem is counted and never held against a change; an item for Needs review is not counted at all.

- **The baseline is the live site, scanned then and there,** not a stored file: nothing goes stale, and the two sides differ only by the change.
- **The pages** come from the preview's own sitemap, so a page the change adds is among them; its addresses are read as the preview's. At most `ci.maxPages`, one of each section first; the report says how many were left out.
- **The same problem** is recognized by its fingerprint, then by its HTML with the preview's address read as the live one, then by its place. Each live failure answers for one only, so a second copy of an old problem is new. On a new page, a problem the live site has anywhere is an old one: it comes from a shared part.
- **What the hosting service adds** to a preview (Netlify's toolbar) is refused on both sides (`ci.refusePaths`).
- **Not tested is never a pass.** A page that could not be read, on either side, makes the answer "could not be fully checked" (exit 3), not "no new failures" (exit 0). New failures are exit 1.

`ci/action.yml` is the same thing as a GitHub Action. It waits for the preview Netlify reports for that very commit, writes the report to the run's summary and to one comment on the pull request, kept up to date, and only warns unless `block` is "true". It needs no secret and nothing of any instance: it runs on GitHub's machine. `docs/ci.md` says how to use it. Content changed in a CMS passes through no pull request, so the scheduled scans remain the check on content. Still to come: Markdown aside, SARIF; API tokens; deploy hooks; sending results to an instance.

### 17.2 The files pages link to (built in 1.0.60 and 1.0.61)

Asked for on December 28, 2026: which files are live on a site, and which pages lead to them. A content system's media library cannot say, because it also holds old files and copies that no page uses.

- **What is listed:** PDF, Word, Excel and PowerPoint files, known by the ending of the address (`files.endings`), whatever host they are on. Each time a page is read, in a scan of any kind and also when an incremental scan finds it unchanged, the files it links to replace those noted for it before. A file is on the list for as long as a page visibly links to it: taking the link off the page takes the file off the list at the next scan of that page, whatever stays on the server. A page that could not be read keeps what was noted; a page that is gone links to nothing.
- **Visibly** means that the link has a box on the page as the scan finds it and is not hidden by `display` or `visibility`; or that it is in a part that is closed as the page opens and has a control in view that opens it: a tab, a fold (`details`, or a button with `aria-controls` or `aria-expanded`) or a menu (since 1.0.61: until then a file under a second tab was listed as hidden). Opacity is not asked about, because much of what fades in on scrolling has none until then; a link kept for screen readers alone counts as shown. A file whose every link is in a hidden part is in no figure of the list. It is counted and listed apart, because a page can have a way to open a part that its code does not state.
- **What it can miss,** and the screen says so: a file whose address has no such ending, and one a page offers only after a visitor does something. While some pages have not been read for files, the screen says how many.
- **Archived** (decided December 30, 2026, by the owner). A superadmin names the servers that hold the organization's archive under Admin, System, and every file on them has a green chip, "Archived": on the site's list, where it can be filtered and counted, on the file's own page, in the CSV, in the table of all sites and on the public summary's list. The chip says where a file is and nothing else: not that it is accessible, and not that any rule on archived content applies to it. Archived files are graded like the others and stay in every other figure.
- **Whose server** (decided December 28, 2026, by the owner). A file is the organization's own when it is on the address of a monitored site or on a server a superadmin has named under Admin, System (`packages/db/src/file-servers.ts`); a name covers every server under it. Every other file is marked "External", with its server's name, and can be filtered and counted apart, because it has to be corrected by someone else. A green dot stands with "Ours" and a red one with "External": never the colour alone. Until a server is named, no file is marked. The list is kept in the accounts database and each change is in the audit log. External files stay in the list and in the public count, which says how many they are.
- **Date and size** come from the file's server, asked by the worker through the egress proxy, one file at a time (`files.askEveryMs`), without fetching the file, and again after a week. The date is the server's `Last-Modified`. It is called "the date its server gives", because it is not always the day a document was written or posted. The app shows the date and never says which files a law or a rule exempts.
- **Not found** is said only after the server was asked the way a visitor's browser asks, and answered 404 or 410, or sent a web page in the file's place. Any other refusal is "no clear answer", and is asked about again the next day.
- **Limits:** at most `files.perSite` files and `files.linksPerSite` links from pages to them are kept for one site, and `files.linksPerPage` links are read on one page. The screen says when one is reached, and the count is then “at least”. Sites take turns when servers are asked. A server that cannot be reached is asked again the next day and holds up no other file.
- **Never in the score,** which is about web pages. The number of files stands beside the score on the Sites screen, a site’s overview and the public summary, which also names the files and links to them (§10.5), without their grades. No file is in a shared report.
- **Grades** (built in 1.0.61), when `A11YBLICK_FILE_AUDIT_URL` names a File Accessibility Audit instance. The web app, never the worker, sends it the address of each file that is there and visibly linked, one at a time, and keeps the grade, the score out of 100 and the address of the full report, which a click on the grade opens. A file is graded again when its size or date changes, before its report ends, and every 90 days when its server gives neither. A grade given before the file changed says so. Sites take turns, and a grade is kept only if the file is still the one it was asked for (since 1.0.63). Only an address a scan could have found is sent: a file’s, on a public name, without a port or a password. A file that cannot be graded shows the File Auditor's reason. The access token is optional, and a secret of the web container (§10.1). A report's address is shown only when it is on that instance. While there is something to wait for, the Files screen reads itself again every 5 seconds (`fileGrades.screenEveryMs`), with a button to pause it (since 1.0.62).
- **Every site’s files in one place, and what became of them** (since 1.0.95; asked for on December 30, 2026, by the owner, for the person who makes files accessible). `/files`, in the main menu, has a row for each site the reader may see, with the same figures as that site’s own list; each number opens the files behind it. Every grade a file has had is kept (`file_grades`, migration 43), with the size and date its server gave then. A file is called **replaced** only when that size or date is another at the same address and the new file has been graded; the same file with another score is said to have been graded again, because then the tests changed and not the file. A new version under another name is a new file, and the screens say so. History goes only when the file’s row does: with its site, or when a file no page links to makes room (`files.perSite`). Whoever may change a site can have one file checked again at once; it goes in line like any other, its server first and then the File Auditor.

### 17.3 Rebuild a site, then scan it (built in 1.0.66)

Asked for on December 28, 2026. Many of the monitored sites are built ahead of time: what an editor changes in the content system is on the site only after the next build. A scan before that tests the old pages.

- **Where:** a superadmin enters a Netlify build hook and the project's ID in a site's settings. Then admins and superadmins have a button on its overview that rebuilds it and scans what changed. Without a hook there is no button. The ID can be entered first; alone it starts nothing. Where none is saved, the form asks Netlify’s public lookup for the project at the site’s address (`findProject`); it answers for some projects only, and is not asked for a site that is part of an address or on an internal network. Beside the button a badge shows the state of the newest build, whoever started it, read again every `rebuild.everyMs` while the screen is open. “Published” says that the newest build succeeded, not that the site answers. Below the buttons stands when the live version was published (since 1.0.73), whoever started that build, from Netlify’s public answer about the project (`published_deploy.published_at`). Netlify gives it without a key for some projects only; for the others the overview says that it is not told. Nothing else of that answer is kept. It is drawn here from what the server reads: Netlify’s own picture would need a request from the reader’s browser to another address.
- **The hook is a secret,** because whoever has it can start a build. It is in the accounts database, which the worker cannot open, and so in that database's backups. It is never sent to a browser, nor written in the audit log or a message. Only addresses of the form `https://api.netlify.com/build_hooks/…` are taken, without anything after them, so the web app can be sent nowhere else; no redirect is followed.
- **How the end is seen:** from the project's public status badge, read every `rebuild.everyMs`. It needs no key; Netlify's own API needs an access token, which would open the whole account. The badge still shows the build before for a moment, so a success counts only after the build was seen running, and when it is read `rebuild.steadyReads` times in a row. The badge does not say which build it means: one that somebody else starts in the same minutes can be taken for it.
- **The scan** is an incremental or a full one, as the person who asked chose beside the button (since 1.0.68; incremental until then), and in that person’s name. A change outside a page's main content, such as in a shared footer, needs a full scan.
- **Two at once, and the rest wait** (since 1.0.72; decided December 28, 2026). At most `rebuild.atOnce` rebuilds (two) run at once, over all sites. Until then there was no limit over sites. A request is written to the accounts database before Netlify is asked for anything, as `waiting`, and `startRebuilds` (`apps/web/server/utils/rebuild.ts`) gives it a place when one is free, oldest first. The count and the claim are one transaction (`beginRebuild`). A site has one rebuild at a time, waiting or running: a second request joins the one that waits, and the wider scan wins. One person may have `rebuild.waitingPerPerson` (10) waiting. A waiting rebuild outlives a restart, is cancelled by an admin, and goes with its webhook. One under way keeps its place until Netlify reports its end or `rebuild.longestMs` has passed, also when its webhook is taken away or changed, or the site is deleted. A build whose request got no clear answer keeps its place until the badge shows what became of it; one that never reached Netlify, as after a crash, waits again. Whether the person who asked is still an admin is checked again when it starts. The rebuild that starts goes to the webhook and the project that were saved together.
- **Accepted:** a build that never ends gives its place up after `rebuild.longestMs` (an hour), because two such builds would otherwise stop everyone's. More than two can then be running at Netlify, though never more than two are followed from here.
- **What this cannot limit:** builds run on Netlify’s servers, not on this one, and Netlify starts them for others too: an edit in the content system, a push to the repository, or anyone who holds the webhook’s address. Those are not asked for here and cannot be held back here.
- **Nothing is started** while a scan of the site is under way, because its pages would change half way through, nor while Netlify is building the site: the request waits. Where the badge cannot be read, nothing is started and nothing is kept. **Nothing is scanned** when the build failed, was canceled, did not start within `rebuild.startWithinMs` or did not end within `rebuild.longestMs`; the overview says which, what it means for the site (as it was, not confirmed, or rebuilt but not scanned) and gives a message with the site, the times, the reason and the name, email address and role of the person who asked, to paste into a help desk ticket (`apps/web/app/utils/rebuild-ticket.ts`). A restart of the web app loses no rebuild. While one lasts, everybody who may see the site sees it where its scan status stands (Sites, Scans, overview), with the time so far and the scan that follows, not who asked.

### 17.4 A site behind one password (built in 1.0.96)

Asked for on December 30, 2026, by the owner: a site that asks every visitor for the same shared password before it opens, as Netlify's basic password protection does. It keeps casual visitors out. It is not a sign-in for each person; those are still to come (§17, pages behind logins), and an intranet is not covered.

- **Entering it:** an admin or superadmin, in the site's settings. It is tried before it is kept: a wrong one, or one for a site that asks for none, is not saved. It is never shown again, sent to a browser or written in the audit log. It is in the accounts database, as it was typed, and so in that database's backups (`packages/db/src/site-password.ts`).
- **The scanner never has it** (§10.1). It asks through the scan database (`site_passes`); the web app signs in the way a visitor does and leaves the cookie, which is deleted there as the scanner reads it (`apps/web/server/utils/site-password.ts`, `apps/worker/src/passes.ts`). The scanner keeps it in memory, for at most `sitePassword.renewMinutes`, and forgets it when the site's scan ends. A scanner that was taken over could read the cookie, and with it what any visitor who knows the password can read.
- **Where it goes:** the password only to the address it was entered for, over HTTPS, to a public address that was checked, and no redirect is followed. The cookie only to that same address: in the browser it is a cookie of that host alone, out of the reach of the page's scripts; with robots.txt, sitemaps and files it is sent to that origin and dropped on a redirect to another.
- **Without it there is no scan.** When the password is not accepted, or no answer comes in time, the scan is paused and says why. The password page is never read as a page of the site, so no result changes. This also holds when the cookie has to be renewed in the middle of a scan.
- **The address is confirmed:** the password is sent only if the site's address is the one the screen showed beside the field, and, when a password is already saved, the one it was entered for. The scan database holds the site's address and the scanner can write to that database, so the address alone is not trusted.
- **Removing it publishes nothing:** the site's files stay unnamed until an admin ticks that box again, its pages leave the Proof page, and its picture is public again only when a scan has taken a new one. It cannot be removed while a scanner works on the site, a scan that was just cancelled included, and a scanner keeps no picture once it is removed (`endSitePassword`, `scannerAtWork`).
- **Not public:** while a password is kept, the public summary shows no picture that a scan took of the site and names none of its files, whatever the settings say, and none of its pages is on the Proof page (`publicSettings`). A picture an admin supplied is shown. The site's name, address and score are on the summary if a superadmin put it there.
- **What it leaves out:** a file on the site's own address is listed but not graded, because the File Auditor cannot open it. “Check one page” in the main menu, which belongs to no site, cannot open such a page; the check in the site's own menu can.

**Contrast that no engine looks at** (noted January 1, 2027; not in v1): placeholder text, words put in by a style sheet, and text under the pointer (§5.9), each a question for a person when the measurement finds it too faint; and contrast of controls and graphics (1.4.11), which has no automated test.

## 18. Risks

| Risk | Mitigation |
|---|---|
| Scope creep keeps v1 from shipping | §3 cut line; anything new goes to §17 |
| Node identity or merging fails on real pages | Phase 0 measures it; unresolved targets reconcile at the (page, check) level (§5.8) |
| Union policy inflates failures with one engine's false positives | ACT-based rule trust moves low-trust single-engine failures to review; per-check overrides with reasons; reviewer feedback |
| Running both engines roughly doubles engine time | Measured in Phase 0; sizing tiers (§14) assume both; never solved by dropping an engine |
| Alfa install friction (registry, APIs marked experimental) | Phase 0 checks; pin versions; engines behind one interface; bundle or vendor Alfa (MIT) if needed |
| Real pages nondeterministic | Stabilization, `unstable` status, determinism gate on recorded pages |
| WAFs block the scanner and fake "fixes" | `blocked` status, never scored, scan pauses with allowlisting guidance |
| Users read the score as "compliant" | Wording, context counts, help text, docs |
| Score gaming via ignore | Only reviewer-asserted false positives leave the score, audited and counted; "acknowledged" still counts |
| Engine upgrades look like regressions | Version markers and an honest engine-update label |
| Content/code labels are wrong | Labeled "likely"; content-area selector makes them exact per site |
| Worker compromise via a malicious page | No keys in the worker; sandbox; egress proxy; internal network; resource limits |
| SQLite contention between web and worker | WAL, busy timeout, short per-page transactions; measured in Phase 2 |
| Maintainer unavailable | Boring stack, runbook, "if the maintainer is unavailable" page, everything in the repo |
| Adoption: organizations already license a commercial tool | Position on honesty, accuracy, and cost; aim first at organizations without a license |

---

## 19. Success criteria, maintenance, and sustainability

### v1 success criteria

**Decided December 21, 2026: version 1.0.0 is released without these being met.** The maintainer had used the instance on several sites and found it did what it was built to do, and does not expect a second installer. The four criteria below were the tests first set for v1; none had been met on that day (the instance had run for days, not four weeks; no recorded page had a person's verdict; nobody else had installed it). They are kept as open checks, not as conditions, and nothing in the documents may say they were passed until they are.

**Decided December 22, 2026: two weeks, not four.** The maintainer shortened the unattended run in criteria 1 and 3 so that it is finished well before the April 2027 accessibility deadline. What has to happen in it is unchanged: every site, a full scan each week and an incremental one each night. Two weeks see two full scans of each site and fourteen nights, which is less chance of catching a rare fault than four weeks gave. Any account of the result says two weeks. On the day of this decision the run had not begun: the instance's schedules did not yet ask for those scans.

1. All of ICJIA's sites monitored on app.a11yblick.com with weekly full and nightly incremental scans for **two consecutive weeks** without manual intervention.
2. On the recorded-page corpus, a11yblick's findings are **at least as trustworthy** as the commercial tool's on the same pages, judged by the maintainer's manual review of every disagreement.
3. **No false "fixed"** in those two weeks (spot-checked against manual review).
4. A **second person** installs a working instance from the docs alone.

### After v1

- Within six months: at least one organization other than the maintainer runs an instance.

### Maintenance budget

| Task | Frequency | Estimated time |
|---|---|---|
| Engine updates (grouped by Dependabot), ledger review and re-bless | Monthly | 1–2 h |
| Playwright/Chromium and base image updates | Monthly | 1 h |
| Security advisories | As published, within 7 days | varies |
| User-reported accuracy issues → new corpus pages | As reported | 1 h each |

Roughly **4 hours a month** after v1. Anything that would raise that substantially needs a strong reason.

### Sustainability

The project must outlive the maintainer's involvement: boring stack, no hosted service to keep alive (the public checker is optional and can be switched off without affecting anyone's instance), complete docs, MIT license, and a clear statement in the README of the project's maintenance status at all times.

---

## 20. Naming, branding, and licensing

**a11yblick** ("blick": German for glance or view; same family as zoneblick). Domain a11yblick.com, registered December 18, 2026.

- Describe engines factually; keep "axe," "Deque," and "Siteimprove" out of the product name, logo, and headlines.
- Acceptable in README/FAQ: "a free, open-source alternative to commercial accessibility monitors." Mentioning that Alfa was developed by Siteimprove is factual and fine; "open-source Siteimprove" is not.

**Licenses:** a11yblick MIT. Alfa MIT. axe-core MPL 2.0 (file-level copyleft: used unmodified; any modified axe-core file must be published under MPL; notices kept in bundles). Playwright Apache 2.0. Inter SIL OFL. veraPDF (Documents module, later) GPL/MPL, run as a separate service. Full list in THIRD_PARTY_NOTICES.md.

---

## 21. Open decisions

| Decision | Decided in |
|---|---|
| How Alfa is installed/bundled | Phase 0 (pre-check Dec 18, 2026: all Alfa packages, including the Playwright integration, are on public npm) |
| Initial rule-trust table and overrides | Phase 0, then every engine update |
| Egress proxy choice | Phase 2 |
| Stale limit default (30 days proposed) | Phase 3, after real data |
| Content/code heuristic thresholds | Phase 3, after real data |
| Retention defaults | Phase 4 |

---
- **Should a measured contrast failure count?** (§5.9) Today a measured ratio is shown to the reviewer and never scored. Counting it would turn hundreds of Needs review items into results without a person, and would be a scoring change.

## 22. Changes from Draft 2

- **v1 cut line** (§3): v1 is Phases 0–4. Deferred to after v1: CI/CD integration, fix packs, pages behind logins, TOTP and SMTP, the npx installer, page groups, pause windows, template sampling, the public checker, modules.
- **Scoring rewritten** (§7): pooled site score (no tiny-page swings, no division by zero); site score from each page's latest successful result with a stale limit; simulated points gained; partial progress shown as counts, never a second score; explicit rules for false positives (removed, audited, counted), acknowledged issues (still count), and reviewed failures (shown beside the score).
- **Page status** (§5.2) and **block detection**: only successfully scanned pages count; WAF challenge pages are never scored.
- **Issue lifecycle** (§8): an issue is fixed only when its pages were rescanned successfully; `page-gone`, `regressed`, `false-positive`, `acknowledged`; honest engine-update labels.
- **Fingerprints exclude WCAG criteria** so rule-map changes don't cause churn; **canonical checks** sit between engine rules and criteria.
- **Occurrences stored once** with first/last/fixed scan ids instead of per scan.
- **Security model** (§10): no keys in the worker; network-level egress proxy with DNS pinning; internal-only worker network; sandbox verified; WebSockets, service workers, WebRTC covered.
- **Privacy at capture:** snippets redacted when stored, not only when exported.
- **Page stabilization** and fixed emulation settings; `unstable` status.
- **Content vs code** ownership labels (§5.7).
- **Accuracy program** (§15): W3C ACT test cases as external ground truth; recorded real pages (HAR) with human-verified verdicts; a lifecycle gate.
- **Operations:** admin CLI runs inside the container (no Node on the host); forward-only migrations; rollback means restoring the pre-update backup.
- **Success criteria, maintenance budget, sustainability** (§19) added.
- **Both engines are permanent** (maintainer decision): reconciliation rules (§5.8) with a union policy, ACT-based rule trust, per-check overrides, and an engine-agreement panel shown in counts, never scores.
- **Document restructured**; Draft 2's change list removed.

---

## Appendix A. Public single-page checker guardrails (after v1)

Kept here so the design isn't lost while the checker waits.

**Hosting:** a11yblick.com stays static; `/api/check/*` is proxied to check.a11yblick.com, a separate container (ideally its own small server) running `scan-core` behind the same egress proxy. No database, no access to any private instance. Off by default for self-hosters (compose profile `public-check`).

| Limit | Default |
|---|---|
| Per IP | 10 per hour, 30 per day |
| Per target domain (all visitors) | 30 per hour, 100 per day |
| Same URL | Result reused for 10 minutes |
| Whole service | 200 per hour, 2 running at once, max 10 queued |
| Pages per check | Exactly 1 |

**Checked:** public http/https HTML pages on ports 80/443 returning 200; pasted HTML up to 1 MB, rendered with network access off.

**Refused with an explanation:** non-HTML (PDF, Office, images, downloads); 401/403 and anything needing a login; IP-address URLs, internal names, private/loopback/link-local/metadata addresses (checked on every redirect); non-standard ports; embedded credentials; more than 5 redirects, over 30 s, over 15 MB, over 50,000 elements; robots.txt disallowing `a11yblick-check`; opted-out domains.

**While checking:** load once; no clicking, typing, or form submission; downloads, pop-ups, and permissions blocked; fresh context each time; honest user agent `a11yblick-check/<version> (+https://a11yblick.com/checker)`.

**Owners and abuse:** robots.txt honored; opt-out form; a `/checker` page explaining it all; optional privacy-respecting bot challenge only if abuse appears; a kill switch; results deleted after minutes; logs keep only a hashed IP, domain, and timestamp for 24 hours.
