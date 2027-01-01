import type { ElementHandle, Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { keep } from "./focus.ts";
import { raster } from "./png.ts";
import type { Box } from "./focus.ts";
import type { UnreadPicture } from "./types.ts";

// A picture of each large image that could not be read (design §5.12), for
// the person who is asked about it: the page's own picture stops some way
// down, and most of these images are further. With what is around it, below
// most of all, where a card has its text. Evidence, never a result. Form
// values, email addresses and phone numbers are painted over here (rule 9).

const { besidePx, belowPx, maxWidthPx, maxHeightPx, budgetMs } = config.scanning.imageText.picture;

/** `privateNow` says where the screen shows what may not be kept; `fromLeft` keeps the page at its left edge, and the picture is as wide as the window. Scrolls the page. Never throws: an image that cannot be shown so is left out. */
export async function pictureUnread(page: Page, nodePaths: string[], privateNow: () => Promise<Box[]>, fromLeft = false): Promise<UnreadPicture[]> {
  const out: UnreadPicture[] = [];
  const until = performance.now() + budgetMs;
  for (const nodePath of new Set(nodePaths)) {
    if (performance.now() > until) break;
    const element = (await page.$(`xpath=${nodePath}`).catch(() => null)) as ElementHandle<Element> | null;
    if (!element) continue;
    try {
      const picture = await one(page, element, privateNow, fromLeft);
      if (picture) out.push({ nodePath, ...picture });
    } catch {
      // Detached, or a picture that could not be taken: the person is asked without one.
    } finally {
      await element.dispose().catch(() => {});
    }
  }
  return out;
}

async function one(page: Page, element: ElementHandle<Element>, privateNow: () => Promise<Box[]>, fromLeft: boolean): Promise<Omit<UnreadPicture, "nodePath"> | null> {
  await element.evaluate((el, { below, fromLeft }) => {
    el.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
    // Under a bar that stays at the top it would be covered: down to the middle, with the text below it still in view.
    const r = el.getBoundingClientRect();
    window.scrollBy({ top: r.top - Math.max(0, (window.innerHeight - r.height - below) / 2), behavior: "instant" });
    // As a visitor meets it, before scrolling sideways.
    if (fromLeft) window.scrollTo({ left: 0, top: window.scrollY, behavior: "instant" });
  }, { below: belowPx, fromLeft });
  const view = page.viewportSize();
  const at = await element.boundingBox();
  if (!view || !at || at.width < 1 || at.height < 1) return null;
  const x = fromLeft ? 0 : Math.max(0, Math.floor(at.x - besidePx));
  const y = Math.max(0, Math.floor(at.y - besidePx));
  const clip = { x, y, width: Math.min(maxWidthPx, Math.ceil(fromLeft ? view.width : Math.min(view.width, at.x + at.width + besidePx) - x)), height: Math.min(maxHeightPx, Math.ceil(Math.min(view.height, at.y + at.height + belowPx) - y)) };
  if (clip.width < 1 || clip.height < 1) return null;
  // Asked before and after: if the private parts moved meanwhile, it cannot be known what the picture holds.
  const was = await privateNow();
  const png = await page.screenshot({ clip, type: "png", animations: "disabled", caret: "hide", timeout: 5000 });
  const is = await privateNow();
  if (JSON.stringify(was) !== JSON.stringify(is)) return null;
  return { width: clip.width, height: clip.height, png: keep(raster(png), is.map((b) => ({ ...b, x: b.x - clip.x, y: b.y - clip.y }))) };
}
