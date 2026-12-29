import config from "../../../a11yblick.config.ts";
import { claimElsewhere, keepElsewhere } from "@a11yblick/db";
import { LIMITS, scanPage } from "@a11yblick/scan-core";
import type { ScanOptions } from "@a11yblick/scan-core";
import { readRobots, refusal, rulesFor } from "./crawl.ts";
import { noSite } from "./spot-check.ts";
import type { SpotOptions } from "./spot-check.ts";

// Content that was published on another service, tested at its own address
// (design §10.9): one item, in a browser of its own, with the service's
// robots.txt obeyed. What is found is kept with the item, and with nothing else.

/** Test the next item that is due. Resolves to its address, or to null when none is. */
export async function testElsewhere(options: SpotOptions): Promise<string | null> {
  const { db } = options;
  const item = claimElsewhere(db);
  if (!item) return null;
  options.log({ event: "elsewhere", id: item.id, url: item.url });
  try {
    const rules = noSite(item.url);
    const robots = await readRobots(rules, { ...options.net, signal: AbortSignal.timeout(config.crawl.robotsBudgetSpotMs) }, []);
    const refused = refusal(item.url, rulesFor(rules, robots));
    if (refused) throw new Error(refused);
    const usual = options.scan?.limits ?? LIMITS;
    const pageOptions: ScanOptions = { ...options.scan, limits: { ...usual, pageMs: Math.min(usual.pageMs ?? Infinity, config.crawl.spotPageMs) }, ruleMap: options.map, trust: options.trust, scopeHosts: [new URL(item.url).hostname] };
    const page = await options.browsers.use((browser) => scanPage(browser, item.url, pageOptions));
    keepElsewhere(db, item, { page });
  } catch (error) {
    keepElsewhere(db, item, { error: error instanceof Error ? error.message.split("\n")[0]! : String(error) });
  }
  return item.url;
}
