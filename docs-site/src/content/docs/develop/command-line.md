---
title: The command line
description: Scan one page or a whole site from a terminal, and what each command does.
---

The command line uses the same engines, rules and formula as the app.

## Set it up

It needs Node 24 and pnpm.

```bash
git clone https://github.com/cschweda/a11yblick.git
cd a11yblick
pnpm install
pnpm browsers
```

## Scan a page

```bash
node packages/cli/src/main.ts scan https://example.org/ --out results
```

It prints what fails and why, and writes the full result as JSON to the folder named with `--out`.

## Scan a site into a database

```bash
node packages/cli/src/main.ts scan-site --sitemap https://example.org/sitemap.xml --max 50 --db my.db
```

## Scan recorded pages, offline

```bash
node packages/cli/src/main.ts record https://example.org/ --out recordings
node packages/cli/src/main.ts scan --har recordings/<file>.har
```

A recording gives the same page each time, which helps when two results are compared.

## Compare a preview with the live site

```bash
node packages/cli/src/main.ts ci --preview https://preview.example.org --live https://example.org
```

It ends with `0` when nothing new fails, `1` when something does, and `3` when the comparison could not be completed. [Check a pull request](/develop/pull-requests/) sets it up on GitHub.

## Every command

```text
a11yblick: automated WCAG 2.1 A/AA checks with Alfa and axe-core, reconciled

Usage
  a11yblick scan <url...>            scan live pages
  a11yblick scan --har <file>...     scan recorded pages offline (repeat --har)
  a11yblick record <url...>          record pages to HAR files for later scans
  a11yblick scan-site --sitemap <url>   scan a site's pages, one at a time, into a database
  a11yblick scan-site <url...> --base <url>   the same, for a list of pages
  a11yblick ci --preview <url> --live <url>
                                     compare a preview with the live site: only a
                                     failure the live site does not have is new
  a11yblick status                   every site: score, last and next scan, what is in progress
  a11yblick backup --to <dir>        a consistent copy of the database, taken while running
  a11yblick backup --nightly         the nightly backup, now (the web app takes it by itself)
  a11yblick backup --offsite         take one now and send it, encrypted, to the second place
  a11yblick offsite list             the copies in the second place
  a11yblick offsite get --to <dir>   fetch the newest and open it, ready to restore
                                     (--from <name> for another)
  a11yblick restore --from <file>    put a backup back; the app must be stopped
  a11yblick doctor                   look the instance over; says what to do about each problem
  a11yblick notes                    every note, of deleted sites too, as CSV: who was told
                                     about a problem and what they answered
  a11yblick admin create --email <address> --name "<name>"
                                     an admin account, when nobody can sign in
  a11yblick admin reset-password --email <address>
                                     a link to choose a new password, when no
                                     superadmin can make one in the app
  a11yblick admin two-step-off --email <address>
                                     take two-step sign-in off an account, when the
                                     phone and the backup codes are both lost, for
                                     its owner to set it up again

Options
  --out <dir>               where results or recordings go
                            (default: scan-output, or recordings for record)
  --content-selector <css>  the editorial content area, for content/code labels
  --concurrency <n>         pages scanned at once (default 3)
  --quiet                   print nothing but errors

scan-site
  --sitemap <url>           the site's sitemap (sitemap indexes are followed)
  --base <url>              the site's base address (default: the sitemap's origin)
  --name <text>             the site's name (default: its host)
  --max <n>                 scan at most this many pages
  --db <file>               the database (default: a11yblick.db)
  --module dummy            run the dummy module on every page (for testing)
  --local                   the site is on this machine or a private network;
                            without it a sitemap at such an address is refused

ci
  --page <path>             a page to compare (repeat); default: the preview's sitemap
  --sitemap <path>          where the preview's sitemap is (default: /sitemap.xml)
  --max <n>                 compare at most this many pages
  --out <dir>               write report.md and result.json there
  Ends with 0 when nothing new fails, 1 when something does, 3 when it could
  not be fully checked.

status, backup
  --db <file>               the database (default: $A11YBLICK_DB, or a11yblick.db)
  --to <dir>                where the backup goes
  --keep <n>                keep only the newest n backups in that folder
  --help
```
