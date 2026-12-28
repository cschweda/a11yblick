import type { Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { decodePng } from "./png.ts";
import type { ContrastMeasure } from "./types.ts";

// Measuring contrast where the engines could not (design §5.9).
//
// axe-core answers "can't tell" for text whose background it cannot work out
// from the styles: text over a picture, a gradient, a positioned layer. Those
// go to Needs review, and on some sites there are hundreds. For each one the
// scanner looks at the page as drawn: it hides the element's own text, takes a
// picture of the place where it sits, reads the colours there, and works out
// the ratio against the text's colour, by WCAG's own formula.
//
// What comes of it is evidence for the reviewer, shown beside the item. It is
// never a result: the item stays in Needs review, and the score is unchanged
// (AGENTS.md rules 1 and 4). The method is the one `contrastcap` uses.

const { maxPerPage, budgetMs, varianceStdDev, phone } = config.scanning.contrast;

type Rgb = [number, number, number];

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export function ratioOf(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
export const hex = (rgb: Rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
/** WCAG 1.4.3: 3:1 for large text (24px, or 18.66px and bold), 4.5:1 for the rest. */
export const isLarge = (fontPx: number, weight: number) => fontPx >= 24 || (fontPx >= 18.66 && weight >= 700);
export const required = (large: boolean) => (large ? 3 : 4.5);

/**
 * A text colour that would meet the ratio on this background, as near the
 * present one as it can be: the present colour moved toward black or white,
 * whichever the background calls for, one step at a time. Null when even
 * black or white would not do.
 */
export function suggest(fg: Rgb, bg: Rgb, need: number): string | null {
  const toward: Rgb = luminance(bg) > 0.179 ? [0, 0, 0] : [255, 255, 255];
  if (ratioOf(toward, bg) < need) return null;
  for (let step = 1; step <= 100; step++) {
    const mixed = fg.map((v, i) => Math.round(v + ((toward[i]! - v) * step) / 100)) as Rgb;
    if (ratioOf(mixed, bg) >= need) return hex(mixed);
  }
  return hex(toward);
}

/** What the page says about the element; null when there is nothing to measure. */
interface Facts {
  color: [number, number, number, number];
  fontPx: number;
  weight: number;
  box: { x: number; y: number; width: number; height: number };
}

export interface ContrastTarget {
  nodePath: string;
  /** the engine's own selector for the element */
  selector: string;
}

/** Measure each target on the page as it is drawn now, until the time is up. Never throws: an element that cannot be measured is left out. */
export async function measureContrast(page: Page, targets: ContrastTarget[], budget: number = budgetMs): Promise<ContrastMeasure[]> {
  const until = performance.now() + budget;
  const out: ContrastMeasure[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    if (out.length >= maxPerPage || performance.now() > until) break;
    if (seen.has(target.nodePath)) continue;
    seen.add(target.nodePath);
    try {
      const measured = await measureOne(page, target);
      if (measured) out.push(measured);
    } catch {
      // Detached, hidden, or a picture that could not be read: no measurement.
    }
  }
  return out.sort((a, b) => a.nodePath.localeCompare(b.nodePath));
}

/**
 * The targets that have no place on the page as it is drawn (a phone's menu,
 * hidden on a wide screen), measured at a phone's width. It leaves the page
 * at that width, so nothing may read the page after it.
 */
export async function measureOnPhone(page: Page, targets: ContrastTarget[]): Promise<ContrastMeasure[]> {
  const hidden: ContrastTarget[] = [];
  for (const target of targets) {
    if (hidden.length >= maxPerPage) break;
    const element = await page.$(target.selector).catch(() => null);
    const box = element && (await element.boundingBox().catch(() => null));
    if (element && (!box || box.width < 1 || box.height < 1)) hidden.push(target);
    await element?.dispose().catch(() => {});
  }
  if (hidden.length === 0) return [];
  await page.setViewportSize({ ...phone });
  await page.waitForTimeout(250); // for a layout that a script changes
  return (await measureContrast(page, hidden)).map((m) => ({ ...m, phoneWidth: phone.width }));
}

async function measureOne(page: Page, target: ContrastTarget): Promise<ContrastMeasure | null> {
  const element = await page.$(target.selector);
  if (!element) return null;
  try {
    // One that is not displayed would be waited for until the time is up.
    if (await element.evaluate((el) => el.getClientRects().length === 0)) return null;
    await element.scrollIntoViewIfNeeded({ timeout: 2000 });
    const facts = await element.evaluate((el): Facts | null => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1 || style.visibility === "hidden" || style.display === "none") return null;
      // The canvas turns any colour the browser can write (oklch, color-mix)
      // into red, green, blue and alpha.
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.clearRect(0, 0, 1, 1);
      // Text in an SVG is painted with `fill`, not `color`.
      const svgText = el instanceof SVGElement;
      if (svgText && (style.fill === "none" || !/^(rgb|color|ok|#|[a-z]+$)/i.test(style.fill))) return null;
      context.fillStyle = svgText ? style.fill : style.color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      // Premultiplied when read back; undo it.
      const alpha = (a ?? 0) / 255;
      if (alpha === 0) return null;
      const un = (v: number | undefined) => Math.round((v ?? 0) / alpha);
      // The words of a menu or a field stand inside its padding. An icon drawn
      // in the padding (the arrow of a menu) is beside them, not behind them.
      const inside = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      if (el.matches("select, input, textarea")) {
        const px = (value: string) => parseFloat(value) || 0;
        const left = px(style.paddingLeft) + px(style.borderLeftWidth);
        const top = px(style.paddingTop) + px(style.borderTopWidth);
        const width = rect.width - left - px(style.paddingRight) - px(style.borderRightWidth);
        const height = rect.height - top - px(style.paddingBottom) - px(style.borderBottomWidth);
        if (width >= 1 && height >= 1) Object.assign(inside, { x: rect.x + left, y: rect.y + top, width, height });
      }
      return {
        color: [Math.min(255, un(r)), Math.min(255, un(g)), Math.min(255, un(b)), alpha],
        fontPx: parseFloat(style.fontSize) || 16,
        weight: Number(style.fontWeight) || 400,
        box: inside,
      };
    });
    if (!facts) return null;
    const view = page.viewportSize();
    if (!view) return null;
    const clip = {
      x: Math.max(0, Math.floor(facts.box.x)),
      y: Math.max(0, Math.floor(facts.box.y)),
      width: Math.max(1, Math.floor(Math.min(facts.box.width, view.width - Math.max(0, facts.box.x)))),
      height: Math.max(1, Math.floor(Math.min(facts.box.height, view.height - Math.max(0, facts.box.y)))),
    };
    if (clip.x >= view.width || clip.y >= view.height) return null;

    // Hide the element's own text, and its descendants', so that what is
    // photographed is what lies behind it. Every colour is put back exactly.
    await element.evaluate((el) => {
      const nodes = [el, ...el.querySelectorAll("*")] as HTMLElement[];
      // SVG text is painted with fill and stroke, so those are hidden too, on text elements only: a shape behind the text is background.
      const props = (n: Element) => (n instanceof SVGTextContentElement ? ["color", "-webkit-text-fill-color", "fill", "stroke"] : ["color", "-webkit-text-fill-color"]);
      (el as unknown as { __was?: unknown[] }).__was = nodes.flatMap((n) => props(n).map((prop) => [n, prop, n.style.getPropertyValue(prop), n.style.getPropertyPriority(prop)]));
      for (const n of nodes) for (const prop of props(n)) n.style.setProperty(prop, "transparent", "important");
    });
    let shot: Buffer;
    try {
      shot = await page.screenshot({ clip, type: "png", animations: "disabled", caret: "hide", timeout: 5000 });
    } finally {
      await element
        .evaluate((el) => {
          const kept = (el as unknown as { __was?: [HTMLElement, string, string, string][] }).__was ?? [];
          for (const [n, prop, value, priority] of kept) {
            if (value) n.style.setProperty(prop, value, priority);
            else n.style.removeProperty(prop);
          }
          delete (el as unknown as { __was?: unknown }).__was;
        })
        .catch(() => {});
    }

    const pixels = decodePng(shot);
    const samples: Rgb[] = [];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) samples.push(pixels.at(Math.floor(((col + 0.5) * pixels.width) / 5), Math.floor(((row + 0.5) * pixels.height) / 3)));
    const spread = (k: 0 | 1 | 2) => {
      const mean = samples.reduce((sum, s) => sum + s[k], 0) / samples.length;
      return Math.sqrt(samples.reduce((sum, s) => sum + (s[k] - mean) ** 2, 0) / samples.length);
    };
    const uniform = spread(0) <= varianceStdDev && spread(1) <= varianceStdDev && spread(2) <= varianceStdDev;
    const [r, g, b, alpha] = facts.color;
    const over = (bg: Rgb): Rgb => [r * alpha + bg[0] * (1 - alpha), g * alpha + bg[1] * (1 - alpha), b * alpha + bg[2] * (1 - alpha)];
    let bg: Rgb;
    if (uniform) {
      const middle = (k: 0 | 1 | 2) => samples.map((s) => s[k]).sort((x, y) => x - y)[Math.floor(samples.length / 2)]!;
      bg = [middle(0), middle(1), middle(2)];
    } else {
      // Over a picture or a gradient: the place where the text is hardest to read.
      bg = samples.reduce((worst, s) => (ratioOf(over(s), s) < ratioOf(over(worst), worst) ? s : worst));
    }
    const fg = over(bg);
    const large = isLarge(facts.fontPx, facts.weight);
    const need = required(large);
    const ratio = Math.floor(ratioOf(fg, bg) * 100) / 100;
    const meets = ratio >= need;
    return {
      nodePath: target.nodePath,
      text: hex(fg),
      background: hex(bg),
      ratio,
      required: need,
      large,
      meets,
      uniform,
      suggestion: meets ? null : suggest(fg, bg, need),
    };
  } finally {
    await element.dispose().catch(() => {});
  }
}
