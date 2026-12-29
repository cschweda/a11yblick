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

## 2026-12-24

**Reason:** Twelve new trap pages (25 to 36), nothing else: 25 holds the new check that fails an image described only by its file name (1.1.1, F30); 26 an image full of text, asked about and never scored; 27 to 36 ten more planted faults for the Proof page. No result pinned before changed.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 25-file-name-alt/flawed: (absent) → {"status":"scanned","score":85.7,"criteria":{"1.1.1":"failed","1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","image-alt-file-name c2521371bc2ad000 ×1 scored"],"needsReview":0}
- traps › 25-file-name-alt/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.1.1":"passed","1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 26-image-of-text/flawed: (absent) → {"status":"scanned","score":100,"criteria":{"1.1.1":"passed","1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":1}
- traps › 26-image-of-text/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.1.1":"passed","1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 27-flyer-no-description/flawed: (absent) → {"status":"scanned","score":85.7,"criteria":{"1.1.1":"failed","1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","image-alt 87c504919a43a580 ×1 scored"],"needsReview":1}
- traps › 27-flyer-no-description/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.1.1":"passed","1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 28-nameless-button/flawed: (absent) → {"status":"scanned","score":85.7,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"failed"},"issues":["alfa-sia-r78 0136b79e9556239d ×1 unscored","alfa-sia-r87 68442587274c8666 ×1 unscored","button-name b2a7500f01d8aaef ×1 scored"],"needsReview":0}
- traps › 28-nameless-button/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r78 0136b79e9556239d ×1 unscored","alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 29-no-title/flawed: (absent) → {"status":"scanned","score":83.3,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"failed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","page-title d338315e1e889caa ×1 scored"],"needsReview":0}
- traps › 29-no-title/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 30-broken-list/flawed: (absent) → {"status":"scanned","score":83.3,"criteria":{"1.3.1":"failed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","aria-required-children 25c76cec551cbc06 ×1 scored","axe-list 504a17196a98b99b ×1 scored"],"needsReview":0}
- traps › 30-broken-list/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 31-no-zoom/flawed: (absent) → {"status":"scanned","score":83.3,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"failed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","meta-viewport b07b7a01c19c160d ×1 scored"],"needsReview":0}
- traps › 31-no-zoom/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 32-reloads-itself/flawed: (absent) → {"status":"scanned","score":85.7,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.2.1":"failed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","meta-refresh 9f20af628aab6844 ×1 scored","meta-refresh-no-exceptions b0f650f06f61c1e5 ×1 unscored"],"needsReview":0}
- traps › 32-reloads-itself/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.1":"passed","2.4.2":"passed","2.4.4":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":[],"needsReview":1}
- traps › 33-link-by-color/flawed: (absent) → {"status":"scanned","score":90.9,"criteria":{"1.3.1":"passed","1.4.1":"failed","1.4.3":"passed","1.4.4":"passed","1.4.12":"passed","2.4.1":"passed","2.4.2":"passed","2.4.4":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r62 a4d9869bcda414db ×1 scored","axe-link-in-text-block 5b7bb6929c44f467 ×1 scored"],"needsReview":1}
- traps › 33-link-by-color/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.1":"passed","2.4.2":"passed","2.4.4":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":[],"needsReview":1}
- traps › 34-nameless-frame/flawed: (absent) → {"status":"scanned","score":85.7,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.1":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"failed"},"issues":["alfa-sia-r56 0df4697260c32c9e ×1 unscored","alfa-sia-r56 92e2e0a2e3d7432a ×1 unscored","alfa-sia-r87 68442587274c8666 ×1 unscored","axe-landmark-unique b02878809ee7f7ac ×1 unscored","frame-title 08bcd0852bf7c58f ×1 scored"],"needsReview":2}
- traps › 34-nameless-frame/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.1":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r56 92e2e0a2e3d7432a ×1 unscored","alfa-sia-r56 a6e4646a4a575762 ×1 unscored","alfa-sia-r87 68442587274c8666 ×1 unscored","axe-landmark-unique 080aada252312b8a ×1 unscored"],"needsReview":2}
- traps › 35-checkbox-no-state/flawed: (absent) → {"status":"scanned","score":75,"criteria":{"1.3.1":"failed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","2.4.7":"passed","2.5.3":"passed","3.1.1":"passed","4.1.2":"failed"},"issues":["alfa-sia-r111 ba927a9269b6c8ab ×1 unscored","alfa-sia-r87 68442587274c8666 ×1 unscored","aria-required-attr 6c1cdb6bce4a7c4f ×1 scored"],"needsReview":0}
- traps › 35-checkbox-no-state/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","2.4.7":"passed","3.1.1":"passed","3.3.2":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 36-wrong-language-code/flawed: (absent) → {"status":"scanned","score":83.3,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"failed","4.1.2":"passed"},"issues":["alfa-sia-r87 0f4c450e8b386dac ×1 unscored","html-lang-valid e228bb75afdaca12 ×1 scored"],"needsReview":0}
- traps › 36-wrong-language-code/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}

## 2026-12-25

**Reason:** Formula 3: 100 means nothing is left to do. Two trap pages and nine recorded pages with no failed test, but with a scored criterion waiting for a person, go from 100 to 99.9 (design §7.2, decided December 25, 2026).

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 22-needs-review/flawed › score: 100 → 99.9
- traps › 26-image-of-text/flawed › score: 100 → 99.9
- recorded › icjia-funding › score: 100 → 99.9
- recorded › icjia-grant-status › score: 100 → 99.9
- recorded › icjia-home › score: 100 → 99.9
- recorded › icjia-hub-home › score: 100 → 99.9
- recorded › icjia-meeting › score: 100 → 99.9
- recorded › icjia-news › score: 100 → 99.9
- recorded › icjia-programs › score: 100 → 99.9
- recorded › icjia-publication-a › score: 100 → 99.9
- recorded › icjia-publication-b › score: 100 → 99.9

## 2026-12-25

**Reason:** Formula 5, decided by the owner on December 25, 2026: a check with a question that no person has judged a pass counts neither as passed nor as failed, the third engine's questions included. On the recorded pages 24 checks go from passed to needs review and nothing else changes: no failure appears or disappears. Three scores fall (icjia-article 92.9 to 91.7, ada-web-rule 85.7 to 83.3, section508-laws 93.3 to 92.3). Trap 26's flyer page changes in the same way. Traps 05 (repaired copy) and 19 gain a main landmark, which the third engine asked about. Trap 37, a page behind a box, is new.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 05-empty-page/flawed › criteria › 2.4.1: (absent) → "needsReview"
- traps › 05-empty-page/twin › issues: no longer "axe-landmark-one-main 291dc1a3ad955699 ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: no longer "alfa-sia-r53 3922ba5dc2cbc2be ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: no longer "axe-heading-order ceceb0f22fd83e58 ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: no longer "axe-landmark-one-main 291dc1a3ad955699 ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: no longer "axe-region 534dcfeceb281ef0 ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: no longer "axe-region b67f490cc4f5ff8a ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: now "alfa-sia-r53 963a50386602bc6b ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: now "alfa-sia-r57 cf596775fb7b5aa5 ×1 unscored"
- traps › 19-best-practice-not-scored/best-practice-only › issues: now "axe-heading-order 37562142684a7b59 ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: no longer "alfa-sia-r53 3922ba5dc2cbc2be ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: no longer "axe-heading-order ceceb0f22fd83e58 ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: no longer "axe-landmark-one-main ec96575bf378e606 ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: no longer "axe-region 534dcfeceb281ef0 ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: no longer "axe-region b67f490cc4f5ff8a ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: now "alfa-sia-r53 963a50386602bc6b ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: now "alfa-sia-r57 cf596775fb7b5aa5 ×1 unscored"
- traps › 19-best-practice-not-scored/flawed › issues: now "axe-heading-order 37562142684a7b59 ×1 unscored"
- traps › 26-image-of-text/flawed › criteria › 1.1.1: "passed" → "needsReview"
- traps › 37-box-in-front/flawed: (absent) → {"status":"scanned","score":99.9,"criteria":{"1.1.1":"needsReview","1.3.1":"passed","1.4.3":"passed","2.4.2":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r61 4de8dca06376ba04 ×1 unscored","alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 37-box-in-front/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.1.1":"passed","1.3.1":"passed","1.4.3":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- recorded › ada-web-rule › criteria › 1.1.1: "passed" → "needsReview"
- recorded › ada-web-rule › criteria › 1.4.3: "passed" → "needsReview"
- recorded › ada-web-rule › score: 85.7 → 83.3
- recorded › icjia-article › criteria › 1.4.3: "passed" → "needsReview"
- recorded › icjia-article › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-article › score: 92.9 → 91.7
- recorded › icjia-funding › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-grant-status › criteria › 1.4.3: "passed" → "needsReview"
- recorded › icjia-grant-status › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-grant-status › criteria › 2.4.7: "passed" → "needsReview"
- recorded › icjia-grant-status › criteria › 4.1.2: "passed" → "needsReview"
- recorded › icjia-home › criteria › 1.4.3: "passed" → "needsReview"
- recorded › icjia-home › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-hub-home › criteria › 1.4.3: "passed" → "needsReview"
- recorded › icjia-hub-home › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-meeting › criteria › 1.4.3: "passed" → "needsReview"
- recorded › icjia-meeting › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-news › criteria › 2.4.4: "passed" → "needsReview"
- recorded › icjia-programs › criteria › 1.4.3: "passed" → "needsReview"
- …and 8 more

## 2026-12-27

**Reason:** Formula 6 (1.0.45, decided December 27, 2026): a check that waits for a person counts as not yet passed, so the score is passed / (passed + failed + waiting). Only scores moved, on the 16 pages with something waiting: no finding, outcome or rule result changed.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 05-empty-page/flawed › score: 50 → 40
- traps › 22-needs-review/flawed › score: 99.9 → 83.3
- traps › 26-image-of-text/flawed › score: 99.9 → 85.7
- traps › 37-box-in-front/flawed › score: 99.9 → 85.7
- recorded › ada-web-rule › score: 83.3 → 71.4
- recorded › icjia-article › score: 91.7 → 78.6
- recorded › icjia-funding › score: 99.9 → 92.3
- recorded › icjia-grant-status › score: 99.9 → 71.4
- recorded › icjia-home › score: 99.9 → 86.7
- recorded › icjia-hub-home › score: 99.9 → 83.3
- recorded › icjia-meeting › score: 99.9 → 84.6
- recorded › icjia-news › score: 99.9 → 91.7
- recorded › icjia-programs › score: 99.9 → 84.6
- recorded › icjia-publication-a › score: 99.9 → 83.3
- recorded › icjia-publication-b › score: 99.9 → 83.3
- recorded › section508-laws › score: 92.3 → 80

## 2026-12-27

**Reason:** The new trap page 38, a closed part of a page, and its corrected twin (1.0.52) are pinned for the first time. No result pinned before changed.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 38-closed-part/flawed: (absent) → {"status":"scanned","score":80,"criteria":{"1.3.1":"passed","1.4.3":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"needsReview"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":1}
- traps › 38-closed-part/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","2.4.2":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}

## 2026-12-28

**Reason:** 1.0.57 asks a person about each element that is wider than a window 320 pixels wide (WCAG 1.4.10, design 5.17). The new trap page and its corrected twin are pinned. On the recorded page ada-web-rule a long web address is cut off at that width: 1.4.10 waits for a person there, so the page goes from 71.4 to 66.7. No failure and no pass changed.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 39-too-wide/flawed: (absent) → {"status":"scanned","score":83.3,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.10":"needsReview","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":1}
- traps › 39-too-wide/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.12":"passed","2.4.2":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- recorded › ada-web-rule › criteria › 1.4.10: (absent) → "needsReview"
- recorded › ada-web-rule › needsReview: 56 → 57
- recorded › ada-web-rule › score: 71.4 → 66.7

## 2026-12-29

**Reason:** 1.0.81 adds two checks of a11yblick's own that neither engine makes: one color of a text and background pair set without the other (fails WCAG 1.4.3, technique F24), and a link in a sentence told apart only by a close color and a typeface of another name (a question under 1.4.1). The two new trap pages, 40 and 41, and their corrected twins are pinned for the first time. No result pinned before changed.

Engines: Alfa 0.121.0, axe-core 4.14.1. Rule map 0.1.0.

- traps › 40-one-color/flawed: (absent) → {"status":"scanned","score":83.3,"criteria":{"1.3.1":"passed","1.4.3":"failed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored","colour-pair 92f9e2142f69a738 ×1 scored"],"needsReview":0}
- traps › 40-one-color/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.2":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":["alfa-sia-r87 68442587274c8666 ×1 unscored"],"needsReview":0}
- traps › 41-link-typeface/flawed: (absent) → {"status":"scanned","score":90,"criteria":{"1.3.1":"passed","1.4.1":"needsReview","1.4.3":"passed","1.4.4":"passed","2.4.1":"passed","2.4.2":"passed","2.4.4":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":[],"needsReview":2}
- traps › 41-link-typeface/twin: (absent) → {"status":"scanned","score":100,"criteria":{"1.3.1":"passed","1.4.1":"passed","1.4.3":"passed","1.4.4":"passed","2.4.1":"passed","2.4.2":"passed","2.4.4":"passed","2.4.7":"passed","3.1.1":"passed","4.1.2":"passed"},"issues":[],"needsReview":1}

