import type { ElementHandle, Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { raster } from "./png.ts";
import type { ContrastMeasure } from "./types.ts";

// Measuring contrast where the engines could not (design §5.9).
//
// axe-core answers "can't tell" for text whose background it cannot work out
// from the styles: text over a picture, a gradient, a positioned layer. Those
// go to Needs review, and on some sites there are hundreds. For each one the
// scanner looks at the page as drawn, twice: once with the element's own text
// hidden, and once with the place of its words painted in the text's colour.
// The two pictures give both colours at every pixel behind the words, and
// WCAG's own formula gives the lowest ratio among them.
//
// The place is painted, and the letters are not read, for two reasons. What
// fades a text besides its colour (opacity, a filter, a layer in front) fades
// the paint in the same way, and no style sheet says what it comes to. And the
// letters as drawn have soft edges, which W3C says not to measure
// (Understanding 1.4.3: "rather than the text as presented on screen").
//
// What comes of it is evidence for the reviewer, shown beside the item. It is
// never a result: the item stays in Needs review, and the score is unchanged
// (AGENTS.md rules 1 and 4).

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
  /** the colour the style sheet gives the letters, as the browser writes it, and as red, green, blue and alpha */
  paint: string;
  color: Rgba;
  /** the colours of an outline or a shadow drawn round the letters, where they differ from the letters' own */
  round: Rgba[];
  fontPx: number;
  weight: number;
}
/** Where the words are in the window now, and the edges of the element's own boxes: left, top, right, bottom. */
interface Places {
  words: Edges[];
  /** each of its boxes with and without its border: paint stops between the two */
  rims: [Edges, Edges][];
}
type Edges = [number, number, number, number];
type Rgba = [number, number, number, number];

export interface ContrastTarget {
  nodePath: string;
  /** the engine's own selector for the element */
  selector: string;
}

/** The selector for an element's path. Inside an SVG a plain name in an XPath finds nothing: it is asked for by its local name. */
export function selectorOf(nodePath: string): string {
  const at = nodePath.search(/\/svg(\[|\/|$)/);
  return `xpath=${at < 0 ? nodePath : nodePath.slice(0, at) + nodePath.slice(at).replace(/\/([a-zA-Z][\w-]*)/g, "/*[local-name()='$1']")}`;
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
      const measured = await measureOne(page, target, until);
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

/** A text taller than this many windows is not measured. */
const WINDOWS = 20;
/** Nor one with more colours round its letters, or more pieces in the window, than this. A page decides both, and may mean harm. */
const ROUND = 8;
const PIECES = 2000;
/** The time for the whole page is up: the element is left out, as one that cannot be measured. */
function inTime(until: number): void {
  if (performance.now() >= until) throw new Error("the time for measuring contrast is up");
}

async function measureOne(page: Page, target: ContrastTarget, until: number): Promise<ContrastMeasure | null> {
  const element = (await page.$(target.selector)) as Handle | null;
  const view = page.viewportSize();
  if (!element || !view) return null;
  try {
    // One that is not displayed would be waited for until the time is up.
    if (await element.evaluate((el) => el.getClientRects().length === 0)) return null;
    const facts = await element.evaluate(factsOf);
    if (!facts || facts.round.length > ROUND) return null;
    // What a page says is made smaller here, and not in the page.
    facts.round = [...new Map(facts.round.map((c) => [c.join(), c])).values()];
    const seen: Seen = { least: null, pixels: 0, sums: [0, 0, 0], squares: [0, 0, 0] };
    await element.evaluate(prepare);
    try {
      // In the middle of the window, where no bar fixed to an edge lies on it. A text taller than the window is read a window at a time.
      let top = await element.evaluate(bringIn);
      for (let n = 0; ; n++) {
        if (n === WINDOWS) return null;
        if (!(await look(page, element, facts, view, seen, until))) return null;
        const next = await element.evaluate((el, by) => {
          if (el.getBoundingClientRect().bottom <= innerHeight) return null;
          scrollBy({ top: by, behavior: "instant" });
          return el.getBoundingClientRect().top;
        }, Math.floor(view.height * 0.8));
        if (next === null || next >= top) break;
        top = next;
      }
    } finally {
      await element.evaluate(putBack).catch(() => {});
    }
    // Nothing of it can be seen: cut off, behind something, or not shown yet.
    if (!seen.least) return null;
    const { text, background } = seen.least;
    const uniform = ([0, 1, 2] as const).every((k) => Math.sqrt(Math.max(0, seen.squares[k] / seen.pixels - (seen.sums[k] / seen.pixels) ** 2)) <= varianceStdDev);
    const large = isLarge(facts.fontPx, facts.weight);
    const need = required(large);
    const ratio = Math.floor(ratioOf(text, background) * 100) / 100;
    const meets = ratio >= need;
    // What the colour in the style sheet would come to there, if nothing else changed it.
    const [r, g, b, alpha] = facts.color;
    const plain = [r, g, b].map((v, k) => v * alpha + background[k]! * (1 - alpha)) as Rgb;
    const changed = plain.some((v, k) => Math.abs(v - text[k]!) > 3);
    return {
      nodePath: target.nodePath,
      text: hex(text),
      background: hex(background),
      ratio,
      required: need,
      large,
      meets,
      uniform,
      // A new colour would be faded like the present one: none is suggested then.
      suggestion: meets || changed ? null : suggest(text, background, need),
      pixels: seen.pixels,
      ...(changed ? { written: hex(plain) } : {}),
    };
  } finally {
    await element.dispose().catch(() => {});
  }
}

type Handle = ElementHandle<HTMLElement>;
/** What was read so far: the pixel where the text is hardest to read, and enough to say whether the background varies. */
interface Seen {
  least: { ratio: number; text: Rgb; background: Rgb } | null;
  pixels: number;
  sums: Rgb;
  squares: Rgb;
}

/** Read what the window shows of the words now. False when the page does not hold still. */
async function look(page: Page, element: Handle, { paint, round }: Facts, view: { width: number; height: number }, seen: Seen, until: number): Promise<boolean> {
  inTime(until);
  const { words, rims } = await element.evaluate(placesOf);
  if (words.length > PIECES || rims.length > PIECES) return false;
  const shown = words.map(([l, t, r, b]): Edges => [Math.max(0, Math.ceil(l)), Math.max(0, Math.ceil(t)), Math.min(view.width, Math.floor(r)), Math.min(view.height, Math.floor(b))]).filter(([l, t, r, b]) => r > l && b > t);
  if (shown.length === 0) return true;
  const edge = (k: 0 | 1 | 2 | 3, of: typeof Math.min) => of(...shown.map((w) => w[k]));
  const [x0, y0] = [edge(0, Math.min), edge(1, Math.min)];
  const clip = { x: x0, y: y0, width: edge(2, Math.max) - x0, height: edge(3, Math.max) - y0 };
  const shot = async (colour: string | null, control = false) => {
    inTime(until);
    await element.evaluate(paintWith, { colour, control });
    return raster(await page.screenshot({ clip, type: "png", animations: "disabled", caret: "hide", timeout: 5000 }));
  };
  const behind = await shot(null);
  const painted = await shot(paint);
  const { width, height } = behind;
  const at = (from: { rgb: Uint8Array }, i: number): Rgb => [from.rgb[i * 3]!, from.rgb[i * 3 + 1]!, from.rgb[i * 3 + 2]!];
  const key = (from: { rgb: Uint8Array }, i: number) => (from.rgb[i * 3]! << 16) | (from.rgb[i * 3 + 1]! << 8) | from.rgb[i * 3 + 2]!;

  // The pixels behind the words, once each; not those on the rim of the element's own box, which the paint covers in part.
  const wanted = new Uint8Array(width * height);
  const each = ([l, t, r, b]: Edges, mark: 0 | 1) => {
    for (let y = Math.max(0, t - y0); y < Math.min(height, b - y0); y++) wanted.fill(mark, y * width + Math.min(width, Math.max(0, l - x0)), y * width + Math.min(width, Math.max(0, r - x0)));
  };
  for (const box of shown) {
    inTime(until);
    each(box, 1);
  }
  for (const [out, inner] of rims) {
    inTime(until);
    const [l, t, r, b] = [Math.floor(out[0]) - 1, Math.floor(out[1]) - 1, Math.ceil(out[2]) + 1, Math.ceil(out[3]) + 1];
    const [il, it, ir, ib] = [Math.ceil(inner[0]), Math.ceil(inner[1]), Math.floor(inner[2]), Math.floor(inner[3])];
    for (const rim of [[l, t, r, it], [l, ib, r, b], [l, t, il, b], [ir, t, r, b]] as Edges[]) each(rim, 0);
  }

  // Where the pictures differ from one place to the next, something may lie
  // over the words, or cut them off. Black and white paint tell how much of
  // the paint comes through at each pixel.
  const one = wanted.indexOf(1);
  if (one < 0) return true;
  let plain = key(behind, one) !== key(painted, one);
  for (let i = one; plain && i < wanted.length; i++) if (wanted[i] && (key(behind, i) !== key(behind, one) || key(painted, i) !== key(painted, one))) plain = false;
  if (!plain) {
    const dark = await shot("#000", true);
    const light = await shot("#fff", true);
    // Red, green and blue apart: letters are smoothed in each by itself on
    // some machines, so the edge of one can cover the red of a pixel and leave
    // its blue clear. Each is compared with the most that comes through of it
    // anywhere; one that hardly comes through at all says nothing.
    const through = (i: number, k: number) => Math.max(0, light.rgb[i * 3 + k]! - dark.rgb[i * 3 + k]!);
    const most = [0, 0, 0];
    for (let i = 0; i < wanted.length; i++) for (const k of [0, 1, 2]) most[k] = Math.max(most[k]!, through(i, k));
    const telling = [0, 1, 2].filter((k) => most[k]! >= 3 && most[k]! >= Math.max(...most) / 4);
    // Next to none in any: cut off or covered (0). Clear in all (2). Covered
    // in part (1), with a pixel that is clear or covered no more than two
    // away: the soft edge of what lies there, or a sliver of it. Covered in
    // part and further in than that, the words are faded by what lies over
    // them, and it counts.
    const state = new Uint8Array(width * height);
    for (let i = 0; i < state.length; i++) {
      if (telling.every((k) => through(i, k) < most[k]! / 20)) continue;
      state[i] = telling.every((k) => through(i, k) >= Math.min(most[k]! * 0.95, most[k]! - 2)) ? 2 : 1;
    }
    for (let i = 0; i < wanted.length; i++) {
      if (i % 4096 === 0) inTime(until);
      if (!wanted[i] || state[i] === 2) continue;
      if (state[i] === 0) wanted[i] = 0;
      const [column, row] = [i % width, Math.floor(i / width)];
      for (let y = Math.max(0, row - 2); wanted[i] && y <= Math.min(height - 1, row + 2); y++) for (let x = Math.max(0, column - 2); x <= Math.min(width - 1, column + 2); x++) if (state[y * width + x] !== 1) wanted[i] = 0;
    }
  }

  let first = -1;
  let varies = false;
  let least = seen.least?.ratio ?? Infinity;
  const known = new Map<number, number>();
  for (let i = 0; i < wanted.length; i++) {
    if (i % 4096 === 0) inTime(until);
    if (!wanted[i]) continue;
    const back = key(behind, i);
    const front = key(painted, i);
    if (first < 0) first = i;
    else if (back !== key(behind, first) || front !== key(painted, first)) varies = true;
    const pair = front * 0x1000000 + back;
    let ratio = known.get(pair);
    if (ratio === undefined) {
      // An outline or a shadow stands next to the letters too: the lowest counts, so that neither can make a text look better than it is.
      const text = at(painted, i);
      const ground = at(behind, i);
      const all = [ground, ...round.map(([r, g, b, alpha]) => [r, g, b].map((v, k) => Math.round(v * alpha + ground[k]! * (1 - alpha))) as Rgb)].map((background) => ({ ratio: ratioOf(text, background), text, background }));
      const worst = all.reduce((x, y) => (y.ratio < x.ratio ? y : x));
      known.set(pair, (ratio = worst.ratio));
      if (ratio < least) {
        least = ratio;
        seen.least = worst;
      }
    }
    seen.pixels++;
    for (const k of [0, 1, 2] as const) {
      const v = behind.rgb[i * 3 + k]!;
      seen.sums[k] += v;
      seen.squares[k] += v * v;
    }
  }
  if (!varies) return true;
  // The two pictures were taken one after the other. If what lies behind moves, they do not belong together.
  const again = await shot(null);
  // A step or two of 255 is the browser drawing the same thing again, not movement.
  for (let i = 0; i < wanted.length; i++) if (wanted[i] && [0, 1, 2].some((k) => Math.abs(behind.rgb[i * 3 + k]! - again.rgb[i * 3 + k]!) > 3)) return false;
  return true;
}

// ---- These run in the page, each by itself: they can use nothing from here.

function factsOf(el: HTMLElement): Facts | null {
  const style = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1 || style.visibility === "hidden" || style.display === "none") return null;
  // The canvas turns any colour the browser can write (oklch, color-mix)
  // into red, green, blue and alpha.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const read = (colour: string): [number, number, number, number] => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    // `getImageData` has already undone the alpha.
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r ?? 0, g ?? 0, b ?? 0, (a ?? 0) / 255];
  };
  // Text in an SVG is painted with `fill`, not `color`; other text with `-webkit-text-fill-color`, which is `color` unless a page sets it.
  const svgText = (el as unknown) instanceof SVGElement;
  const paint = svgText ? style.fill : style.webkitTextFillColor || style.color;
  // A see-through fill would be laid on twice where the painted letters overlap.
  if (svgText && (style.fill === "none" || !/^(rgb|color|ok|#|[a-z]+$)/i.test(style.fill) || Number(style.fillOpacity) !== 1)) return null;
  const color = read(paint);
  const alpha = color[3];
  if (alpha === 0 || (svgText && alpha < 1)) return null;
  const around: string[] = [];
  if (svgText ? style.stroke !== "none" && parseFloat(style.strokeWidth) > 0 : parseFloat(style.webkitTextStrokeWidth) > 0) around.push(svgText ? style.stroke : style.webkitTextStrokeColor);
  // The colour comes first in each shadow as the browser writes it.
  if (style.textShadow !== "none") for (const [, colour] of style.textShadow.matchAll(/(?:^|,\s*)([a-z-]+\([^()]*(?:\([^()]*\)[^()]*)*\)|#\w+|[a-z]+)/gi)) around.push(colour!);
  const round = around.map(read).filter((c) => c[3] > 0 && c.some((v, k) => k < 3 && Math.abs(v - color[k]!) > 3));
  return { paint, color, round, fontPx: parseFloat(style.fontSize) || 16, weight: Number(style.fontWeight) || 400 };
}

/** Hide the element's own text and its descendants', and the lines under it. What each had in its `style` is kept, and put back exactly. */
function prepare(el: HTMLElement): void {
  if ((el as unknown) instanceof SVGTextContentElement) {
    // A rectangle where the words are, faded by what fades them.
    const text = el as unknown as SVGTextContentElement;
    const whole = text.closest("text") ?? text;
    const box = text.getBBox();
    const plate = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    for (const [name, value] of Object.entries({ x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4 })) plate.setAttribute(name, String(value));
    const looks = getComputedStyle(whole);
    let opacity = 1;
    for (let up: Element | null = text; up; up = up === whole ? null : up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
    const given: Record<string, string> = { all: "initial", fill: "transparent", stroke: "none", opacity: String(opacity), filter: looks.filter, transform: looks.transform, "transform-origin": looks.transformOrigin, "transform-box": looks.transformBox, "clip-path": looks.clipPath, "mix-blend-mode": looks.mixBlendMode, visibility: "visible", display: "inline" };
    for (const [name, value] of Object.entries(given)) plate.style.setProperty(name, value, "important");
    for (const name of ["x", "y", "width", "height"] as const) plate.style.setProperty(name, `${plate.getAttribute(name)}px`, "important");
    plate.dataset.blend = looks.mixBlendMode;
    whole.before(plate);
    (el as unknown as { __plate?: SVGRectElement }).__plate = plate;
  }
  const inside = [el, ...el.querySelectorAll("*")] as HTMLElement[];
  const around: HTMLElement[] = [];
  for (let up = el.parentElement; up; up = up.parentElement) if (getComputedStyle(up).textDecorationLine !== "none") around.push(up);
  (el as unknown as { __was?: unknown }).__was = [...inside, ...around].map((n) => [n, n.getAttribute("style"), n.style.cssText]);
  for (const n of inside) {
    n.style.setProperty("transition", "none", "important");
    // The handle in the corner of a text field is not behind its words.
    if (n.matches("textarea")) n.style.setProperty("resize", "none", "important");
    for (const prop of ["color", "-webkit-text-fill-color", "-webkit-text-stroke-color", "text-decoration-color"]) n.style.setProperty(prop, "transparent", "important");
    n.style.setProperty("text-shadow", "none", "important");
    // SVG text is painted with fill and stroke: hidden too, on text elements only. A shape behind the text is background.
    if ((n as unknown) instanceof SVGTextContentElement) for (const prop of ["fill", "stroke"]) n.style.setProperty(prop, "transparent", "important");
  }
  for (const n of around) {
    n.style.setProperty("transition", "none", "important");
    n.style.setProperty("text-decoration-color", "transparent", "important");
  }
}

function putBack(el: HTMLElement): void {
  const plated = el as unknown as { __plate?: SVGRectElement };
  plated.__plate?.remove();
  delete plated.__plate;
  const kept = (el as unknown as { __was?: [HTMLElement, string | null, string][] }).__was ?? [];
  // The colours first, with no transition to them, and then the rest. By way of
  // `cssText`: a page's Content-Security-Policy can forbid `setAttribute` here,
  // and its text would stay hidden.
  for (const [n, , css] of kept) n.style.cssText = `${css};transition:none!important`;
  void el.offsetWidth;
  getComputedStyle(el).color;
  for (const [n, style, css] of kept) {
    n.style.cssText = css;
    if (style === null) n.removeAttribute("style");
    // Written another way than the browser writes it, or refused by that policy.
    else if (n.getAttribute("style") !== style) n.setAttribute("style", style);
  }
  delete (el as unknown as { __was?: unknown }).__was;
}

/** Bring it into the window: its middle, or its top when it is taller. Returns where its top is then. */
function bringIn(el: HTMLElement): number {
  el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight ? "start" : "center", inline: "center", behavior: "instant" });
  return el.getBoundingClientRect().top;
}

/** Paint the place of the words, over the element's own background and under everything that lies over its text; null takes the paint away. */
function paintWith(el: HTMLElement, { colour, control }: { colour: string | null; control: boolean }): void {
  const svg = (el as unknown) instanceof SVGElement;
  // A shadow, because it leaves the element's own background where it is; for a text in an SVG, which has none, the plate put under it.
  const plate = (el as unknown as { __plate?: SVGRectElement }).__plate;
  const field = el.matches("select, input, textarea, button");
  if (svg) plate?.style.setProperty("fill", colour ?? "transparent", "important");
  else if (colour === null) el.style.removeProperty("box-shadow");
  else el.style.setProperty("box-shadow", `inset 0 0 0 9999px ${colour}${field ? "" : `, 0 0 0 9999px ${colour}`}`, "important");
  // The control asks only whether the place can be seen: a blend can take black and white away as it takes the text.
  const kept = el as unknown as { __blend?: [string, string] };
  if (svg) plate?.style.setProperty("mix-blend-mode", control ? "normal" : (plate.dataset.blend ?? "normal"), "important");
  else if (control && getComputedStyle(el).mixBlendMode !== "normal") {
    kept.__blend = [el.style.getPropertyValue("mix-blend-mode"), el.style.getPropertyPriority("mix-blend-mode")];
    el.style.setProperty("mix-blend-mode", "normal", "important");
  } else if (!control && kept.__blend) {
    el.style.setProperty("mix-blend-mode", ...kept.__blend);
    delete kept.__blend;
  }
}

function placesOf(el: HTMLElement): Places {
  const style = getComputedStyle(el);
  const px = (value: string) => parseFloat(value) || 0;
  const edges = (r: DOMRect): Edges => [r.left, r.top, r.right, r.bottom];
  const svg = (el as unknown) instanceof SVGElement;
  const border: Edges = [px(style.borderLeftWidth), px(style.borderTopWidth), px(style.borderRightWidth), px(style.borderBottomWidth)];
  const rims = svg ? [] : [...el.getClientRects()].map((r): [Edges, Edges] => [edges(r), [r.left + border[0], r.top + border[1], r.right - border[2], r.bottom - border[3]]]);
  // The words of a menu or a field stand inside its padding. An icon drawn
  // in the padding (the arrow of a menu) is beside them, not behind them.
  if (el.matches("select, input, textarea")) {
    const r = el.getBoundingClientRect();
    const inner: Edges = [r.left + border[0] + px(style.paddingLeft), r.top + border[1] + px(style.paddingTop), r.left + border[0] + el.clientWidth - px(style.paddingRight), r.top + border[1] + el.clientHeight - px(style.paddingBottom)]; // without a scroll bar
    return { words: inner[2] - inner[0] >= 1 && inner[3] - inner[1] >= 1 ? [inner] : [edges(r)], rims: [] };
  }
  const words: Edges[] = [];
  for (const node of el.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width >= 1 && r.height >= 1) words.push(edges(r));
  }
  return { words: words.length ? words : [edges(el.getBoundingClientRect())], rims };
}
