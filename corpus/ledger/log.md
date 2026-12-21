# Ledger log

Every change to the pinned results, newest last, with the reason it was accepted. Append only.

## 2026-12-18

**Reason:** First ledger. Pins the Phase 0 and Phase 1 results: 24 trap pages, the engines' outcomes on the W3C ACT test cases at the pinned commit, and the trust table derived from them. Corpus pages are kept to the local machine, and the four ACT cases that need an outside host (a web font, a video player script, an image) are not run, so outcomes no longer depend on the internet.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- first ledger

## 2026-12-20

**Reason:** Recorded-page corpus added (10 ICJIA pages, 2 static federal pages). Snippets of html, head and body no longer copy their contents, so issues found on those elements have new fingerprints, now the same from page to page and from scan to scan: a real page added a stylesheet to its head on some loads and not others, and its result differed between runs. No score, status or criterion outcome on any trap page changed. Formula version 2: a score with any failure shows at most 99.9.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 01-missing-alt/flawed › issues: no longer "alfa-sia-r87 f8572034066bb2e9 ×1 unscored"
- traps › 01-missing-alt/flawed › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 01-missing-alt/twin › issues: no longer "alfa-sia-r87 bbc6c461e1cf32e2 ×1 unscored"
- traps › 01-missing-alt/twin › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 02-decorative-alt/flawed › issues: no longer "alfa-sia-r87 236c40c5366eeb08 ×1 unscored"
- traps › 02-decorative-alt/flawed › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 02-decorative-alt/twin › issues: no longer "alfa-sia-r87 7fada4f6649eaa19 ×1 unscored"
- traps › 02-decorative-alt/twin › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 03-missing-form-label/flawed › issues: no longer "alfa-sia-r87 4f2eba4815a23e24 ×1 unscored"
- traps › 03-missing-form-label/flawed › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 03-missing-form-label/twin › issues: no longer "alfa-sia-r87 4f2eba4815a23e24 ×1 unscored"
- traps › 03-missing-form-label/twin › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 04-contrast/flawed › issues: no longer "alfa-sia-r87 22b19ab6f687d886 ×1 unscored"
- traps › 04-contrast/flawed › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 04-contrast/twin › issues: no longer "alfa-sia-r87 5a23c42a919d01ff ×1 unscored"
- traps › 04-contrast/twin › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 05-empty-page/flawed › issues: no longer "alfa-sia-r59 692338963d2941d9 ×1 unscored"
- traps › 05-empty-page/flawed › issues: no longer "alfa-sia-r87 8d76a31263c2180d ×1 unscored"
- traps › 05-empty-page/flawed › issues: no longer "axe-landmark-one-main 17f63b4522e9c338 ×1 unscored"
- traps › 05-empty-page/flawed › issues: no longer "axe-page-has-heading-one 3314ca4930e1ea64 ×1 unscored"
- traps › 05-empty-page/flawed › issues: no longer "html-has-lang a3b7c48c30596d20 ×1 scored"
- traps › 05-empty-page/flawed › issues: no longer "page-title 8a0fdbc383339b56 ×1 scored"
- traps › 05-empty-page/flawed › issues: now "alfa-sia-r59 47e7f03b598e70a3 ×1 unscored"
- traps › 05-empty-page/flawed › issues: now "alfa-sia-r87 4ef2f0d20fcbbfd3 ×1 unscored"
- traps › 05-empty-page/flawed › issues: now "axe-landmark-one-main ec96575bf378e606 ×1 unscored"
- traps › 05-empty-page/flawed › issues: now "axe-page-has-heading-one 6b205b227b6fae6d ×1 unscored"
- traps › 05-empty-page/flawed › issues: now "html-has-lang 1828ebe5cb54358e ×1 scored"
- traps › 05-empty-page/flawed › issues: now "page-title 671f26036bcf572a ×1 scored"
- traps › 05-empty-page/twin › issues: no longer "alfa-sia-r59 20371e2f23bccf02 ×1 unscored"
- traps › 05-empty-page/twin › issues: no longer "alfa-sia-r87 9178e62e09096399 ×1 unscored"
- traps › 05-empty-page/twin › issues: no longer "axe-landmark-one-main c43f199ba3db97a9 ×1 unscored"
- traps › 05-empty-page/twin › issues: no longer "axe-page-has-heading-one ee82df3513b5eef3 ×1 unscored"
- traps › 05-empty-page/twin › issues: now "alfa-sia-r59 1d4028aea7b0cc50 ×1 unscored"
- traps › 05-empty-page/twin › issues: now "alfa-sia-r87 68442587274c8666 ×1 unscored"
- traps › 05-empty-page/twin › issues: now "axe-landmark-one-main 291dc1a3ad955699 ×1 unscored"
- traps › 05-empty-page/twin › issues: now "axe-page-has-heading-one fc18de35b90efb0f ×1 unscored"
- traps › 06-one-criterion/flawed › issues: no longer "alfa-sia-r87 ee9e08ccb49f481d ×1 unscored"
- traps › 06-one-criterion/flawed › issues: no longer "html-has-lang 08c0c6eb308a25ae ×1 scored"
- traps › 06-one-criterion/flawed › issues: now "alfa-sia-r87 4ef2f0d20fcbbfd3 ×1 unscored"
- traps › 06-one-criterion/flawed › issues: now "html-has-lang 1828ebe5cb54358e ×1 scored"
- …and 88 more

## 2026-12-21

**Reason:** The baseline is now CI's Linux run (GitHub Actions run 50903712661), because the servers a11yblick runs on are Linux; it was recorded on a Mac, and these results have differed in every CI run since. No engine, rule, trust level or score changed: on Linux axe-core's avoid-inline-spacing gets one more W3C case right, and one recorded page has one item fewer to review.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- act › rules › axe:avoid-inline-spacing 78fd32 › missed: no longer "67159173d21bc9cf00d1bb5a7ec817696ccee05c"
- act › rules › axe:avoid-inline-spacing 78fd32 › verdicts › correct: 22 → 23
- act › rules › axe:avoid-inline-spacing 78fd32 › verdicts › missed: 1 → 0
- recorded › section508-laws › needsReview: 117 → 116

