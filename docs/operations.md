# Running a11yblick

For whoever keeps an instance running. Day to day there is nothing to do: Docker restarts the containers after a crash or a reboot, scans run on their schedules, and old scan detail is pruned. This page covers the things you do on purpose.

All commands are run on the server, from the checkout (`~/a11yblick`). `dc` below stands for `docker compose --project-directory deploy -f deploy/<your compose file>`; with Caddy, plain `docker compose` inside `deploy/` is the same thing.

## Contents

1. Updating
2. Backups
3. Restoring
4. When an update goes wrong
5. Sites behind a firewall (WAF allowlisting)
6. The weekly sentinel
7. What is kept, and for how long
8. Logs
9. Moving to another server

## 1. Updating

```bash
./rebuild.sh --check     # optional: looks, changes nothing
./rebuild.sh
```

It takes a backup, pulls, builds the new images while the old ones keep running, switches, and waits for `/health`. If the new version does not come up it starts the previous images again and prints what to do next. A scan in progress is picked up where it stopped. Everything it does is written to `~/a11yblick-logs/`.

Updates never happen by themselves. A push to GitHub does not touch your server.

## 2. Backups

`rebuild.sh` takes one before every update and keeps the newest 14. To take one at any time, while everything runs:

```bash
dc exec web a11yblick backup --to /backups --keep 14
```

A backup is two files with the same time in their names: `a11yblick-<time>.db` (sites, scans, issues, history) and `a11yblick-accounts-<time>.db` (accounts, sessions, the audit log; it holds password hashes). They are in the `backups` volume. Page pictures are not backed up: the next scan takes them again. **Copy them off the server**, or a lost server loses them too:

```bash
docker run --rm -v deploy_backups:/b:ro -v "$HOME/a11yblick-offsite":/out alpine sh -c 'cp -n /b/*.db /out/'
# then rsync, rclone or your provider's snapshot of ~/a11yblick-offsite
# (docker volume ls shows the volume's name if yours differs)
```

For a backup every night, add to the server's crontab:

```
30 1 * * *  cd $HOME/a11yblick && docker compose --project-directory deploy -f deploy/docker-compose.nginx.yml exec -T web a11yblick backup --to /backups --keep 14
```

## 3. Restoring

The app must be stopped, or it would write over what you put back.

```bash
dc exec web a11yblick doctor            # names the newest backup
dc stop web worker
dc run --rm --no-deps web a11yblick restore --from /backups/a11yblick-<time>.db
dc up -d
```

`restore` checks the file before using it, restores the accounts copy taken with it, signs everyone out, withdraws open invitations, and keeps what was there beside it as `…before-restore-<time>` (remove those once you are sure). Everything that happened after the backup is gone: scans since then will run again on schedule, and anyone disabled, demoted or taken off a site since then has that undone. Look at **Admin → People** before telling people it is back.

## 4. When an update goes wrong

`rebuild.sh` has already gone back to the previous images. Usually that is the end of it: look at `~/a11yblick-logs/` for why the new version did not start, and report it.

If the previous version will not start either, the update had already changed the database before it failed. `doctor` says so ("the database is at migration N; this version knows only up to M") and prints the exact commands: restore the backup that `rebuild.sh` took a moment before the update, with the previous images, then return the checkout to the commit that was running.

## 5. Sites behind a firewall (WAF allowlisting)

Many government and hosted sites sit behind a web application firewall that challenges or blocks automated visitors. a11yblick does not try to get past one. When a site starts answering with challenge pages, the scan **pauses**, says so on the site's page, and raises an alert; a challenge page is never scored as if it were the site.

Ask whoever runs the firewall to allow the scanner. Give them:

- **The address it comes from:** your server's public IP (`curl -4 ifconfig.co` on the server). All scanning leaves from there.
- **Its user agent:** begins `a11yblick/` and ends `(+https://a11yblick.com/scanner)`.
- **What it does:** loads each page once, as a browser would, and reads it. It obeys `robots.txt`, waits between pages (Settings → "Pause between pages"), and makes no changes.
- **When:** the site's schedule, from its Settings page.

Then press **Resume** on the site's page: the pages that were blocked are tried again. If a site cannot be allowed, lower its speed first (a longer pause between pages, `WORKER_CONCURRENCY=1`).

## 6. The weekly sentinel

`deploy/sentinel.sh` scans the stack's own demo site, whose 20 defects are known, and fails unless exactly those are found; then checks that the certificate has more than 14 days left; then runs `doctor`. It is how you find out that scanning has quietly stopped working, rather than from a score that looks too good. Set it up once:

1. Add `EGRESS_ALLOW=demo-site:8080` to `deploy/.env` and run `./rebuild.sh --no-pull`.
2. Add it to the crontab (the line is at the top of the script), with whatever tells you when a command fails.

The demo site appears in the app as "Demo: Harbor County Library". Leave it there.

## 7. What is kept, and for how long

| Kept for good | Pruned |
|---|---|
| Every site's score history and trend | Page-by-page results of scans older than each site's newest 10 (`A11YBLICK_KEEP_SCANS`) |
| Issues and every element they were found on, with first seen, last seen and fixed dates | Finished "check a page" results, after 7 days |
| Reviewers' decisions and verdicts | Alerts, 90 days after someone saw them |
| Every scan's date, counts and score | Sessions, when they end |
| The audit log | A page's picture: replaced each time the page is scanned; removed with the page or the site |

A page's newest result is never pruned, however old: the score is made of those. With this, the working tables stop growing once each site has been scanned ten times.

**The scan ledger is the exception, on purpose.** What every scan found on every page is written once to `scan_ledger` and kept for seven years (`retention.ledgerYears` in `a11yblick.config.ts`), even if the site is deleted. Allow about 1.5 KB for each page of each scan: a 2,000-page site scanned weekly is roughly 160 MB a year. Each entry carries a SHA-256 hash of its row and of the entry before it; the database refuses to change one or to delete one before its time; and the web app copies the newest hash into the accounts database as scans finish. **Admin → Answers for auditors** searches it, downloads it and verifies it.

To look at it yourself, on the server:

```bash
dc exec web node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.A11YBLICK_DB, { readOnly: true });
console.table(db.prepare('select seq, at, kind, url, substr(hash, 1, 16) as hash from scan_ledger order by seq desc limit 10').all());"
```

A restore from backup brings the ledger back as it was when the backup was taken; entries written after it are gone, and the next verification says so (the checkpoints are newer than the ledger). Keep backups off the server.

## 8. Logs

```bash
dc logs --tail 100 worker      # one line of JSON for each page, scan and refusal
dc logs --tail 100 web
dc logs --tail 100 egress-proxy   # every address the worker was refused
```

Docker keeps and rotates them. Nothing in them is secret, but they do list the addresses of the pages scanned.

## 9. Moving to another server

Install on the new server (do not open the setup link), stop it, copy the newest backup pair into its `backups` volume, `restore`, start it, and point DNS at it. Accounts, sites, history and schedules come with the two files; nothing else on the old server matters.
