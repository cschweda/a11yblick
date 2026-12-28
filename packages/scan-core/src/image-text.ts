import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import type { CDPSession, Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { checkImages } from "./answers.ts";
import type { Resolution } from "./normalize.ts";
import { agent } from "./render.ts";
import type { ImageTextEvidence, ShotPlace } from "./types.ts";

// Images full of text (design §5.12).
//
// A flyer posted as an image passes both engines once it has any description
// at all, or an empty one, though its date, place and details are nowhere on
// the page. For each large image the scanner takes a picture of it as drawn,
// reads the words in it, and counts those the page does not have.
//
// What comes of it is a question for a person, never a result: the score is
// unchanged (AGENTS.md rules 1 and 4). The words are compared and let go; two
// counts are what is kept (rule 9). The reader never sees a file from the
// site, only a picture the scanner's own browser drew.

const settings = config.scanning.imageText;

/** The different words of a text: four letters or more, in lower case. */
export function wordsOf(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z]+/g) ?? []).filter((word) => word.length >= settings.minLetters));
}

export function compareWords(image: Set<string>, pageText: string): { words: number; missing: number; ask: boolean } {
  const page = wordsOf(pageText);
  let missing = 0;
  for (const word of image) if (!page.has(word)) missing++;
  return { words: image.size, missing, ask: missing >= settings.missingWords && missing >= image.size * settings.missingShare };
}

// ------------------------------------------------------------------ the reader

let thread: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();
/** Words by picture, so that a banner on every page is read once. In memory only. */
const known = new Map<string, Set<string>>();

export async function stopReader(): Promise<void> {
  const old = thread;
  thread = null;
  known.clear();
  await old?.terminate();
}

function ask(png: Uint8Array, limitMs: number): Promise<Set<string>> {
  const worker = (thread ??= new Worker(new URL("./image-reader.ts", import.meta.url)));
  worker.ref();
  return new Promise((resolve, reject) => {
    const end = (broken: boolean, then: () => void) => {
      clearTimeout(timer);
      worker.off("message", onMessage).off("error", onError).off("exit", onExit);
      if (broken) {
        if (thread === worker) thread = null;
        worker.on("error", () => {}); // it is being stopped: what it says now is of no interest
        void worker.terminate();
      } else worker.unref();
      then();
    };
    const timer = setTimeout(() => end(true, () => reject(new Error("reading the image took too long"))), limitMs);
    const onMessage = (answer: { text?: string; error?: string }) => end(answer.text === undefined, () => (answer.text === undefined ? reject(new Error(answer.error)) : resolve(wordsOf(answer.text))));
    const onError = (error: unknown) => end(true, () => reject(error));
    const onExit = () => end(true, () => reject(new Error("the text reader stopped")));
    worker.on("message", onMessage).on("error", onError).on("exit", onExit);
    worker.postMessage({ png, minConfidence: settings.minConfidence });
  });
}

/** The words the reader is sure of in a PNG. One image at a time, whoever asks. */
export async function readImage(png: Uint8Array, limitMs: number = settings.imageMs): Promise<Set<string>> {
  const key = createHash("sha256").update(png).digest("hex");
  const before = known.get(key);
  if (before && limitMs === settings.imageMs) return before;
  const turn = queue.then(() => ask(png, limitMs));
  queue = turn.catch(() => {});
  const words = await turn;
  if (known.size >= settings.remembered) known.delete(known.keys().next().value!);
  known.set(key, words);
  return words;
}

// -------------------------------------------------------------------- the page

export interface PageImages {
  /** each asked about: where it is, as the engines' elements are described */
  asked: { at: Resolution; evidence: ImageTextEvidence; place: ShotPlace }[];
  /** large images not read: too many, too slow, or unreadable. A person is asked about each */
  missed: { at: Resolution; place: ShotPlace }[];
  /** not read, and nobody knows which: looking for them broke off */
  unread: number;
}

/** Read the page's large images. `skip`: elements a finding already asks the author to replace with text. */
export async function readImages(page: Page, contentSelector: string, skip: Set<string>): Promise<PageImages> {
  const found = checkImages(await agent(page, "largeImages", settings.minSidePx, settings.minAreaPx, settings.maxListed, contentSelector), settings.maxListed);
  const wanted = found.images.filter((i) => i.at.path && !skip.has(i.at.path)).sort((a, b) => b.w * b.h - a.w * a.h);
  const out: PageImages = { asked: [], missed: [], unread: 0 };
  const placeOf = (image: (typeof wanted)[number]): ShotPlace => ({ path: image.at.path!, x: Math.round(image.x), y: Math.round(image.y), w: Math.round(image.w), h: Math.round(image.h) });
  const miss = (image: (typeof wanted)[number]) => (image.at.snippet ? void out.missed.push({ at: image.at, place: placeOf(image) }) : void out.unread++);
  wanted.slice(settings.maxPerPage).forEach(miss);
  if (!wanted.length) return out;
  const until = performance.now() + settings.budgetMs;
  const session: CDPSession = await page.context().newCDPSession(page);
  try {
    for (const image of wanted.slice(0, settings.maxPerPage)) {
      try {
        if (performance.now() >= until) throw new Error("out of time");
        const height = Math.min(image.h, settings.maxHeightPx);
        const scale = Math.min(settings.scale, settings.maxWidthPx / image.w);
        // To show what is outside the window, the browser puts the whole page together again for each picture. On a
        // page 185,000 pixels tall that took 28 seconds an image on a Mac. On such a page it is scrolled to instead.
        const near = found.pageHeight > config.scanning.picture.tallPagePx && (await agent<boolean>(page, "bringImage", image.x, image.y, image.w, height)) === true;
        const shot = await session.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !near, clip: { x: image.x, y: image.y, width: image.w, height, scale } });
        const words = await readImage(Buffer.from(shot.data, "base64"));
        const { ask, ...counts } = compareWords(words, `${found.text} ${image.name}`);
        if (ask) out.asked.push({ at: image.at, evidence: { nodePath: image.at.path!, ...counts, pdf: found.pdf }, place: placeOf(image) });
      } catch {
        miss(image);
      }
    }
  } finally {
    if (found.pageHeight > config.scanning.picture.tallPagePx) await page.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: "instant" })).catch(() => {});
    await session.detach().catch(() => {});
  }
  return out;
}
