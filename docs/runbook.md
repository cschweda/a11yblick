# Runbook

What each thing that can go wrong looks like, what it means, and what to do. Start with:

```bash
dc exec web a11yblick doctor
```

(`dc` is `docker compose --project-directory deploy -f deploy/<your compose file>`, run from the checkout.) It checks the databases, the worker, the backups and the disk, and prints the command for each problem it finds.

## Alerts

Alerts are listed under **Admin → System** and by `a11yblick status`. When email is set up (`A11YBLICK_RESEND_KEY`), each new one is also emailed to every superadmin within a minute or so. The email says only what kind of alert it is and links to the list: the scanner runs other people's pages, so no text it wrote is emailed, and its alerts send 12 messages a day at most; `dc logs web | grep alert-not-emailed` says if that failed. The web app sends them, so if the web app or the whole server is down nothing is sent: have something outside the server watch `/health`.

What scans found that is new (failures, items to review, third-party content) is emailed to the superadmins too, as numbers for each site, once the scans that run or wait have finished (`mail.news` in `a11yblick.config.ts`); `dc logs web | grep news-not-emailed` says if that failed.

### "The scanner has not reported for over 10 minutes" (`worker-silent`)

**Means:** the worker has stopped or hangs. No scan runs until it is back; scores stay as they are.
**Do:** `dc ps`, then `dc up -d worker` and `dc logs --tail 50 worker`.

### "Scan paused: the site is blocking the scanner" (`paused-blocked`)

**Means:** a large share of the site's pages answered with a firewall's challenge or a refusal instead of the page. Nothing from those pages was scored, and nothing was marked fixed.
**Do:** ask for the scanner to be allowed ([operations.md](operations.md), section 5), then press **Resume** on the site's page. Or cancel the scan there: the score stays as the last completed scan left it.

### "Scan failed" (`scan-failed`)

**Means:** the scan stopped on an error of its own, not the site's. The message says which. The score did not change.
**Do:** request the scan again. If it fails the same way twice, keep the worker's log (`dc logs --tail 200 worker`) and report it. The other sites are not affected.

### "Scan stalled" (`stalled`)

**Means:** a scan is in progress but no page has finished for 15 minutes. Almost always the worker is not running.
**Do:** `dc ps`. If the worker is not "running": `dc up -d worker` and read `dc logs --tail 50 worker`. It says in one line why it refused to start (see "The worker will not start"). The scan continues by itself once the worker is back.

### "Not in the rule map, so reported but not scored" (`unmapped-rules`)

**Means:** an engine reported a rule this version has no mapping for. Its findings are shown, labelled "not scored", and cannot move any score.
**Do:** nothing urgent. Report the rule ids; a later version maps them.

## Things you may notice yourself

### The app does not load

1. `curl -s http://127.0.0.1:5150/health` on the server. `"status":"ok"` means the app is fine and the problem is in front of it: Caddy or Nginx, the certificate, DNS, or the firewall.
2. No answer: `dc ps`, then `dc up -d`, then `dc logs --tail 50 web`.
3. After a reboot the containers start by themselves. If they did not, Docker did not: `sudo systemctl enable --now docker`.

### The worker will not start

Its log says why, in one line with `"event":"refusing-to-start"`:

- **"Chromium's sandbox is not active"**: the container was started without `deploy/docker/seccomp-chromium.json`, or the server does not allow unprivileged user namespaces, which the sandbox is made of. Start it with `./rebuild.sh --no-pull`, never by hand with other options. In testing on Ubuntu 24.04 with Docker's defaults it starts as it is; if a hardened server forbids user namespaces (`sysctl kernel.unprivileged_userns_clone`, or AppArmor's `kernel.apparmor_restrict_unprivileged_userns`), that restriction has to be lifted for this container. The worker will not run pages from the internet without the sandbox; that is deliberate.
- **"EGRESS_PROXY is not set"**, or pages all fail with a proxy error: the proxy container is not there or not healthy. `dc up -d egress-proxy`, then `dc logs --tail 30 egress-proxy`.
- **"holds what look like secrets"**: something added a key or token to the worker's environment. Remove it from the compose file or `.env`; the worker runs other people's JavaScript and must hold nothing worth stealing.

### A score dropped overnight

Open the site's overview. Under the trend, a dashed line and the list "Steps that were not the site changing" mark the scans where the engines, the rule map or the formula changed. New issues found for that reason carry the label "From an engine update". If there is no such mark, the site changed: the Issues list, filtered to label "New" or "Came back", shows what.

### A score rose, and nobody fixed anything

Check **Pages**, sorted by status. Pages that failed, were blocked or never settled keep their last good result, and their issues stay open: they cannot raise a score. Pages that are gone (404) leave the score, which can raise it. A scan cut short by a page limit says so on the Scans page.

### An issue was fixed but still shows as open

It is marked fixed only when a completed scan read that page and no longer found it. Use **Check a page** to see at once whether the fix worked, and request an incremental scan to record it, or a full scan if the repair was in a shared header or footer.

### A scan or a rebuild is asked for and does not start

At most two scans and two rebuilds run at once (`crawl.scansAtOnce` and `rebuild.atOnce` in `a11yblick.config.ts`). The others wait and start by themselves. The Status page lists what runs and what waits, and a site's overview says how full the queue is. If nothing runs and something waits, the worker is not at work: see "Scan stalled" above. An admin can cancel a scan that runs, which gives its place to the next. `another-worker` in the worker's log means that a second worker was started on the same database; it waits, and does nothing until the first one ends. `refused` or `lock-lost` there names the lock file beside the database: stop the worker, remove that file and start again.

A scan that pauses by itself with “pages in a row were still not tested” belongs to a site whose pages never finish; look at the site before you resume it. A scan that ended because “the scanner went down 5 times in a row” brought the scanner down each time: look at the site's sitemap and at the worker's log. A scan at work for 12 hours gives its place to those who wait and goes on after them.

A rebuild also waits while its own site is being scanned or built, and a scan while its site is being rebuilt. One that never ends gives its place up after an hour. "Your queue is full" means that one person has ten waiting: they can cancel one, or come back when some have run.

### Scans take much longer than they did

`dc stats --no-stream`. If the worker is at its memory limit, lower `WORKER_CONCURRENCY` or raise `WORKER_MEMORY` (about 1.5 GB for each page at once). If the site itself got slower or began limiting requests, the Scans page shows pages failing or blocked.

### The disk is filling

`docker system df`. Old images are the usual cause: `docker image prune -f`. The database itself stops growing once each site has ten scans ([operations.md](operations.md), section 7). Backups are limited in number: 14 nights, and 14 from before updates ([operations.md](operations.md), section 2).

### The nightly backup is late or failed

The Status page says so to admins, and there is an alert under **Admin → System**. Scans and scores are not affected. `dc exec web a11yblick doctor | grep backup` gives the reason, and `dc logs web | grep backup` the history.

- **No space left on device:** see "The disk is filling" above. A backup needs free space for one uncompressed copy of the scan data as well as itself.
- **Failed its integrity check:** the live database is damaged. Do not delete any backup. Restore the newest good one ([operations.md](operations.md), section 3).
- **It was stopped before it was done:** the web app restarted, or it took more than 30 minutes. It is tried again every hour.

Once the cause is gone, `dc exec web a11yblick backup --nightly` takes one at once.

### The off-site copy is late or failed

Only where one is set up. Scans, scores and the nightly backup are not affected. `dc exec web a11yblick doctor | grep off-site` gives the reason, and `dc logs web | grep offsite` the history.

- **AccessDenied, InvalidAccessKeyId or SignatureDoesNotMatch:** the access key was deleted, replaced or mistyped, or may not write. Make a new one for the bucket and run `./deploy/offsite.sh` again; the encryption key is kept.
- **NoSuchBucket:** the bucket is gone or its address is wrong.
- **Nothing was sent, the newest nightly backup is old:** the nightly backup is what needs attention, above.
- **What is there cannot be opened, or is not what was sent:** it was damaged on the way or there. It is tried again every hour; if it stays, make a new bucket.

`dc exec web a11yblick backup --offsite` sends one at once.

### The sentinel failed

- **Planted issues MISSING or EXTRA:** the scanner is not giving the known answers. Until this is understood, do not rely on changes in scores. Was there an update since the last pass? Go back to the previous version ([operations.md](operations.md), section 4) and report the sentinel's output.
- **The scan did not complete:** treat as "Scan stalled" above.
- **doctor reported a problem:** it prints what to do.

### The certificate is about to expire

With Caddy: `dc logs caddy | tail -50`. Renewal needs port 80 open from the internet and the DNS record pointing at this server. With Nginx on Forge: renew from the site's SSL tab, or `sudo certbot renew`.

### Someone is locked out

Five wrong passwords in a row lock that account for 15 minutes, and longer each time after. It ends by itself. For a forgotten password, where email is set up, “Forgot your password?” on the sign-in page sends a link to the account’s own address (three a day; not to an account whose phone was never connected; Admin → People shows how often it was asked for). Otherwise a superadmin makes a link with which the person chooses a new one (**Admin → People → Change → Make a link for a new password**). It works once, for a day. If no superadmin can sign in: `dc exec web a11yblick admin reset-password --email …` prints such a link.

### Someone lost the phone they sign in with

They sign in with their password and one of their backup codes, then open **Your account** (their email address, at the top of the page) and choose **Set up another phone** with a second backup code. The old phone works until the new one has shown a code. Without backup codes, a superadmin turns it off for them: **Admin → People → Change → Take two-step sign-in off (lost phone)**. They then sign in with the password and set it up again; nothing else opens until they have. If that is the only superadmin:

```bash
dc exec web a11yblick admin two-step-off --email <their address>
```

Make sure first that the request really comes from that person: until they have set it up again, whoever has their password can set it up with a phone of their own. They have 72 hours for it.

### “The time to set up two-step sign-in for this account is over”

Everyone sets up two-step sign-in within 72 hours of getting an account. After that the password alone signs nobody in. A superadmin makes a link for a new password (**Admin → People → Change → Make a link for a new password**); from its use there are 72 hours again. If no superadmin can sign in: `dc exec web a11yblick admin reset-password --email …`.

### “The password of … no longer works: 20 wrong codes”

Somebody typed that person’s right password with a wrong code 20 times in 30 days. The password is known to somebody else. Nobody got in with it: the code was never right. Tell the person, by telephone or face to face, make a link for a new password as above, and tell them to change that password wherever else they use it.

### After a restore: “ENDED PASSWORDS”

The restore names people whose password had been ended since the backup, because somebody typed it with 20 wrong codes. It stays ended: make each a link for a new password as above. A phone connected since the backup, and wrong codes counted since, are carried over by themselves.

### Someone got an email about their own account

There are six: the account was made with an invitation; it was signed in to from a new network; an authenticator app, a password or backup codes were set for it; or somebody typed its right password and gave no right code. In the last case nobody got in, and the password is known to somebody: it has to be changed, wherever else it is used too.

Ask whether it was them: a phone, a home connection or a trip has a network address of its own. If it was not, they change their password at once under **Your account**, which signs out everyone else in that account. If they cannot, disable the account (**Admin → People**). Then read **Admin → Audit log** for what was done in their name since that sign-in. The message never has a link in it; one that has is a false one.

### A code is refused that the app has just shown

A code works once: wait for the next. If each one is refused, the phone's or the server's clock is wrong. The phone should set its time by itself; on the server, `timedatectl` should say "System clock synchronized: yes".

### An account may be compromised

**Admin → People → Revoke**, in the person's row: their sessions end at once and they cannot sign in until the access is restored there. An admin can do this for editors and auditors, a superadmin for anyone else. The **Audit log** shows everything it did and from which address.

## Voicecap readings are old or missing

Only on an instance with `A11YBLICK_VOICECAP_URL` set. `dc logs web | grep voicecap` says when reports were last read (`voicecap-read`, with any that failed) and why the list could not be had (`voicecap-not-read`). The last reading stays on screen with its date, and no score depends on it. The web app asks when it starts and every six hours, so restarting it asks at once.
