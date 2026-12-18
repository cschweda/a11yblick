import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { agent, harPage, installAgent, labelSet, loadRuleMap, render, scanPages, scoreSet } from "@a11yblick/scan-core";
import type { PageResult } from "@a11yblick/scan-core";
import { pageSummary, setSummary } from "./summary.ts";

const HELP = `a11yblick: automated WCAG 2.1 A/AA checks with Alfa and axe-core, reconciled

Usage
  a11yblick scan <url...>            scan live pages
  a11yblick scan --har <file>...     scan recorded pages offline (repeat --har)
  a11yblick record <url...>          record pages to HAR files for later scans

Options
  --out <dir>               where results or recordings go
                            (default: scan-output, or recordings for record)
  --content-selector <css>  the editorial content area, for content/code labels
  --concurrency <n>         pages scanned at once (default 3)
  --quiet                   print nothing but errors
  --help
`;

/** A file name for a URL: host and path, nothing else. */
export function slug(url: string): string {
  const u = new URL(url);
  const path = `${u.hostname}${u.pathname}${u.search}`.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return path.slice(0, 120) || "page";
}

async function scan(urls: string[], hars: string[], flags: Flags): Promise<number> {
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
  const browser = await chromium.launch();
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
  const out = resolve(flags.out ?? "recordings");
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  let failed = 0;
  try {
    for (const url of urls) {
      const file = `${out}/${slug(url)}.har`;
      const { context, page, facts } = await render(browser, url, { recordHar: file });
      try {
        if (facts.error) throw new Error(`${facts.error.kind}: ${facts.error.message}`);
        // Same wait the scanner uses, then let late requests finish, so the
        // recording holds everything a replay will ask for.
        await installAgent(page);
        await agent(page, "stabilize", 500, 5000);
        await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
        if (!flags.quiet) console.log(`recorded ${url}\n  HTTP ${facts.httpStatus} -> ${file}`);
      } catch (error) {
        failed++;
        console.error(`could not record ${url}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        await context.close(); // the HAR is written when the context closes
      }
    }
  } finally {
    await browser.close();
  }
  return failed ? 1 : 0;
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
    },
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    process.stdout.write(HELP);
    return values.help ? 0 : 2;
  }
  const concurrency = Number(values.concurrency ?? 3);
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive whole number");
  const flags: Flags = { concurrency, quiet: values.quiet ?? false };
  if (values.out) flags.out = values.out;
  if (values["content-selector"]) flags.contentSelector = values["content-selector"];

  for (const url of rest) new URL(url); // fail early on a typo
  if (command === "scan") return scan(rest, values.har ?? [], flags);
  if (command === "record") return record(rest, flags);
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
