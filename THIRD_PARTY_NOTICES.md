# Third-Party Notices

a11yblick itself is licensed under the MIT License (see `LICENSE`). It depends on the following major third-party projects, each under its own license. These projects are used as unmodified dependencies installed from their package registries, not copied into this repository.

| Project | Used for | License | Source |
|---|---|---|---|
| Alfa | Accessibility rule engine | MIT | https://github.com/Siteimprove/alfa |
| axe-core | Accessibility rule engine | Mozilla Public License 2.0 | https://github.com/dequelabs/axe-core |
| Playwright | Browser automation | Apache License 2.0 | https://github.com/microsoft/playwright |
| Chromium | Rendering pages for scans (downloaded by Playwright) | BSD-3-Clause and others | https://www.chromium.org |
| Tesseract, as `tesseract.js-core` | Reading text in images, to compare it with the page | Apache License 2.0 | https://github.com/naptha/tesseract.js-core |
| `@tesseract.js-data/eng` | The letter shapes the text reader compares with | MIT (package) | https://github.com/naptha/tessdata |
| Nuxt | Web framework | MIT | https://github.com/nuxt/nuxt |
| Nuxt UI | UI components | MIT | https://github.com/nuxt/ui |
| Inter | Typeface (self-hosted) | SIL Open Font License 1.1 | https://github.com/rsms/inter |

## Files included in this repository

| File | From | License | Changes |
|---|---|---|---|
| `deploy/docker/seccomp-chromium.json` | Playwright's seccomp profile for running Chromium in Docker (v1.66.0), itself Docker's default profile plus user namespaces | Apache License 2.0 | `chroot` allowed without the chroot capability; `io_uring_setup`, `io_uring_enter` and `io_uring_register` removed |
| `packages/db/wordlists/common-passwords.txt` | The entries of 12 characters or more from the "100k most used passwords" list published by the UK National Cyber Security Centre with Have I Been Pwned, taken from the SecLists collection | MIT (SecLists) | lower-cased, sorted, shorter entries dropped |

## Planned optional module

| Project | Used for | License | Source |
|---|---|---|---|
| veraPDF | PDF/UA validation (Documents module) | GPL v3+ / MPL 2.0 dual license | https://github.com/veraPDF |

veraPDF will run as a separate service (its official Docker image) that a11yblick calls over HTTP. It is not linked into or distributed with a11yblick's code.

## Notes

- **axe-core (MPL 2.0)** is a file-level copyleft license. a11yblick uses axe-core unmodified. If any axe-core source file is ever modified, the modified files must be made available under MPL 2.0.
- License information above is a summary for convenience. The license files shipped with each dependency are authoritative.
- A complete, generated list of all dependency licenses will be added once the project has a lockfile.

## Trademarks

Siteimprove is a trademark of Siteimprove A/S. Deque, axe, and axe-core are trademarks of Deque Systems, Inc. a11yblick is not affiliated with, sponsored by, or endorsed by either company.
