import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Browser } from "playwright";
import type { PageResult } from "@a11yblick/scan-core";
import { copyNow, fetchOffsite, listOffsite, nightlyFolder, offsitePlace, openDb, takeNightly, takeWorkerPlace } from "@a11yblick/db";
import { dummyModule } from "@a11yblick/module-api";
import config from "../../../a11yblick.config.ts";
import { backup, createAdmin, defaultDb, doctor, doctorText, notesCsv, restore, passwordLink, status, twoStepOff } from "./ops.ts";
import { pageSummary, setSummary } from "./summary.ts";

// The engines and the browser take longer to load than most commands take to
// run, so what needs them (scan-core, ci.ts, scan-site.ts, Playwright) is
// loaded by the commands that scan, first thing, and by no other.

const HELP = `a11yblick: automated WCAG 2.1 A/AA checks with Alfa and axe-core, reconciled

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
`;

/** A file name for a URL: host and path, nothing else. */
export function slug(url: string): string {
  const u = new URL(url);
  const path = `${u.hostname}${u.pathname}${u.search}`.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return path.slice(0, 120) || "page";
}

async function scan(urls: string[], hars: string[], flags: Flags): Promise<number> {
  const { harPage, labelSet, loadRuleMap, scanPages, scoreSet } = await import("@a11yblick/scan-core");
  const out = resolve(flags.out ?? "scan-output");
  mkdirSync(out, { recursive: true });
  const harFor: Record<string, string> = {};
  for (const har of hars) {
    const { url } = harPage(har);
    harFor[url] = resolve(har);
    urls.push(url);
  }
  if (urls.length === 0) {
    process.stderr.write(HELP);
    return 2;
  }

  const map = loadRuleMap();
  const browser = await launchBrowser();
  let pages: PageResult[];
  try {
    pages = await scanPages(browser, urls, {
      concurrency: flags.concurrency,
      hars: harFor,
      ...(flags.contentSelector ? { contentSelector: flags.contentSelector } : {}),
    });
  } finally {
    await browser.close();
  }
  labelSet(pages, map);
  const set = scoreSet(pages, map);

  const names = new Map<string, number>();
  for (const page of pages) {
    const base = slug(page.url);
    const n = (names.get(base) ?? 0) + 1;
    names.set(base, n);
    const file = `${out}/${n === 1 ? base : `${base}-${n}`}.json`;
    writeFileSync(file, JSON.stringify(page, null, 2) + "\n");
    if (!flags.quiet) console.log(`${pageSummary(page)}\n  results: ${file}\n`);
  }
  writeFileSync(`${out}/summary.json`, JSON.stringify({ score: set, pages: pages.map((p) => ({ url: p.url, status: p.status, score: p.score?.score ?? null })) }, null, 2) + "\n");
  if (!flags.quiet && pages.length > 1) console.log(setSummary(set));
  // A page that could not be scanned is not a failure of the command.
  return 0;
}

async function record(urls: string[], flags: Flags): Promise<number> {
  if (urls.length === 0) {
    process.stderr.write(HELP);
    return 2;
  }
  const { recordPage } = await import("@a11yblick/scan-core");
  const out = resolve(flags.out ?? "recordings");
  mkdirSync(out, { recursive: true });
  const browser = await launchBrowser();
  let failed = 0;
  try {
    for (const url of urls) {
      const file = `${out}/${slug(url)}.har`;
      try {
        // The scanner's own wait (API calls, lazy content, delayed timers),
        // so the recording holds everything a replay will ask for.
        const recorded = await recordPage(browser, url, file);
        if (!flags.quiet) console.log(`recorded ${url}\n  HTTP ${recorded.httpStatus} -> ${file}`);
      } catch (error) {
        failed++;
        console.error(`could not record ${url}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    await browser.close();
  }
  return failed ? 1 : 0;
}

async function site(urls: string[], values: { sitemap?: string; base?: string; name?: string; max?: string; db?: string; module?: string[]; local?: boolean; "content-selector"?: string; quiet?: boolean }): Promise<number> {
  if (!values.sitemap && urls.length === 0) {
    process.stderr.write(HELP);
    return 2;
  }
  const { scanSite, siteSummary } = await import("./scan-site.ts");
  const baseUrl = values.base ?? (values.sitemap ? new URL(values.sitemap).origin + "/" : new URL(urls[0]!).origin + "/");
  const max = values.max === undefined ? undefined : Number(values.max);
  if (max !== undefined && (!Number.isInteger(max) || max < 1)) throw new Error("--max must be a positive whole number");
  const modules = (values.module ?? []).map((id) => {
    if (id !== "dummy") throw new Error(`unknown module "${id}" (only "dummy" exists)`);
    return dummyModule;
  });
  const file = resolve(values.db ?? "a11yblick.db");
  // This command scans without the queue. A database that a worker holds has one, with a limit that this would get round.
  const place = takeWorkerPlace(file);
  if (!place) throw new Error("a scanner is at work on this database: ask for the scan in the app, where it takes its place in the queue");
  const db = openDb(file);
  const browser = await launchBrowser();
  try {
    const result = await scanSite(db, browser, {
      baseUrl,
      ...(values.name ? { name: values.name } : {}),
      ...(values.sitemap ? { sitemap: values.sitemap } : { urls }),
      ...(max !== undefined ? { max } : {}),
      ...(values["content-selector"] ? { contentSelector: values["content-selector"] } : {}),
      ...(modules.length ? { modules } : {}),
      ...(values.local ? { allowPrivateHosts: true } : {}),
      onPage: (page, stored, index, total) => {
        if (values.quiet) return;
        const score = page.status === "scanned" ? (page.score?.score === null || page.score === null ? "—" : page.score.score.toFixed(1)) : page.status;
        console.log(`${String(index + 1).padStart(String(total).length)}/${total}  ${score.padStart(5)}  ${page.url}${stored.fixed ? `  (${stored.fixed} fixed)` : ""}${stored.opened ? `  (${stored.opened} new)` : ""}`);
      },
    });
    if (!values.quiet) console.log(`\n${siteSummary(db, result)}\n  database: ${resolve(values.db ?? "a11yblick.db")}`);
  } finally {
    await browser.close();
    db.close();
    place.leave();
  }
  return 0;
}

/**
 * Chromium with its own sandbox around the pages it opens, where the machine
 * allows it. Many hosted CI runners do not; there the runner is what is
 * thrown away afterwards, and the log says so.
 */
async function launchBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright");
  try {
    return await chromium.launch({ chromiumSandbox: true });
  } catch {
    const browser = await chromium.launch({ chromiumSandbox: false });
    console.error("note: this machine does not allow Chromium's sandbox; the pages are opened without it.");
    return browser;
  }
}

const CI_EXIT = { clear: 0, "new-failures": 1, undecided: 3 } as const;

async function compareSites(values: { preview?: string; live?: string; page?: string[]; sitemap?: string; max?: string; out?: string; quiet?: boolean; local?: boolean }, concurrency: number | undefined): Promise<number> {
  const { loadRuleMap } = await import("@a11yblick/scan-core");
  const { ci, markdown } = await import("./ci.ts");
  if (!values.preview || !values.live) throw new Error("ci needs --preview <url> and --live <url>");
  const max = values.max === undefined ? undefined : Number(values.max);
  if (max !== undefined && (!Number.isInteger(max) || max < 1)) throw new Error("--max must be a positive whole number");
  for (const path of values.page ?? []) if (!path.startsWith("/")) throw new Error(`--page takes a path that begins with "/", not "${path}"`);
  const browser = await launchBrowser();
  try {
    const result = await ci(browser, {
      preview: values.preview,
      live: values.live,
      ...(values.page ? { paths: values.page } : {}),
      ...(values.sitemap ? { sitemap: values.sitemap } : {}),
      ...(max ? { max } : {}),
      ...(concurrency ? { concurrency } : {}),
      ...(values.out ? { out: values.out } : {}),
      ...(values.local ? { local: true } : {}),
      ...(values.quiet ? {} : { log: (line: string) => console.log(line) }),
    });
    if (!values.quiet) console.log("\n" + markdown(result, loadRuleMap()));
    return CI_EXIT[result.verdict];
  } finally {
    await browser.close();
  }
}

interface Flags {
  out?: string;
  contentSelector?: string;
  concurrency: number;
  quiet: boolean;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      har: { type: "string", multiple: true },
      out: { type: "string" },
      "content-selector": { type: "string" },
      concurrency: { type: "string" },
      quiet: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
      sitemap: { type: "string" },
      base: { type: "string" },
      name: { type: "string" },
      max: { type: "string" },
      db: { type: "string" },
      module: { type: "string", multiple: true },
      local: { type: "boolean", default: false },
      to: { type: "string" },
      keep: { type: "string" },
      email: { type: "string" },
      from: { type: "string" },
      preview: { type: "string" },
      live: { type: "string" },
      page: { type: "string", multiple: true },
      "accounts-from": { type: "string" },
      backups: { type: "string" },
      force: { type: "boolean", default: false },
      nightly: { type: "boolean", default: false },
      offsite: { type: "boolean", default: false },
    },
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    process.stdout.write(HELP);
    return values.help ? 0 : 2;
  }
  if (command === "status") {
    process.stdout.write(status({ db: values.db ?? defaultDb() }) + "\n");
    return 0;
  }
  if (command === "offsite") {
    const place = offsitePlace(process.env);
    if (!place) throw new Error("no second place is set up: ./deploy/offsite.sh does it (docs/operations.md, section 2)");
    if (rest[0] === "list") {
      const copies = await listOffsite(place);
      for (const c of copies) process.stdout.write(`${c.file}  ${c.at.toISOString()}  ${(c.bytes / 1048576).toFixed(1)} MB${c.accountsFile ? "" : "  WITHOUT accounts"}\n`);
      if (!copies.length) process.stdout.write("There is no copy there.\n");
      return 0;
    }
    if (rest[0] !== "get" || !values.to) throw new Error("usage: a11yblick offsite list, or a11yblick offsite get --to <dir> [--from <name>]");
    const got = await fetchOffsite({ place, to: values.to, file: values.from });
    process.stdout.write(`${got.file}\n${got.accountsFile ?? "WITHOUT accounts: none were sent with this copy"}\nTo put it back: stop the app, then a11yblick restore --from ${got.file}\n`);
    return 0;
  }
  if (command === "backup" && values.offsite) {
    const place = offsitePlace(process.env);
    if (!place) throw new Error("no second place is set up: ./deploy/offsite.sh does it (docs/operations.md, section 2)");
    const sent = await copyNow({ db: values.db ?? defaultDb(), accounts: process.env.A11YBLICK_ACCOUNTS_DB, backups: process.env.A11YBLICK_BACKUPS?.trim() || config.paths.container.backups, place });
    process.stdout.write(`${sent.file} was sent, encrypted, and read back: ${(sent.bytes / 1048576).toFixed(1)} MB${sent.accountsFile ? ", with accounts" : ", WITHOUT accounts"}. ${sent.kept} kept there.\n`);
    return 0;
  }
  if (command === "backup" && values.nightly) {
    const folder = nightlyFolder(process.env.A11YBLICK_BACKUPS?.trim() || config.paths.container.backups);
    const made = await takeNightly({ db: values.db ?? defaultDb(), accounts: process.env.A11YBLICK_ACCOUNTS_DB, to: folder });
    process.stdout.write(`${join(folder, made.file)}\n`);
    return 0;
  }
  if (command === "backup") {
    if (!values.to) throw new Error("backup needs --to <dir>");
    const file = await backup({ db: values.db ?? defaultDb(), to: values.to, accounts: process.env.A11YBLICK_ACCOUNTS_DB, ...(values.keep ? { keep: Number(values.keep) } : {}) });
    process.stdout.write(`${file}\n`);
    return 0;
  }
  if (command === "restore") {
    if (!values.from) throw new Error("restore needs --from <backup file>. `a11yblick doctor` names the newest one.");
    for (const line of await restore({ db: values.db ?? defaultDb(), from: values.from, accounts: process.env.A11YBLICK_ACCOUNTS_DB, accountsFrom: values["accounts-from"], force: values.force ?? false })) process.stdout.write(`${line}\n`);
    return 0;
  }
  if (command === "doctor") {
    const findings = doctor({ db: values.db ?? defaultDb(), accounts: process.env.A11YBLICK_ACCOUNTS_DB, backups: values.backups ?? process.env.A11YBLICK_BACKUPS ?? (process.env.A11YBLICK_ACCOUNTS_DB ? "/backups" : undefined) });
    process.stdout.write(doctorText(findings) + "\n");
    return findings.some((f) => !f.ok) ? 1 : 0;
  }
  if (command === "notes") {
    const accounts = process.env.A11YBLICK_ACCOUNTS_DB;
    if (!accounts) throw new Error("A11YBLICK_ACCOUNTS_DB is not set: run this inside the web container (docker compose exec -T web a11yblick notes)");
    // On a screen, nothing a terminal would obey: the file could have been changed from outside the app.
    const shown = (line: string) => (process.stdout.isTTY ? line.replace(/[\p{Cc}\p{Cf}]/gu, (c) => ("\t\r\n".includes(c) ? c : "")) : line);
    for (const line of notesCsv(accounts)) process.stdout.write(shown(line));
    return 0;
  }
  if (command === "admin") {
    const usable = (rest[0] === "create" && values.email && values.name) || ((rest[0] === "two-step-off" || rest[0] === "reset-password") && values.email);
    if (!usable) throw new Error('usage: a11yblick admin create --email <address> --name "<name>", or a11yblick admin reset-password | two-step-off --email <address>');
    const accounts = process.env.A11YBLICK_ACCOUNTS_DB;
    if (!accounts) throw new Error(`A11YBLICK_ACCOUNTS_DB is not set: run this inside the web container (docker compose exec web a11yblick admin ${rest[0]} …)`);
    if (rest[0] === "reset-password") {
      process.stdout.write(`${passwordLink({ accounts, email: values.email! })}\n`);
      return 0;
    }
    if (rest[0] === "two-step-off") {
      process.stdout.write(`${twoStepOff({ accounts, email: values.email! })}\n`);
      return 0;
    }
    const made = await createAdmin({ accounts, email: values.email!, name: values.name! });
    process.stdout.write(`Admin account made for ${made.email}.\nPassword (shown once; change it after signing in): ${made.password}\n`);
    return 0;
  }
  const concurrency = Number(values.concurrency ?? 3);
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive whole number");
  if (command === "ci") return compareSites(values, values.concurrency ? concurrency : undefined);
  const flags: Flags = { concurrency, quiet: values.quiet ?? false };
  if (values.out) flags.out = values.out;
  if (values["content-selector"]) flags.contentSelector = values["content-selector"];

  for (const url of rest) new URL(url); // fail early on a typo
  if (command === "scan") return scan(rest, values.har ?? [], flags);
  if (command === "record") return record(rest, flags);
  if (command === "scan-site") return site(rest, values);
  process.stderr.write(`unknown command "${command}"\n\n${HELP}`);
  return 2;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
