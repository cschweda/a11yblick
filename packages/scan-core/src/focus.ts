import type { ElementHandle, Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { ratioOf } from "./contrast.ts";
import { decodePng, encodePng } from "./png.ts";
import type { FocusEvidence, FocusSeen } from "./types.ts";

// Keyboard focus, seen (design §5.10).
//
// Whether an element shows that it has the keyboard's focus (WCAG 2.4.7) is a
// question no engine answers: each such element goes to Needs review. For
// each one the scanner takes a picture of the place where it sits, gives it
// focus as the keyboard would, takes another, and compares the two.
//
// What comes of it is evidence for the reviewer: the two pictures, and
// whether anything changed. It is never a result, and the score is unchanged
// (AGENTS.md rules 1 and 4). The comparison is of the page as drawn, in
// memory; what is kept has form values, email addresses and phone numbers
// painted over here, where no style sheet of the page can prevent it (rule 9).

const { maxPerPage, budgetMs, settleMs, marginPx, maxWidthPx, maxHeightPx, difference, clearRatio } = config.scanning.focus;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Rgb = [number, number, number];
const GREY: Rgb = [118, 118, 118];

interface Raster {
  width: number;
  height: number;
  rgb: Uint8Array;
}
export function raster(png: Buffer): Raster {
  const pixels = decodePng(png);
  const rgb = new Uint8Array(pixels.width * pixels.height * 3);
  for (let y = 0, i = 0; y < pixels.height; y++) for (let x = 0; x < pixels.width; x++, i += 3) rgb.set(pixels.at(x, y), i);
  return { width: pixels.width, height: pixels.height, rgb };
}
const pixel = (r: Raster, i: number): Rgb => [r.rgb[i * 3]!, r.rgb[i * 3 + 1]!, r.rgb[i * 3 + 2]!];
const differs = (a: Raster, b: Raster, i: number) => Math.max(...[0, 1, 2].map((k) => Math.abs(a.rgb[i * 3 + k]! - b.rgb[i * 3 + k]!))) >= difference;

/**
 * What changed between the pictures. `still` is a second picture from before
 * the focus: where it differs from the first the page moves by itself, and a
 * change there says nothing. `clear` when the pixels that changed by
 * `clearRatio` or more would draw a line one pixel thick around the element.
 */
export function compare(before: Raster, still: Raster, after: Raster, around: number, covered: (x: number, y: number) => boolean): { seen: FocusSeen; pixels: number; strong: number; hidden: boolean } {
  let pixels = 0;
  let strong = 0;
  let open = 0;
  for (let i = 0; i < before.width * before.height; i++) {
    if (!differs(before, after, i) || differs(before, still, i)) continue;
    pixels++;
    if (ratioOf(pixel(before, i), pixel(after, i)) >= clearRatio) strong++;
    if (!covered(i % before.width, Math.floor(i / before.width))) open++;
  }
  return { seen: pixels === 0 ? "none" : strong >= around ? "clear" : "faint", pixels, strong, hidden: pixels > 0 && open === 0 };
}

/** Which pixels the boxes cover, painted once: the work does not grow with pixels times boxes. */
function within(boxes: Box[], width: number, height: number): (x: number, y: number) => boolean {
  const mask = new Uint8Array(width * height);
  for (const b of boxes) {
    const left = Math.min(width, Math.max(0, Math.ceil(b.x)));
    const right = Math.min(width, Math.max(0, Math.ceil(b.x + b.w)));
    if (right <= left) continue;
    for (let y = Math.max(0, Math.ceil(b.y)); y < Math.min(height, b.y + b.h); y++) mask.fill(1, y * width + left, y * width + right);
  }
  return (x, y) => mask[y * width + x] === 1;
}
/** The picture as a PNG, with these places painted over. */
export function keep(picture: Raster, boxes: Box[]): Buffer {
  const covered = within(boxes, picture.width, picture.height);
  const rgb = Uint8Array.from(picture.rgb);
  for (let y = 0, i = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++, i += 3) if (covered(x, y)) rgb.set(GREY, i);
  return encodePng(picture.width, picture.height, rgb);
}

/**
 * Look at each element with and without the keyboard's focus. `privateNow`
 * says where the screen shows what may not be kept. Giving focus can open
 * menus and move the page, so nothing may read the page after this. Never
 * throws: an element that cannot be shown so is left out.
 */
export async function seeFocus(page: Page, nodePaths: string[], privateNow: () => Promise<Box[]>): Promise<FocusEvidence[]> {
  const out: FocusEvidence[] = [];
  const until = performance.now() + budgetMs;
  // Some pages show focus only once the Tab key has been used.
  await page.keyboard.press("Tab").catch(() => {});
  for (const nodePath of new Set(nodePaths)) {
    if (out.length >= maxPerPage || performance.now() > until) break;
    const element = (await page.$(`xpath=${nodePath}`).catch(() => null)) as ElementHandle<HTMLElement> | null;
    if (!element) continue;
    try {
      const seen = await seeOne(page, element, privateNow);
      if (seen) out.push({ nodePath, ...seen });
    } catch {
      // Detached, or a picture that could not be taken: no evidence.
    } finally {
      await element.dispose().catch(() => {});
    }
  }
  return out.sort((a, b) => a.nodePath.localeCompare(b.nodePath));
}

type Seen = Omit<FocusEvidence, "nodePath">;

/**
 * The element as it is; and, when that shows no clear change, what is drawn
 * around it. A page can show focus on the card a button sits in, too far from
 * the button to be in its picture.
 */
async function seeOne(page: Page, element: ElementHandle<HTMLElement>, privateNow: () => Promise<Box[]>): Promise<Seen | null> {
  const looks = await element.evaluateHandle(looksAround);
  let frame: ElementHandle<Element> | null = null;
  try {
    const own = await seeIn(page, element, element, privateNow);
    if (!own || own.seen === "clear") return own;
    frame = (await looks.evaluateHandle((l) => l.changed())).asElement() as ElementHandle<Element> | null;
    const wider = frame ? await seeIn(page, element, frame, privateNow).catch(() => null) : null;
    return wider && (wider.seen === "clear" || (wider.seen === "faint" && own.seen === "none")) ? wider : own;
  } finally {
    await frame?.dispose().catch(() => {});
    await looks.dispose().catch(() => {});
  }
}

/**
 * Runs in the page. Notes how the boxes around an element are drawn, and says
 * afterwards which of them is drawn differently: the nearest one, and only if
 * no other control is in it, because an outline around several does not show
 * which of them has the focus. An element's own ::before or ::after can be
 * laid over the box that it is placed in; then it is that box.
 */
function looksAround(el: HTMLElement): { changed: () => Element | null } {
  // What is around it, but for the page itself; 12 is deeper than any card.
  const boxes: Element[] = [];
  for (let up = el.parentElement; up && up !== document.body && up !== document.documentElement && boxes.length < 12; up = up.parentElement) boxes.push(up);
  const drawn = (of: Element, pseudo?: string): string => {
    const c = getComputedStyle(of, pseudo);
    const line = (style: string, width: string, color: string) => (style === "none" || width === "0px" ? "" : `${style} ${width} ${color}`);
    const sides = (["top", "right", "bottom", "left"] as const).map((s) => line(c.getPropertyValue(`border-${s}-style`), c.getPropertyValue(`border-${s}-width`), c.getPropertyValue(`border-${s}-color`)));
    return JSON.stringify([pseudo ? c.content : "", line(c.outlineStyle, c.outlineWidth, c.outlineColor), c.boxShadow, c.backgroundColor, c.backgroundImage, ...sides]);
  };
  const over = ["::before", "::after"];
  const was = boxes.map((b) => [drawn(b), ...over.map((p) => drawn(b, p))].join());
  const wasOver = over.map((p) => drawn(el, p));
  const alone = (box: Element) =>
    ![...box.querySelectorAll<HTMLElement>("a[href],area[href],button,input,select,textarea,summary,iframe,audio[controls],video[controls],[contenteditable],[tabindex]")].some((o) => o !== el && !el.contains(o) && !o.contains(el) && o.tabIndex >= 0 && !o.matches(":disabled,[type=hidden]"));
  return {
    changed: () => {
      let found: Element | undefined;
      over.forEach((p, i) => {
        if (found || drawn(el, p) === wasOver[i] || getComputedStyle(el, p).position !== "absolute" || getComputedStyle(el).position !== "static") return;
        found = boxes.find((b) => getComputedStyle(b).position !== "static");
      });
      found ??= boxes.find((b, i) => [drawn(b), ...over.map((p) => drawn(b, p))].join() !== was[i]);
      return found && alone(found) ? found : null;
    },
  };
}

/** The place where `frame` is, without the element's focus and with it. */
async function seeIn(page: Page, element: ElementHandle<HTMLElement>, frame: ElementHandle<Element>, privateNow: () => Promise<Box[]>): Promise<Seen | null> {
  const place = () => frame.evaluate((el) => ({ left: window.scrollX, top: window.scrollY, r: (({ x, y, width, height }) => ({ x, y, width, height }))(el.getBoundingClientRect()) }));
  await element.evaluate((el) => {
    if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement) document.activeElement.blur();
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  });
  await page.waitForTimeout(settleMs);
  const view = page.viewportSize();
  const from = await place();
  if (!view || from.r.width < 1 || from.r.height < 1) return null;
  const x = Math.max(0, Math.floor(from.r.x - marginPx));
  const y = Math.max(0, Math.floor(from.r.y - marginPx));
  const clip = { x, y, width: Math.min(maxWidthPx, Math.ceil(Math.min(view.width, from.r.x + from.r.width + marginPx) - x)), height: Math.min(maxHeightPx, Math.ceil(Math.min(view.height, from.r.y + from.r.height + marginPx) - y)) };
  if (clip.width < 1 || clip.height < 1) return null;

  // Where the private parts are, asked before and after each picture that is
  // kept: if they moved meanwhile, it cannot be known what the picture holds.
  const shoot = () => page.screenshot({ clip, type: "png", animations: "disabled", caret: "hide", timeout: 5000 });
  const shootKnown = async (): Promise<{ picture: Raster; boxes: Box[] } | null> => {
    const was = await privateNow();
    const png = await shoot();
    const is = await privateNow();
    if (JSON.stringify(was) !== JSON.stringify(is)) return null;
    return { picture: raster(png), boxes: is.map((b) => ({ ...b, x: b.x - clip.x, y: b.y - clip.y })) };
  };
  const before = await shootKnown();
  if (!before) return null;
  await page.waitForTimeout(settleMs);
  const still = raster(await shoot());

  const focused = await element.evaluate((el) => {
    el.focus({ preventScroll: true });
    // In a text field the blinking cursor shows focus too; it is not in the picture.
    const cursor = el.isContentEditable || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["button", "submit", "reset", "checkbox", "radio", "image", "range", "color", "file"].includes(el.type));
    return document.activeElement === el && el.matches(":focus-visible") ? { cursor } : null;
  });
  if (!focused) return null;
  await page.waitForTimeout(settleMs);
  const after = await shootKnown();
  const to = await place();
  // The page scrolled: the two pictures are not of the same place.
  if (!after || to.left !== from.left || to.top !== from.top) return null;

  // A line around it, as far as the picture shows it: a table taller than the picture has its lower edge outside.
  const long = (start: number, size: number, from: number, all: number) => Math.min(start + size, from + all) - Math.max(start, from);
  const [wide, high] = [long(from.r.x, from.r.width, clip.x, clip.width), long(from.r.y, from.r.height, clip.y, clip.height)];
  const shown = (edge: number, start: number, size: number) => (edge >= start && edge <= start + size ? 1 : 0);
  const line = wide * (shown(from.r.y, clip.y, clip.height) + shown(from.r.y + from.r.height, clip.y, clip.height)) + high * (shown(from.r.x, clip.x, clip.width) + shown(from.r.x + from.r.width, clip.x, clip.width));
  const around = line || 2 * (wide + high);
  const isCovered = within([...before.boxes, ...after.boxes], before.picture.width, before.picture.height);
  const { seen, pixels, strong, hidden } = compare(before.picture, still, after.picture, around, isCovered);
  return { seen, pixels, strong, hidden, cursor: focused.cursor, width: clip.width, height: clip.height, before: keep(before.picture, before.boxes), after: keep(after.picture, after.boxes) };
}
