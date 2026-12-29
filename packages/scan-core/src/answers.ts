import type { Box } from "./focus.ts";
import type { Resolution } from "./normalize.ts";
import type { ShotMark, ShotPlace, SnippetNode } from "./types.ts";

// What comes back from the page agent (page-agent.js) is checked here before
// anything is done with it. The agent runs among the page's own scripts, and
// a page can change the functions it is built on; so its limits are held to
// again on this side, where a page cannot reach. For an ordinary page nothing
// here changes anything.
//
// It does not make a page that forges a clean result honest: such a page
// could as well show the scanner other content than its visitors.

const bad = (what: string): never => {
  throw new Error(`the page gave an answer that cannot be right (${what})`);
};
type Loose = Record<string, unknown>;
const record = (value: unknown, what: string): Loose => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : bad(what));
const text = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "");
const texts = (value: unknown, most: number, max: number): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.length <= max).slice(0, most) : []);
export const checkNumber = (value: unknown, what = "a number"): number => (typeof value === "number" && Number.isFinite(value) ? value : bad(what));

const ADDRESS_MAX = 2000;

export interface PageInfo {
  title: string;
  elements: number;
  frames: string[];
  matched: string[];
  textLength: number;
  html: string;
  contentType: string;
  links: string[];
  hiddenLinks: string[];
  content: string;
}

export function checkPageInfo(value: unknown): PageInfo {
  const v = record(value, "the page's facts");
  return {
    title: text(v.title, 1000),
    elements: checkNumber(v.elements, "its elements"),
    frames: texts(v.frames, 1000, 10_000),
    matched: texts(v.matched, 1000, 1000),
    textLength: checkNumber(v.textLength, "its text"),
    html: text(v.html, 200_000),
    contentType: text(v.contentType, 200),
    links: texts(v.links, 5000, ADDRESS_MAX),
    hiddenLinks: texts(v.hiddenLinks, 5000, ADDRESS_MAX),
    content: text(v.content, 2_000_000),
  };
}

export function checkStabilized(value: unknown): { stable: boolean; waitedMs: number; mutations: number; arrived: boolean } {
  const v = record(value, "how it settled");
  return { stable: v.stable === true, waitedMs: checkNumber(v.waitedMs), mutations: checkNumber(v.mutations), arrived: v.arrived === true };
}

const LANDMARKS = new Set(["banner", "navigation", "main", "contentinfo", "complementary", "search", "form", "region", "none"]);
/** As in page-agent.js: the same page must give the same copy on both sides. */
const SNIPPET = { depth: 3, children: 8, attributes: 100, name: 200, value: 201, text: 81 };
/** Characters of markup kept for one page's results. The most seen on a real page is far below it. */
const MARKUP_MAX = 25_000_000;
const PATH_MAX = 20_000;
/** The same for the places of its elements: one long name is in the path of everything inside it. */
const PATHS_MAX = 50_000_000;

/** The agent's answers to `resolve`, one for each of the `wanted` questions. */
export function checkResolutions(value: unknown, wanted: number): Resolution[] {
  if (!Array.isArray(value)) return bad("its elements");
  let markup = 0;
  let paths = 0;
  const some = (v: unknown, max: number) => {
    const s = text(v, max);
    markup += s.length;
    return s;
  };
  const snippet = (value: unknown, depth: number): SnippetNode => {
    const v = record(value, "an element");
    const node: SnippetNode = { t: some(v.t, SNIPPET.name), a: [], c: [] };
    if (Array.isArray(v.a)) for (const pair of v.a.slice(0, SNIPPET.attributes)) if (Array.isArray(pair)) node.a.push([some(pair[0], SNIPPET.name), some(pair[1], SNIPPET.value)]);
    // Past the limit the page is given up, not cut: a cut copy would give its issues another identity.
    if (markup > MARKUP_MAX) return bad("too much markup");
    if (Array.isArray(v.c) && depth < SNIPPET.depth) for (const child of v.c.slice(0, SNIPPET.children)) node.c.push(typeof child === "string" ? some(child, SNIPPET.text) : snippet(child, depth + 1));
    if (typeof v.more === "number" && Number.isFinite(v.more)) node.more = v.more;
    return node;
  };
  return Array.from({ length: wanted }, (_, i): Resolution => {
    const v = value[i] === undefined || value[i] === null ? {} : record(value[i], "an element");
    const path = typeof v.path === "string" && v.path.length <= PATH_MAX ? v.path : null;
    if ((paths += path?.length ?? 0) > PATHS_MAX) bad("too much of it");
    if (v.snippet === undefined) return { path };
    return {
      path,
      snippet: snippet(v.snippet, 0),
      landmark: typeof v.landmark === "string" && LANDMARKS.has(v.landmark) ? v.landmark : "none",
      inContent: typeof v.inContent === "boolean" ? v.inContent : null,
      ...(v.empty === true ? { empty: true } : {}),
    };
  });
}

/** A box in front of the page (design §5.15). The buttons' names are the page's words: personal data is taken out where they are kept. */
export function checkPopUp(value: unknown): { behind: number; buttons: string[] } {
  const v = record(value, "what is in front of it");
  return { behind: Math.max(0, Math.round(checkNumber(v.behind, "what is behind"))), buttons: texts(v.buttons, 10, 200) };
}

const BOXES_MAX = 2000;
export function checkBoxes(value: unknown): Box[] {
  if (!Array.isArray(value) || value.length > BOXES_MAX) return bad("the places to cover");
  return value.map((one) => {
    const v = record(one, "a place");
    return { x: checkNumber(v.x), y: checkNumber(v.y), w: checkNumber(v.w), h: checkNumber(v.h) };
  });
}

/** Where elements are on the page. An answer about an element nobody asked for is dropped. */
export function checkPlaces(value: unknown, wanted: string[]): ShotPlace[] {
  if (!Array.isArray(value)) return bad("where its elements are");
  const asked = new Set(wanted);
  return value.slice(0, wanted.length).flatMap((one) => {
    const v = record(one, "a place");
    const path = text(v.path, PATH_MAX);
    return asked.has(path) ? [{ path, x: checkNumber(v.x), y: checkNumber(v.y), w: checkNumber(v.w), h: checkNumber(v.h) }] : [];
  });
}

/** The large images a page says it has, and its text. The places are checked as elements are. */
export function checkImages(value: unknown, most: number): { images: { at: Resolution; name: string; x: number; y: number; w: number; h: number }[]; text: string; pdf: boolean; pageHeight: number } {
  const v = record(value, "its images");
  const list = Array.isArray(v.images) ? v.images.slice(0, most) : [];
  const at = checkResolutions(list, list.length);
  return {
    images: list.map((one, i) => {
      const m = record(one, "an image");
      return { at: at[i]!, name: text(m.name, 5_000), x: Math.max(0, checkNumber(m.x)), y: Math.max(0, checkNumber(m.y)), w: Math.max(1, checkNumber(m.w)), h: Math.max(1, checkNumber(m.h)) };
    }),
    text: text(v.text, 1_000_000),
    pdf: v.pdf === true,
    pageHeight: Math.max(0, checkNumber(v.pageHeight)),
  };
}

/** An element wider than a narrow window (design §5.17). `right`: how far it reaches, in pixels from the left; null when that is not known. `cut`: the page cannot be scrolled to the rest. */
export interface TooWide {
  at: Resolution;
  right: number | null;
  cut: boolean;
}
export function checkTooWide(value: unknown, most: number): TooWide[] {
  if (!Array.isArray(value)) return bad("what is too wide");
  const list = value.slice(0, most);
  const at = checkResolutions(list, list.length);
  return list.map((one, i) => {
    const v = record(one, "an element");
    // One without a place could not be asked about, and would be passed over in silence.
    if (!at[i]!.path || !at[i]!.snippet) return bad("where one is");
    return { at: at[i]!, right: Math.max(0, Math.ceil(checkNumber(v.right))), cut: v.cut === true };
  });
}

/** What the page says of its colours (design §5.18). `ground`: a background is set and the text's colour is not; else the other way round. */
export interface Colours {
  sided: { at: Resolution; ground: boolean } | null;
  links: Resolution[];
}
export function checkColours(value: unknown, most: number): Colours {
  const v = record(value, "its colours");
  if (!Array.isArray(v.links) || v.links.length > most) return bad("its links");
  const placed = (list: unknown[]) => {
    const at = checkResolutions(list, list.length);
    return at.every((one) => one.path && one.snippet) ? at : bad("where one is");
  };
  return { sided: v.sided === null ? null : { at: placed([v.sided])[0]!, ground: record(v.sided, "a text").ground === true }, links: placed(v.links) };
}

export function checkShot(value: unknown, maxMarks: number): { ok: boolean; marks: ShotMark[]; hidden: number; width: number; height: number } {
  const v = record(value, "its picture");
  const marks = Array.isArray(v.marks) ? v.marks.slice(0, maxMarks) : [];
  return {
    ok: v.ok === true,
    hidden: checkNumber(v.hidden),
    width: Math.max(1, checkNumber(v.width)),
    height: Math.max(1, checkNumber(v.height)),
    marks: marks.map((one) => {
      const m = record(one, "a mark");
      return { n: checkNumber(m.n), path: text(m.path, PATH_MAX), x: checkNumber(m.x), y: checkNumber(m.y), w: checkNumber(m.w), h: checkNumber(m.h) };
    }),
  };
}
