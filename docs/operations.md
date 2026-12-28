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
10. Watching it from outside: an uptime monitor

## 1. Updating

```bash
./rebuild.sh --check     # optional: looks, changes nothing
./rebuild.sh
```

It takes a backup, pulls, builds the new images while the old ones keep running, switches, and waits for `/health`. If the new version does not come up it starts the previous images again and prints what to do next. A scan in progress is picked up where it stopped. Everything it does is written to `~/a11yblick-logs/`.

Updates never happen by themselves. A push to GitHub does not touch your server.

## 2. Backups

**Every night at 1:30, in the instance's time zone, the web app takes a backup by itself.** Nothing has to be set up on the server. It copies both databases while everything runs, checks each copy, compresses it, reads it back from the disk, checks it again, and only then gives it a backup's name. The newest 14 sound ones are kept. A copy that no longer opens is named and not counted, and a night that fails removes nothing. A night that was missed because the server was off is made up when the app starts; one that failed is tried again every hour.

How it stands is on the **Status** page, for admins: when the last one was taken, its size, what is in it, how many are kept and when the next one is due. The page says so when the newest is more than 30 hours old or the last try failed, and a failure raises an alert under **Admin → System**. On the server:

```bash
dc exec web a11yblick doctor | grep backup     # how it stands
dc exec web a11yblick backup --nightly         # take one now
```

`rebuild.sh` also takes one before every update and keeps the newest 14 of those, apart from the nightly ones, so a day with many updates cannot push out last week's. That one is not compressed. The same by hand:

```bash
dc exec web a11yblick backup --to /backups --keep 14
```

A backup is two files with the same time (UTC) in their names: `a11yblick-<time>.db` (sites, scans, issues, history) and `a11yblick-accounts-<time>.db` (accounts, sessions, the audit log; it holds password hashes). The nightly ones end in `.db.gz` and are in the folder `nightly`. All are in the `backups` volume, which only the web app can open. Page pictures are not backed up: the next scan takes them again.

**These backups are on the server they protect.** They undo a mistake, a bad update or a damaged file. If the server itself is lost they are lost with it, so it needs one of these as well: your provider's backups of the whole server, or the off-site copy below.

### The off-site copy

**Once a week, on Sunday after that night's backup, the web app sends the newest nightly backup to a storage bucket somewhere else.** It is encrypted on the server first (AES-256-GCM), with a key the storage service never has. After sending, it is read back from there, opened, and compared with what was sent; only then does it count, and only then is anything older removed. The newest of each of the last 12 weeks and the first of each of the last 12 months are kept, and nothing younger than 30 days is removed. The Status page, `/health` and `doctor` say when the newest is more than 8 days old, and a failure raises an alert.

It is off until it is set up. It takes a DigitalOcean Spaces bucket, standard or cold storage:

1. In DigitalOcean's control panel, make a bucket for this alone, in another region than the server. Leave its files private and the CDN off.
2. Make an access key limited to that bucket, with read, write and delete.
3. On the server, in a terminal of your own:

```bash
./deploy/offsite.sh https://<bucket>.<region>.digitaloceanspaces.com
```

It asks for the key and the secret, makes the encryption key, shows it once for you to save, writes them to `deploy/.env` (readable by its owner only), restarts the web app and sends the first copy.

**Keep the encryption key in a password manager, with the access key.** If the server is lost, the copies cannot be opened without it, by anyone.

```bash
dc exec web a11yblick backup --offsite         # take a backup and send it now
dc exec web a11yblick offsite list             # what is there
```

A superadmin can also press **Send a copy now** on the Status page. What was written since the last copy is not in it, so it is worth doing after a day with many notes or decisions. A copy asked for is kept apart from the nightly backups (in the folder `asked`, the latest only) and pushes none of them out.

What it does not protect from: someone who controls the server has the access key as well, and could delete the copies in the bucket. A copy you download yourself now and then is out of their reach.

## 3. Restoring

The app must be stopped, or it would write over what you put back.

```bash
dc exec web a11yblick doctor            # names the newest backup
dc stop web worker
dc run --rm --no-deps web a11yblick restore --from /backups/nightly/a11yblick-<time>.db.gz
dc up -d
```

A backup taken before an update is restored the same way, from `/backups/a11yblick-<time>.db`.

From the off-site copy, fetch it first; it is opened on the way and is then an ordinary nightly backup:

```bash
dc run --rm --no-deps web a11yblick offsite get --to /backups          # the newest; --from <name> for another
dc run --rm --no-deps web a11yblick restore --from /backups/a11yblick-<time>.db.gz
```

`restore` checks the file before using it, restores the accounts copy taken with it, signs everyone out, withdraws open invitations, turns the public pages off if they were on (turn them on again under Admin → Public summary), and keeps what was there beside it as `…before-restore-<time>` (remove those once you are sure). Notes written since the backup are read from the database being replaced and kept; if that fails, it says so and names the file they are in. It also says when notes in the database being replaced had been changed or were missing before the restore. It refuses to run while the accounts database is in use: stop the web app and the worker first. Everything else that happened after the backup is gone: scans since then will run again on schedule, and anyone disabled, demoted or taken off a site since then has that undone. A password changed since then is the old one again, and `restore` names whose; so is two-step sign-in, and it names whose phone from before works again. A backup code works only if it still worked just before the restore; if the accounts being replaced cannot be read, none does. Look at **Admin → People** before telling people it is back.

## 4. When an update goes wrong

`rebuild.sh` has already gone back to the previous images. Usually that is the end of it: look at `~/a11yblick-logs/` for why the new version did not start, and report it.

If the previous version will not start either, the update had already changed the database before it failed. `doctor` says so ("the database is at migration N; this version knows only up to M") and prints the exact commands: restore the backup that `rebuild.sh` took a moment before the update, with the previous images, then return the checkout to the commit that was running.

## 5. Sites behind a firewall (WAF allowlisting)

Many government and hosted sites sit behind a web application firewall that challenges or blocks automated visitors. a11yblick does not try to get past one. When a site starts answering with challenge pages, the scan **pauses**, says so on the site's page, and raises an alert; a challenge page is never scored as if it were the site.

Ask whoever runs the firewall to allow the scanner. Give them:

- **The address it comes from:** your server's public IP (`curl -4 ifconfig.co` on the server). All scanning leaves from there.
- **Its user agent:** begins `a11yblick/` and ends `(+https://a11yblick.com/scanner)`.
- **What it does:** loads each page once, as a browser would, and reads it. It follows `robots.txt` unless an administrator has set it aside for the site, with a written reason, waits between pages (Settings → "Pause between pages"), and makes no changes.
- **When:** the site's schedule, from its Settings page.

Then press **Resume** on the site's page: the pages that were blocked are tried again. If a site cannot be allowed, lower its speed first (a longer pause between pages, `WORKER_CONCURRENCY=1`).

## 6. The weekly sentinel

`deploy/sentinel.sh` scans the stack's own demo site, whose 20 defects are known, and fails unless exactly those are found; then checks that the certificate has more than 14 days left; then runs `doctor`. It is how you find out that scanning has quietly stopped working, rather than from a score that looks too good. Set it up once:

1. Add `EGRESS_ALLOW=demo-site:8080` to `deploy/.env` and run `./rebuild.sh --no-pull`.
2. Add it to the crontab (the line is at the top of the script), with whatever tells you when a command fails.

The demo site is in the app, as "Demo: Harbor County Library", only while it is being scanned. If a check fails it stays, so that you can see what was found; the next check that passes removes it.

## 7. What is kept, and for how long

| Kept for good | Pruned |
|---|---|
| Every site's score history and trend | Page-by-page results of scans older than each site's newest 10 (`A11YBLICK_KEEP_SCANS`) |
| Issues and every element they were found on, with first seen, last seen and fixed dates | Finished "check a page" results, after 7 days |
| Reviewers' decisions and verdicts | Alerts, 90 days after someone saw them |
| Every scan's date, counts and score | Sessions, when they end |
| The audit log | Backups: the newest 14 nights, and the newest 14 taken before updates; off-site, 12 weeks and 12 months |
| | A page's picture: replaced each time the page is scanned; removed with the page or the site |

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
10. Watching it from outside: an uptime monitor

Install on the new server (do not open the setup link), stop it, copy the newest backup pair into its `backups` volume, `restore`, start it, and point DNS at it. If the old server is gone, take the pair from the off-site copy: put the four `A11YBLICK_OFFSITE_…` lines into the new server's `deploy/.env` from your password manager (`A11YBLICK_OFFSITE_ENCRYPTION` has to be the old key, so do not let `offsite.sh` make a new one), then `offsite get` and `restore` as in section 3. Accounts, sites, history and schedules come with the two files; nothing else on the old server matters.

## 10. Watching it from outside: an uptime monitor

The app raises its own alerts, but it cannot say that it is down. That takes a service that runs somewhere else and asks at intervals.

**What to ask: `https://<your domain>/health`.** It needs no sign-in and says nothing about any site. It answers `GET` and `HEAD`:

| What it says | HTTP code | What it means |
| --- | --- | --- |
| `"status":"ok"` | 200 | Everything works. |
| `"status":"degraded"` | 200 | Scores can be read, and something needs a person. `"degraded":[…]` names it: `scanner` (new scans wait), `backup` (the newest is late, none has worked, or their folder cannot be read), `offsite` (the same of the weekly copy in a second place, where one is set up) or `disk` (nearly full). |
| `"status":"down"` | 503 | The database cannot be read, or the app did not start properly. |
| nothing, or another code | — | The app, Nginx or Caddy, the certificate, DNS or the server itself. |

**One monitor is enough.** Make it a keyword monitor that looks for `"status":"ok"`, with the quotation marks, and alerts when it is **missing**. It then covers every row above but the first. A monitor that reads only the HTTP code misses `degraded`.

- **Interval:** five minutes.
- **Alert after:** two failed checks in a row, or ten minutes. An update restarts the app, and it does not answer for a few seconds.
- **Certificate:** turn on the alert for its expiry, if the service has one. A certificate that did not renew keeps everyone out while the app itself is fine.
- **Send alerts somewhere that does not depend on this server.**

What to do when one comes: `docs/runbook.md`.

What this does not watch: whether each scheduled scan ran, and memory. Those are on the **Status** page, signed in, and as alerts under **Admin → System**.
