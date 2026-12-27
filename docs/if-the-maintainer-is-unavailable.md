# If the maintainer is unavailable

One page for someone who has been asked to look after an a11yblick instance and does not know how it is built. You need to be able to sign in to the server over SSH. You do not need to read any code.

## What it is

A website that scans other websites for accessibility problems and keeps a score for each. It runs on one server, in four Docker containers (the app, the scanner, a proxy the scanner uses to reach the internet, and, on some installs, Caddy for HTTPS). Its data is two database files in Docker volumes. There is nothing else: no cloud services, no keys, no outside accounts.

## If you do nothing

It keeps running. It restarts itself after a crash or a reboot, scans on its schedules, and prunes its own old data. It does **not** update itself. The certificate renews by itself (Caddy), or through the server's own tooling (Nginx on Forge).

What eventually needs a person: the server's own operating-system updates, a full disk, and a site whose firewall starts blocking the scanner.

## The four commands

Run them on the server, in the `a11yblick` folder (usually `~/a11yblick`). Where it says `dc`, type `docker compose --project-directory deploy -f deploy/docker-compose.nginx.yml` if the server also runs Nginx, or `docker compose --project-directory deploy -f deploy/docker-compose.yml` if not. (`grep A11YBLICK_COMPOSE deploy/.env` tells you which.)

| To | Run |
|---|---|
| See whether anything is wrong, and what to do | `dc exec web a11yblick doctor` |
| See every site's score and scans | `dc exec web a11yblick status` |
| Start everything | `dc up -d` |
| Take a backup now (one is taken every night by itself) | `dc exec web a11yblick backup --nightly` |

`doctor` changes nothing and is always safe to run. Read what it prints: each problem comes with the command that fixes it.

## If people say it is down

1. `dc ps`: are `web`, `worker` and `egress-proxy` "running"? If not: `dc up -d`.
2. `curl -s http://127.0.0.1:5150/health` should print a line that begins `{"status":"ok"`. If it does and the site still does not load in a browser, the app is fine: look at the certificate, DNS and the firewall (ports 80 and 443).
3. `dc exec web a11yblick doctor`.
4. [runbook.md](runbook.md) lists every symptom with what to do.

## What not to do

- Do not delete Docker volumes (`docker volume rm`, `docker compose down -v`, `docker system prune --volumes`). The data is in them.
- Do not start the worker by hand with different options to "get it going". It is meant to refuse when its safety measures are off.
- Do not update (`./rebuild.sh`) just to fix a problem, unless the maintainer's notes or the project's release notes say that update fixes it.

## If you must update

`./rebuild.sh`. It takes a backup first and goes back by itself if the new version does not start. [operations.md](operations.md) has the rest.

## If the server is lost

A new server, [install.md](install.md), then restore the newest pair of backup files ([operations.md](operations.md), sections 3 and 9). This only works if an off-site copy is set up, or the hosting provider keeps backups of the whole server. The off-site copy can be opened only with its encryption key, which the maintainer keeps outside the server. Check both today:

```bash
dc exec web a11yblick doctor | grep backup
```

and ask where the off-server copies go, or whether the provider's backups are on. If the answer is "nowhere", set that up before anything else ([operations.md](operations.md), section 2).

## Who to ask

- The project: https://github.com/cschweda/a11yblick (issues, release notes, these documents).
- This instance's own notes: fill in below when you set it up.

| | |
|---|---|
| Server (provider, name, address) | |
| Who has SSH access | |
| Where backups are copied | |
| Who has the off-site copy's encryption key, and where | |
| Who to ask to allow the scanner through each site's firewall | |
| Who are the app's admins | |
