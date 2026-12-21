# Trap pages

Hand-built pages that test a11yblick's own logic (design §15.1): merging, node
identity, grouping, scoring edge cases, redaction, page status. They do not
test the engines; the W3C ACT test cases do that (`corpus/act`).

Each trap is a folder in `pages/`:

- `twin.html` is the page done right. It must scan with no A/AA failures.
- `flawed.html` (and sometimes a second flawed page) has one planted defect.
- `truth.json` is the designed truth: what a correct scanner must report.

`pnpm corpus:traps` scans every page from a local server and checks:

- every statement in `truth.json`;
- no flawed page scores higher than its twin;
- fingerprints that must match, or must differ.

## Truth file

| Field | Meaning |
|---|---|
| `status` | the page status (design §5.2) |
| `failedCriteria` | the exact set of failed WCAG 2.1 A/AA criteria |
| `criteria` | outcome of single criteria: `passed`, `failed`, `needsReview`, `notApplicable` |
| `score` / `scored: false` | the exact page score, or that the page must have none |
| `findings` | findings that must exist: `check`, `outcome`, and `count` or `min`; optionally `label`, `nodePath`, `kind`, `scored` |
| `none` | findings that must not exist |
| `unresolvedTargets` | how many engine targets may fail node identity |
| `neverStored` | strings that must not appear anywhere in the stored result |
| `sameFingerprint` / `differentFingerprint` / `pooled` | checks across pages |

A truth is written before the page is scanned and says what is right, not what
the engines happen to report. If a scan disagrees with a truth, the scanner is
wrong or the truth is; decide which, and write down why in `tests`.
