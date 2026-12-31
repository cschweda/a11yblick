# Installing a11yblick

For the person setting up an instance. You need a Linux server you control, a domain name pointed at it, and about half an hour. Nothing here needs Node, a process manager or a build service: everything runs in Docker, and the images are built on the server from this repository.

## Contents

1. What you need
2. Firewall
3. Install, on a server with nothing on ports 80 and 443 (Caddy)
4. Install, on a server that already runs Nginx (Laravel Forge and the like)
5. First sign-in
6. Add a site and let it be scanned
7. Check the install
8. Settings

## 1. What you need

- A server: 4 GB of memory and 2 CPUs scans two or three pages at once and is enough for about ten sites. 2 GB works with `WORKER_MEMORY=1500m` and one page at a time.
- Ubuntu 22.04 or later, or any Linux with **Docker Engine 27.1 or later** and the Compose plugin. Older Engines cannot cut the scanning network off from the host, and `./rebuild.sh` refuses them.
- A DNS `A` record (and `AAAA` if the server has IPv6) for the name people will use, such as `a11y.example.gov`.
- About 10 GB of free disk for the images and builds.

## 2. Firewall

Allow in: **22** (SSH, from your own addresses only if you can), **80** and **443**. Nothing else. The app itself listens on `127.0.0.1` only and is reached through Caddy or Nginx. The worker has no route to the internet except through the stack's own egress proxy, and none to the server or to private addresses.

With `ufw`:

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
```

## 3. Install with Caddy

Caddy gets and renews the certificate itself.

```bash
git clone https://github.com/cschweda/a11yblick.git
cd a11yblick
cp deploy/.env.example deploy/.env
nano deploy/.env            # A11YBLICK_DOMAIN, A11YBLICK_EMAIL, TZ
./rebuild.sh --check        # reads the server and the settings; changes nothing
./rebuild.sh                # builds the images and starts everything (10 to 15 minutes the first time)
```

## 4. Install beside Nginx

Use this when Nginx already owns ports 80 and 443, as on a Laravel Forge server. Nginx keeps the certificate; the app is one more site behind it.

1. In Forge, create a site for the domain (any type; "static" is fine) and issue its Let's Encrypt certificate. Do **not** turn on "quick deploy": an update is something you run, with a backup taken first.
2. On the server:

   ```bash
   git clone https://github.com/cschweda/a11yblick.git ~/a11yblick
   cd ~/a11yblick
   cp deploy/.env.example deploy/.env
   nano deploy/.env          # A11YBLICK_DOMAIN, TZ, A11YBLICK_COMPOSE=docker-compose.nginx.yml
   ./rebuild.sh --check
   ./rebuild.sh
   ```

3. Replace the site's Nginx configuration with `deploy/nginx-site.conf.template`, putting your domain where it says `A11YBLICK_DOMAIN` (in Forge: the site's "Edit Nginx configuration"), and reload Nginx. The two lines that matter if you write your own: `proxy_buffering off` (the live scan status is a stream) and `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for` (sign-in limits are counted by address, and the app takes the last address in that header). If another proxy stands in front of this Nginx, everyone appears to come from that proxy until Nginx is told the visitor’s address (`set_real_ip_from` with that proxy’s addresses only, and `real_ip_header`). Never pass the visitor’s own `X-Forwarded-For` on unchanged: then anyone can choose the address that the limits and the audit log see.

   **Compression.** The `gzip` lines in the template make long lists much smaller on a slow connection. They compress an answer only when the browser says that the app itself, or the person, asked for it (`Sec-Fetch-Site: same-origin` or `none`). A page opened from another site is sent uncompressed, because a signed-in page holds the session's CSRF token and the size of a compressed page can give away what is in it (the BREACH attack). Keep that condition if you write your own configuration. The lines take effect whatever `nginx.conf` says about gzip. A Brotli module is a separate matter: if the server has one, add `brotli off;` beside `gzip off;`.

   A server set up earlier keeps its old configuration: an update of a11yblick does not change it, and everything goes on working without these lines. To add them:

   1. See what is in force now: `sudo nginx -T | grep -nE 'gzip|brotli'`. If `gzip on;` is there already, pages are being compressed for every request, those opened from another site included; the lines below narrow that for a11yblick alone.
   2. Keep a copy of the site's configuration.
   3. Paste this inside the site's `location / {`, above `proxy_pass`, and change nothing else:

      ```nginx
      # a11yblick compression: begin
      gzip off;
      if ($http_sec_fetch_site ~ "^(same-origin|none)$") {
          gzip on;
      }
      gzip_types application/json text/csv;
      gzip_comp_level 5;
      gzip_min_length 1024;
      gzip_proxied any;
      gzip_vary on;
      # a11yblick compression: end
      ```

   4. Check it, and reload only if the check passes: `sudo nginx -t && sudo systemctl reload nginx`. Gzip lines in `nginx.conf` or in the `server` block may stay. Only a `gzip` line already inside the same `location /` must go: Nginx refuses the same directive twice in one block, and `nginx -t` says so.

   To undo it, delete the lines from `begin` to `end` and run the same command again.

The app listens on port 5150 of `127.0.0.1` (not 3000, which other programs often take). If another program on the server uses 5150, set `A11YBLICK_PORT` in `deploy/.env` and the same port in the Nginx configuration.

## 5. First sign-in

There is no default account and no sign-up page. When the web container starts on an instance with no accounts, it prints a link that works once, for 60 minutes:

```bash
cd ~/a11yblick/deploy
docker compose -f "$(grep ^A11YBLICK_COMPOSE= .env | cut -d= -f2)" logs web | grep -A2 "no accounts yet"
```

(With Caddy, `docker compose logs web` is enough.) Open the link and create the first admin. If the hour has passed, restart the web container for a new link: `docker compose restart web`.

Everyone else comes by invitation: **Admin → People → Invite someone** makes a link for you to send. With email set up (section 8) it is sent for you as well.

The app then asks you to connect your phone for two-step sign-in (your password again, a QR code to scan, then the 6 digits the app shows), and opens nothing else until you have: a free authenticator app on your phone, and about two minutes. Everyone who is given an account does the same, whatever their role; no setting turns it off. There are 72 hours for it: after that the password alone no longer signs in, and a superadmin makes a link for a new one (on the server, `a11yblick admin reset-password`). Keep the backup codes it gives you in a password manager.

If nobody can sign in any more:

```bash
docker compose exec web a11yblick admin reset-password --email you@example.gov
```

prints a link with which that person chooses a new password. `admin create --email … --name "…"` makes a new superadmin account.

## 6. Add a site

**Sites → Add a site**: a name and the address the crawl starts from. Then its **Settings**: the schedule (a weekly full scan and a daily incremental scan is a good start), which pages are in scope, and where the content is on a page. Start the first scan from the site's overview. A site of 2,000 pages takes a few hours the first time; you can close the browser.

If the site sits behind a firewall that blocks automated visitors, the scan will pause and say so. See [operations.md](operations.md), "Sites behind a firewall".

## 7. Check the install

```bash
docker compose exec web a11yblick doctor     # says what, if anything, needs attention
docker compose exec web a11yblick status     # every site: score, last scan, next scan
```

To see the whole thing work on a site whose defects are known, add `EGRESS_ALLOW=demo-site:8080` to `deploy/.env`, run `./rebuild.sh --no-pull`, then:

```bash
docker compose --profile demo up -d demo-site
docker compose exec worker node apps/worker/src/demo-check.ts     # PASS: all 20 planted issues found, nothing else reported
```

## 8. Settings

All in `deploy/.env`; run `./rebuild.sh --no-pull` after a change. These are the settings of one instance. Their defaults, and every other port, path and limit in a11yblick, are set and explained in one file at the top of the repository, `a11yblick.config.ts`.

| Setting | What it does |
|---|---|
| `A11YBLICK_DOMAIN` | The name people use. Caddy needs it for the certificate. |
| `A11YBLICK_EMAIL` | Where Let's Encrypt sends expiry notices (Caddy only). |
| `TZ` | The instance's time zone. Schedules and every time on screen are in it. |
| `WORKER_CONCURRENCY` | Pages scanned at once. Empty: one for each 1.5 GB of `WORKER_MEMORY`. |
| `WORKER_MEMORY` | Memory the worker may use. |
| `A11YBLICK_PORT` | The port the app listens on, on `127.0.0.1`. |
| `A11YBLICK_HELP_NAME` | Optional. The name of a help desk, for access, questions, concerns and bugs. Every screen names it, without its address, and no person is named as a contact. |
| `A11YBLICK_HELP_NOTE` | Optional. Your own sentence after “file a ticket with …”, on screens, at the top of CSV files and in the Word report. Empty: “Please do not contact the web developer directly.” |
| `A11YBLICK_CSV_NOTE` | Optional. Your own disclaimer at the top of every CSV file. Empty: “Automated tests find some accessibility problems, not all of them.” |
| `A11YBLICK_RESEND_KEY` | Optional. A [Resend](https://resend.com) API key: an invitation is then emailed to the person as well as shown to the superadmin, and what scans find that is new and new alerts (a scan or a backup that failed, a scanner that stopped) are emailed to every superadmin. Each person is also emailed about their own account: a sign-in from a network it has not used in 90 days, a new password, phone or backup codes, or its right password typed without a right code. The mail service learns the person's address, the network address and the time. Empty: no email is sent, and nothing else changes. Only the web container is given it. |
| `A11YBLICK_MAIL_FROM` | The address email comes from, on a domain verified with Resend, for example `a11yblick <noreply@example.org>`. |
| `A11YBLICK_OFFSITE_URL`, `_KEY`, `_SECRET`, `_ENCRYPTION` | Optional. The weekly encrypted copy of the backups in a second place. `./deploy/offsite.sh` fills in all four ([operations.md](operations.md), section 2). Only the web container is given them. |
| `A11YBLICK_VOICECAP_URL` | Optional. The https address of a Voicecap site. What NVDA, a screen reader, said on each page is then shown beside its results, with the date. It never changes a score. Empty: nothing is fetched. |
| `A11YBLICK_VOICECAP_TOKEN` | Only if that site asks for one. Sent to that address and nowhere else. Only the web container is given it. |
| `A11YBLICK_FILE_AUDIT_URL` | Optional. The https address of a [File Accessibility Audit](https://github.com/ICJIA/file-accessibility-audit) site. It then grades the PDF, Word, Excel and PowerPoint files that pages visibly link to; the address of each file is sent to it, and nothing else. Grades are shown on each site’s Files page and never change a score. Empty: nothing is sent. |
| `A11YBLICK_FILE_AUDIT_TOKEN` | Optional: that site’s `API_PRIVILEGED_TOKEN`. Without it, about 450 files an hour are graded, and only those at addresses that site already allows. Sent to that site and nowhere else. Only the web container is given it. |
| `A11YBLICK_KEEP_SCANS` | Page-by-page detail is kept for this many of each site's latest scans (default 10). Scores, trends and issues are kept for good. |
| `A11YBLICK_SCREENSHOTS` | `0`: take no pictures of pages. Otherwise one for each scanned page, with failing elements outlined; form fields, email addresses and phone numbers are blocked out before it is taken. About 100 to 500 KB a page. |
| `A11YBLICK_COMPOSE` | Which compose file `rebuild.sh` uses. |
| `EGRESS_ALLOW` | Only for the demo site. Leave empty otherwise. |

No password or key goes in this file. The app keeps its accounts in a volume only the web container mounts.
