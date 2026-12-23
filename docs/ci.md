# Checking a pull request before it goes live

a11yblick can compare the preview of a pull request with the live site and say which accessibility failures are **new**. Old ones are counted, and never held against the change.

## With GitHub and Netlify

Add `.github/workflows/accessibility.yml` to the site's repository, with the live site's address:

```yaml
name: Accessibility

on:
  pull_request:

permissions:
  contents: read
  statuses: read # to find the preview Netlify made for this commit
  pull-requests: write # to put the report on the pull request

concurrency:
  group: accessibility-${{ github.ref }}
  cancel-in-progress: true

jobs:
  compare:
    name: New accessibility failures
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      # Pin to the commit of a release.
      - uses: cschweda/a11yblick/ci@<commit>
        with:
          live: https://example.org
```

It only reports. When it has been right for a while, add `block: "true"`, and a new failure fails the check.

| Input | What it does |
|---|---|
| `live` | The live site's address. Required. |
| `preview` | The preview's address, for a host other than Netlify. |
| `pages` | Paths to compare, one to a line. Without it, the preview's sitemap. |
| `sitemap` | Where the preview's sitemap is, if not `/sitemap.xml`. |
| `max` | Compare at most this many pages. |
| `block` | `"true"`: a new failure fails the check. |
| `comment` | `"false"`: no comment on the pull request. |
| `wait-minutes` | How long to wait for the preview (15). |

A pull request from a fork or from Dependabot may not be commented on; the report is then in the run's summary.

## By hand

From this repository, for any two addresses the machine can reach:

```bash
pnpm a11yblick ci --preview https://deploy-preview-12--example.netlify.app --live https://example.org
```

It ends with 0 when nothing new fails, 1 when something does, and 3 when it could not be fully checked. Add `--local` when a site is on this machine.

## What it does not see

- What editors change in a CMS. The scheduled scans see that.
- What no engine can decide. Those items are in Needs review after the next scan.
- Pages beyond the limit. The report says how many were left out.
