import config from "../../../a11yblick.config.ts";
import { claimElsewhere, keepElsewhere, saveContentPicture } from "@a11yblick/db";
import { LIMITS, scanPage } from "@a11yblick/scan-core";
import type { ScanOptions } from "@a11yblick/scan-core";
import { readRobots, refusal, rulesFor } from "./crawl.ts";
import { noSite } from "./spot-check.ts";
import type { SpotOptions } from "./spot-check.ts";

// Content that was published on another service, tested at its own address
// (design §10.9): one item, in a browser of its own, with the service's
// robots.txt obeyed. Its picture is taken before the test, which may never end. Of an item that is only linked, or that its supplier's own page has inside it, such as a video, only the title and the picture are taken. What is found is kept with the item, and with nothing else.

/** Test the next item that is due. Resolves to its address, or to null when none is. */
export async function testElsewhere(options: SpotOptions & { shots?: string }): Promise<string | null> {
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
    const keep = (jpeg: Buffer) => {
      try {
        if (options.shots) saveContentPicture(db, options.shots, item.id, jpeg);
      } catch (error) {
        // A full disk costs the picture, not the test.
        options.log({ event: "content-picture-not-kept", id: item.id, reason: error instanceof Error ? error.message : String(error) });
      }
    };
    const pageOptions: ScanOptions = { onTop: { height: config.elsewhere.picture.heightPx, keep, only: !item.test }, ...options.scan, limits: { ...usual, pageMs: config.elsewhere.pageMs }, ruleMap: options.map, trust: options.trust, scopeHosts: [new URL(item.url).hostname] };
    const page = await options.browsers.use((browser) => scanPage(browser, item.url, pageOptions));
    keepElsewhere(db, item, { page });
  } catch (error) {
    keepElsewhere(db, item, { error: error instanceof Error ? error.message.split("\n")[0]! : String(error) });
  }
  return item.url;
}
