// Score verification, part 3: the passes that rest on a measured contrast,
// measured again (design §15.6).
//
//   node corpus/verification/contrast-passes.ts <items.json> <out.json>
//
// The items are [{ id, url, path, measured }], as an instance holds them; they
// are given, never kept here. Each is found on its live page, opened as the
// scanner opens it, and measured twice: as it is, and faded on purpose in this
// copy (opacity 0.3), which must come out as too faint. One that does not
// shows that the measurement could not have seen a fault there.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { installAgent, measureContrast, render, selectorOf, stabilize } from "@a11yblick/scan-core";
import type { ContrastMeasure } from "@a11yblick/scan-core";

interface Item { id: number; url: string; path: string; measured: string | null }
interface Checked { id: number; url: string; path: string; found: boolean; before: ContrastMeasure | null; now: ContrastMeasure | null; faded: ContrastMeasure | null; error?: string }
const AT_ONCE = 8;
const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("Give the file of items and the file to write.");

const items = JSON.parse(readFileSync(from, "utf8")) as Item[];
const done = existsSync(to) ? (JSON.parse(readFileSync(to, "utf8")) as Checked[]) : [];
const known = new Set(done.map((d) => d.id));
const pages = new Map<string, Item[]>();
for (const item of items) if (!known.has(item.id)) pages.set(item.url, [...(pages.get(item.url) ?? []), item]);
console.log(`${items.length} items, ${done.length} already checked, ${pages.size} pages to open`);

const browser = await chromium.launch();
const queue = [...pages];
let opened = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [url, asked] = next;
    try {
      const { context, page, facts, network } = await render(browser, url);
      try {
        if (facts.error) throw new Error(String(facts.error));
        await installAgent(page);
        await stabilize(page, network);
        for (const item of asked) {
          const selector = selectorOf(item.path);
          const target = [{ nodePath: item.path, selector }];
          const found = (await page.$(selector)) !== null;
          const [now] = found ? await measureContrast(page, target) : [];
          if (found) await page.$eval(selector, (el) => (el as HTMLElement).style.setProperty("opacity", "0.3", "important"));
          const [faded] = found ? await measureContrast(page, target) : [];
          if (found) await page.$eval(selector, (el) => (el as HTMLElement).style.removeProperty("opacity"));
          done.push({ id: item.id, url, path: item.path, found, before: item.measured ? (JSON.parse(item.measured) as ContrastMeasure) : null, now: now ?? null, faded: faded ?? null });
        }
      } finally {
        await context.close();
      }
    } catch (error) {
      for (const item of asked) if (!done.some((d) => d.id === item.id)) done.push({ id: item.id, url, path: item.path, found: false, before: null, now: null, faded: null, error: error instanceof Error ? error.message.split("\n")[0]! : String(error) });
    }
    if (++opened % 50 === 0) {
      writeFileSync(to, JSON.stringify(done));
      console.log(`${opened} of ${pages.size} pages`);
    }
  }
}));
await browser.close();
writeFileSync(to, JSON.stringify(done));

const count = (which: (d: Checked) => boolean) => done.filter(which).length;
console.log(JSON.stringify({
  checked: done.length,
  meets: count((d) => d.now?.meets === true),
  short: count((d) => d.now?.meets === false),
  varied: count((d) => d.now?.meets === true && !d.now.uniform),
  notMeasured: count((d) => d.found && !d.now),
  notFound: count((d) => !d.found),
  pixels: done.reduce((n, d) => n + (d.now?.pixels ?? 0), 0),
  lowest: Math.min(...done.flatMap((d) => (d.now ? [d.now.ratio] : []))),
  fadedOnPurpose: count((d) => d.faded !== null),
  fadedSeen: count((d) => d.faded?.meets === false),
}, null, 2));
