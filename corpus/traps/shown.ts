// What the app's "Proof" page shows: each trap page, what each engine made of
// it alone, the combined score, and the same for its repaired copy. Written to
// rule-map/traps.json from a run of the traps; nothing in it is typed but the
// plain sentences in show.json: its title, what is wrong, and what to fix.
//
//   node corpus/traps/run.ts             fails if the file differs from the run
//   node corpus/traps/run.ts --write     writes the file, and the pictures
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Browser } from "playwright";
import { ratio } from "@a11yblick/scan-core";
import type { PageResult } from "@a11yblick/scan-core";

const FILE = fileURLToPath(new URL("../../rule-map/traps.json", import.meta.url));
const PICTURES = fileURLToPath(new URL("../../apps/web/public/trap-pages/", import.meta.url));
const SHOW = JSON.parse(readFileSync(new URL("./show.json", import.meta.url), "utf8")) as Record<string, [title: string, plain: string, fix?: string]>;

export interface Tally { score: number | null; passed: number; failed: number; /** checks that wait for a person: not failed, and counted as not yet passed. An engine alone has none */ waiting?: number }
export type Trio = Record<"combined" | "alfa" | "axe", Tally>;
export interface ShownTrap {
  trap: string;
  page: string;
  title: string;
  plain: string;
  /** what to change; null where nothing needs it or nothing can be */
  fix: string | null;
  /** its copy on a11yblick.com is the page that was scanned: one that needs no script, sub-page or refusal to show its fault */
  live: boolean;
  status: string;
  scores: Trio | null;
  repaired: Trio;
  /** WCAG 2.1 A and AA requirements it fails */
  fails: { id: string; title: string; level: string }[];
  /** the elements at fault, and which engines reported each */
  found: { snippet: string; by: string[] }[];
}
export interface Shown {
  countedOn: string;
  engines: { alfa: string; axe: string };
  traps: ShownTrap[];
  /** the pages with a planted A or AA fault that could be read, pooled as a site's pages are */
  composite: { pages: number; broken: Trio; repaired: Trio };
}

const tally = (passed: number, failed: number): Tally => ({ score: ratio(passed, failed), passed, failed });
function trio(page: PageResult): Trio {
  const own = (engine: "alfa" | "axe") => {
    const n = (outcome: string) => page.engineComparison.filter((c) => c[engine].outcome === outcome).length;
    return tally(n("passed"), n("failed"));
  };
  return { combined: { ...tally(page.score!.passed, page.score!.failed), waiting: page.score!.needsReview, score: page.score!.score }, alfa: own("alfa"), axe: own("axe") };
}
const pool = (all: Trio[]): Trio => {
  const sum = (who: "alfa" | "axe") => tally(all.reduce((n, t) => n + t[who].passed, 0), all.reduce((n, t) => n + t[who].failed, 0));
  const [passed, failed, waiting] = (["passed", "failed", "waiting"] as const).map((what) => all.reduce((n, t) => n + (t.combined[what] ?? 0), 0)) as [number, number, number];
  return { combined: { score: ratio(passed, failed, waiting), passed, failed, waiting }, alfa: sum("alfa"), axe: sum("axe") };
};

/** A page another checker can fetch from a plain web server and find the same fault in. */
const standsAlone = (trap: string, page: string): boolean => {
  const html = readFileSync(new URL(`./pages/${trap}/${page}.html`, import.meta.url), "utf8");
  return !html.includes("<script") && trap !== "10-identity-iframe";
};

export function shown(pages: { trap: string; page: string; result: PageResult }[], engines: Shown["engines"]): Omit<Shown, "countedOn"> {
  const twins = new Map(pages.filter((p) => p.page === "twin").map((p) => [p.trap, trio(p.result)]));
  const traps = pages.filter((p) => p.page !== "twin").map(({ trap, page, result }): ShownTrap => {
    const words = SHOW[`${trap}/${page}`];
    if (!words) throw new Error(`corpus/traps/show.json says nothing about ${trap}/${page}`);
    const scanned = result.status === "scanned" && result.score !== null;
    return {
      trap, page, title: words[0], plain: words[1], fix: words[2] ?? null, live: scanned && standsAlone(trap, page), status: result.status,
      scores: scanned ? trio(result) : null,
      repaired: twins.get(trap)!,
      fails: scanned ? result.score!.criteria.filter((c) => c.outcome === "failed").map((c) => ({ id: c.criterion, title: c.title, level: c.level })) : [],
      found: scanned ? result.findings.filter((f) => f.outcome === "failed" && f.scored).map((f) => ({ snippet: (f.snippet ?? "").replace(/src="data:[^"]*"/g, 'src="…"'), by: [...f.foundBy].sort() })) : [],
    };
  });
  const faulty = traps.filter((t) => t.scores && t.fails.length > 0);
  return { engines, traps, composite: { pages: faulty.length, broken: pool(faulty.map((t) => t.scores!)), repaired: pool(faulty.map((t) => t.repaired)) } };
}

/** What differs from the published file, in words; null when nothing does. */
export function outOfStep(now: Omit<Shown, "countedOn">): string | null {
  if (!existsSync(FILE)) return "rule-map/traps.json is missing";
  const { countedOn: _, ...published } = JSON.parse(readFileSync(FILE, "utf8")) as Shown;
  if (JSON.stringify(published) === JSON.stringify(now)) return null;
  const differ = now.traps.filter((t, i) => JSON.stringify(t) !== JSON.stringify(published.traps[i])).map((t) => `${t.trap}/${t.page}`);
  return `rule-map/traps.json, which the Proof page shows, differs from this run${differ.length ? `: ${differ.join(", ")}` : ""}. If the change is meant: node corpus/traps/run.ts --write`;
}
export function writeShown(now: Omit<Shown, "countedOn">): void {
  if (outOfStep(now)) writeFileSync(FILE, JSON.stringify({ countedOn: new Date().toISOString().slice(0, 10), ...now }, null, 1) + "\n");
}

/** Each page as a visitor sees it, with the elements at fault outlined. */
export async function takePictures(browser: Browser, origin: string, pages: { trap: string; page: string; result: PageResult }[]): Promise<void> {
  mkdirSync(PICTURES, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 560, height: 300 }, deviceScaleFactor: 2 });
  for (const { trap, page: name, result } of pages) {
    if (name === "twin") continue;
    const page = await context.newPage();
    await page.route("**/*", (route) => (route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort()));
    await page.goto(`${origin}/${trap}/${name}.html`);
    await page.waitForTimeout(2500); // two of them fill in late
    await page.evaluate((paths) => {
      for (const path of paths) {
        let at: Node | null = document;
        for (const step of path.split("/").filter(Boolean)) {
          if (!at) break;
          if (step === "shadow-root()") at = (at as Element).shadowRoot;
          else if (step === "document-node()") at = (at as HTMLIFrameElement).contentDocument;
          else {
            const [, tag, n] = /^(.+)\[(\d+)\]$/.exec(step) ?? [];
            at = [...at.childNodes].filter((c) => c.nodeType === 1 && (c as Element).localName === tag)[Number(n) - 1] ?? null;
          }
        }
        if (at && at !== document.documentElement) (at as HTMLElement).style.cssText += ";outline:3px solid #d00000;outline-offset:3px";
      }
    }, result.findings.filter((f) => f.outcome === "failed" && f.scored && f.nodePath).map((f) => f.nodePath!));
    await page.screenshot({ path: `${PICTURES}${trap}-${name}.png`, animations: "disabled" });
    await page.close();
  }
  await context.close();
}
