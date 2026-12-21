# The landing site (a11yblick.com)

The public site is separate from the app. It is seven static pages in `apps/site`, built by one Node script with no packages to install, and hosted on Netlify. The app itself is never hosted there: it runs on your own server ([install.md](install.md)).

| Address | What | Where |
|---|---|---|
| `a11yblick.com` | Landing page, "Can I trust this?", "Technical details", "Security", "What's new", the scanner's page | Netlify, from `apps/site` |
| `app.<your domain>` | Your private instance | Your server |

## Build it on your machine

```bash
node apps/site/src/build.ts            # writes apps/site/dist
cd apps/site/dist && python3 -m http.server 4810 --bind 127.0.0.1
```

Nothing on the pages is typed twice:

- The numbers come from `rule-map/proof.json`, which `pnpm gates` writes.
- "Sample reports" is `apps/site/src/samples.json` and a CSV, written by `node scripts/site-samples.ts` from a real scan of the demo site.
- "What's new" is `CHANGELOG.md`.
- "Security" is `security/audits.json`, which the README and the app's Security page are also written from.
- The screenshots are the ones in `.github/assets/screens/`, which the README also uses.
- The port named in the install steps comes from `a11yblick.config.ts`.

## Put it on Netlify (once)

`netlify.toml` at the top of the repository holds every setting, so there is nothing to fill in on Netlify's forms.

1. In Netlify: **Add new site → Import an existing project → GitHub**, and choose the `a11yblick` repository.
2. Leave the build settings as Netlify shows them (it reads them from `netlify.toml`: base directory `apps/site`, command `node src/build.ts`, publish directory `apps/site/dist`). Choose the branch to deploy: `main`.
3. Deploy. The first build takes under a minute.
4. **Domain management → Add a domain →** `a11yblick.com`. Netlify shows the DNS records to add; at the DNS provider that is an `ALIAS` (or `ANAME`) record for `a11yblick.com` pointing to the site's `…netlify.app` name, and a `CNAME` for `www`. Netlify then issues the certificate by itself.

Node's version comes from `.nvmrc`.

## What causes a build

Only a commit on the deployed branch that changes something the site is made from: `apps/site`, `CHANGELOG.md`, `rule-map/proof.json`, `security/audits.json`, `a11yblick.config.ts`, `.github/assets` or `netlify.toml`. Every other commit is skipped (the `ignore` line in `netlify.toml`), so work on the app does not rebuild the site.

Pull requests get a Deploy Preview under the same rule.

## The scanner's page

The scanner's user agent carries the address `https://a11yblick.com/scanner` (`scanning.userAgentUrl` in `a11yblick.config.ts`). That page tells a site owner what visited them and how to slow it down or keep it out, so it has to stay at that address.
