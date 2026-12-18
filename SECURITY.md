# Security policy

a11yblick is self-hosted software: every organization runs its own private instance. Reports about the code are welcome, and so are reports about the project's own instance at https://app.a11yblick.com.

## Reporting a vulnerability

Please report privately, not in a public issue or pull request:

- **GitHub private vulnerability reporting:** https://github.com/cschweda/a11yblick/security/advisories/new

Include what you found, how to reproduce it, and what it would let an attacker do.

Please do not:

- run denial-of-service, load, or volumetric tests against a11yblick.com, check.a11yblick.com, or app.a11yblick.com;
- use an a11yblick instance to scan sites you don't own or manage;
- access, change, or delete data that isn't yours.

## Areas of particular interest

- **Server-side request forgery (SSRF):** the scanner loads arbitrary URLs in a real browser behind an egress proxy. Any way to make it reach private, loopback, link-local, or cloud-metadata addresses — directly, by redirect, through a subresource or WebSocket, or by DNS rebinding — is in scope.
- **The scanning browser:** it runs JavaScript from the sites it scans. Any way for a scanned page to escape the Chromium sandbox or the worker container, or to reach the host, the database, other sites' data, or stored secrets.
- **Stored site credentials:** form-login recipes, session state, and cookies are encrypted at rest. Any way to read them back.
- **Authentication and authorization:** any way to use an instance without an account, create an account without an invitation, bypass 2FA or login rate limits, or see or change a site you aren't assigned to.
- **The public single-page check (check.a11yblick.com, after v1):** any way to make it scan more than one page, reach internal addresses, get around its rate limits, retrieve someone else's result, or use it to load a target site heavily.
- **Exports and fix packs:** any way to get unredacted personal data into an export.
- **Deploy hooks and API tokens.**

## Supported versions

Until v1.0, only the latest commit on `main` is supported.

## Response

You'll get an acknowledgement within 7 days. Fixes for confirmed issues are released as soon as practical and credited in `CHANGELOG.md` unless you'd rather not be named.
