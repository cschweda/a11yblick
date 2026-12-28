import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { checkTooWide } from "./answers.ts";
import type { TooWide } from "./answers.ts";
import { agent } from "./render.ts";

// Reflow (design §5.17). WCAG 1.4.10 asks that a page can be read in a window
// 320 pixels wide, which is what a wide window shows when it is enlarged to
// 400%, without scrolling sideways as well as down. Neither Alfa, axe-core nor
// IBM's engine tests it. Here the page is narrowed to that width, and each
// element that is still wider is put to a person: a data table, a map or a
// diagram may be, and no program can say whether one is.

const { width, stillMs, looks, maxAsked } = config.scanning.reflow;

/** What a person is asked about. It leaves the page at that width, so nothing that reads it at another may come after. */
export async function lookForTooWide(page: Page, contentSelector: string): Promise<(TooWide & { evidence: string })[]> {
  try {
    await page.setViewportSize({ width, height: config.scanning.viewport.height });
    // A script may lay the page out again: until two looks in a row give the same.
    let before = "";
    for (let i = 0; i < looks; i++) {
      await page.waitForTimeout(stillMs);
      const now = await page.evaluate(() => `${document.documentElement.scrollWidth} ${document.documentElement.scrollHeight}`);
      if (now === before) break;
      before = now;
    }
    // `scroll`: the rest can be reached; `cut`: it cannot. A pass for one is none for the other.
    return checkTooWide(await agent(page, "tooWide", maxAsked, contentSelector), maxAsked).map((one) => ({ ...one, evidence: one.cut ? "cut" : "scroll" }));
  } catch {
    // Nobody knows whether anything is: the page as a whole is asked about, and a pass covers this visit alone.
    return [{ at: { path: "/html[1]", snippet: { t: "html", a: [], c: [] }, landmark: "none", inContent: null }, right: null, cut: false, evidence: randomUUID().replaceAll("-", "") }];
  }
}
