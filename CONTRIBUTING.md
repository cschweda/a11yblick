# Contributing to a11yblick

Thanks for your interest. a11yblick is in its design phase; the plan is in [docs/design.md](docs/design.md).

## Before you start

- Read [AGENTS.md](AGENTS.md). Its rules apply to people as much as to AI agents, especially: only WCAG 2.1 A/AA moves the score, and scores never change silently.
- For anything larger than a small fix, open an issue first so we can agree on the approach.

## Setup

```bash
nvm use            # Node 24
corepack enable    # pnpm
pnpm install
pnpm test
```

(Commands will work once Phase 1 lands.)

## Pull requests

- One topic per PR.
- Tests for new behavior. Changes to scoring or detection need a **trap page** (a small HTML page with a designed answer) proving the new behavior, with its "done right" twin, or a **recorded page** with a verified verdict.
- If scoring output changes, say why in the PR and re-bless the score ledger with a written reason.
- UI changes must pass a11yblick's own scan in dark and light mode, and work by keyboard.
- Update `CHANGELOG.md` under "Unreleased."

## Reporting accuracy problems

A false positive or a missed failure is a bug in a11yblick, not in your site. Please open an issue with:

- the URL (or a minimal HTML reproduction),
- what a11yblick reported,
- what you believe is correct and why (cite the WCAG success criterion).

Confirmed reports become trap pages or recorded pages so the mistake can't come back.

## Security

Don't report vulnerabilities in public issues. See [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the MIT License.
