// Score verification, part 2: real pages, broken on purpose (design §15.6).
//
//   node corpus/verification/breakages.ts <address…>
//
// Each page is opened in this browser alone, one fault is put into it, and it
// is scanned with the app's own scanner. Nothing is sent to the site: what is
// broken is this copy. Written to rule-map/verification.json, misses and all.
// The addresses are given, never kept: the file says how many, not which.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { scanPage, type PageResult } from "@a11yblick/scan-core";

const FILE = fileURLToPath(new URL("../../rule-map/verification.json", import.meta.url));
const urls = process.argv.slice(2);
if (urls.length === 0) throw new Error("Give the addresses of the pages to break.");

/** What is wrong, the success criterion it breaks, and the code that puts it there. */
const BREAKAGES: [string, string, string][] = [
  ["an image without its text alternative", "1.1.1", `const e=q("main img[alt]:not([alt=''])")||add("<img src='"+GIF+"' width=80 height=80>");e.removeAttribute("alt");e.removeAttribute("aria-label");e.removeAttribute("title");`],
  ["an image whose alternative is a file name", "1.1.1", `add("<img src='"+GIF+"' width=300 height=300 alt='IMG_2041.jpg'>")`],
  ["an image described wrongly", "1.1.1", `add("<img src='"+GIF+"' width=300 height=300 alt='A dog on a beach'>")`],
  ["a form field without a label", "4.1.2", `add("<input type=text>")`],
  ["a button without a name", "4.1.2", `add("<button><svg width=20 height=20><circle r=9 cx=10 cy=10 /></svg></button>")`],
  ["a link without text", "2.4.4", `add("<a href='/x'><span></span></a>").style.cssText="display:inline-block;width:20px;height:20px;background:#333"`],
  ["pale gray text on white", "1.4.3", `add("<p style='color:#aaa;background:#fff'>The next meeting is on Tuesday at noon.</p>")`],
  ["text just below the limit (4.4 to 1)", "1.4.3", `add("<p style='color:#797979;background:#fff'>The next meeting is on Tuesday at noon.</p>")`],
  ["the page's language removed", "3.1.1", `document.documentElement.removeAttribute("lang")`],
  ["the page's title removed", "2.4.2", `document.querySelectorAll("title").forEach(t=>t.remove())`],
  ["a frame without a title", "4.1.2", `add("<iframe src='about:blank' width=300 height=100></iframe>")`],
  ["a made-up ARIA role", "4.1.2", `add("<div role='buton' tabindex=0>Open</div>")`],
  ["a button inside a hidden part", "4.1.2", `add("<div aria-hidden=true><button>Save</button></div>")`],
  ["a list with wrong markup", "1.3.1", `add("<ul><div>One</div><div>Two</div></ul>")`],
  ["a table whose header cells point nowhere", "1.3.1", `add("<table><tr><th id=zz1>Name</th></tr><tr><td headers=nope>Ada</td></tr></table>")`],
  ["zooming switched off", "1.4.4", `document.querySelectorAll("meta[name=viewport]").forEach(m=>m.remove());document.head.insertAdjacentHTML("beforeend", "<meta name=viewport content='width=device-width,user-scalable=no,maximum-scale=1'>")`],
  ["links in text marked by color alone", "1.4.1", `add("<p style='color:#000;background:#fff'>Please read <a href='/x' style='color:#00c;text-decoration:none;border:0;font-weight:inherit'>the plan</a> before the meeting starts.</p>")`],
  ["links in text marked by a close color and a similar typeface", "1.4.1", `add("<p style='color:#000;background:#fff;font-family:Arial'>Please read <a href='/x' style='color:#00c;text-decoration:none;border:0;font-weight:inherit;font-family:Helvetica'>the plan</a> before the meeting starts.</p>")`],
  // Near-white alone, so that the page looks much the same and no other check can take the credit.
  ["the page without its white or near-white background color, the text colors kept", "1.4.3", `[document.documentElement,...document.querySelectorAll("*")].filter(e=>/^rgb\\((2[3-5]\\d), (2[3-5]\\d), (2[3-5]\\d)\\)$/.test(getComputedStyle(e).backgroundColor)).forEach(e=>e.style.setProperty("background-color","transparent","important"))`],
  ["the focus outline removed everywhere", "2.4.7", `document.head.insertAdjacentHTML("beforeend", "<style>*:focus,*:focus-visible{outline:none!important;box-shadow:none!important}</style>")`],
  ["text spacing locked", "1.4.12", `add("<p style='letter-spacing:0!important;line-height:1!important;word-spacing:0!important'>The next meeting is on Tuesday at noon in the main hall. The next meeting is on Tuesday at noon in the main hall. The next meeting is on Tuesday at noon in the main hall.</p>")`],
  ["a video without captions", "1.2.2", `add("<video controls width=300 height=150 src='data:video/mp4;base64,AAAA'></video>")`],
  ["a heading that is only big bold text", "1.3.1", `add("<p style='font-size:28px;font-weight:700;margin:1em 0'>Upcoming meetings</p><p>The next one is on Tuesday.</p>")`],
  ["a control that works with a mouse only", "2.1.1", `const e=add("<div style='cursor:pointer;display:inline-block;padding:8px;background:#003;color:#fff'>Show more</div>");e.onclick=()=>{}`],
  ["reading order that differs from what is seen", "1.3.2", `add("<div style='display:flex;flex-direction:column-reverse'><p>Then sign the form.</p><p>First read the form.</p></div>")`],
  ["an error said by color alone", "3.3.1", `add("<label>Name <input style='border:2px solid red'></label>")`],
  ["a Spanish passage not marked as Spanish", "3.1.2", `add("<p>La próxima reunión es el martes al mediodía en la sala principal del edificio.</p>")`],
  ["content too wide for a narrow screen", "1.4.10", `add("<div style='width:900px;background:#fff;color:#000'>The next meeting is on Tuesday at noon in the main hall, and everyone is welcome to attend it.</div>")`],
];

const HELPERS = `const GIF="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";const q=s=>document.querySelector(s);const add=h=>{const d=document.createElement("div");d.innerHTML=h;d.style.padding="8px";(q("main")||document.body).append(d);d.firstElementChild.setAttribute("data-planted","1");window.__planted=d;window.__was=d.innerHTML;return d.firstElementChild};`;
const plant = (js: string) => `if(window===top){${HELPERS}addEventListener("load",()=>setTimeout(()=>{${js};window.__was=window.__planted?.innerHTML},400))}`;

const browser = await chromium.launch();
/** The browser, but every page it opens has the fault in it. */
const broken = (js: string | null): Browser =>
  new Proxy(browser, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (key !== "newContext") return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      return async (options: Parameters<Browser["newContext"]>[0]): Promise<BrowserContext> => {
        const context = await target.newContext(options);
        if (js) await context.addInitScript(plant(js));
        return context;
      };
    },
  });
/** Whether the site's own code took the fault away again, so that there was nothing to find. */
async function repaired(url: string, js: string): Promise<boolean> {
  const context = await browser.newContext();
  try {
    await context.addInitScript(plant(js));
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    await page.waitForTimeout(3000);
    return await page.evaluate(() => {
      const w = window as unknown as { __planted?: HTMLElement; __was?: string };
      return !!w.__planted && (!w.__planted.isConnected || w.__planted.innerHTML !== w.__was);
    });
  } finally {
    await context.close();
  }
}

const count = (r: PageResult, outcome: string) => r.findings.filter((f) => f.scored && f.outcome === outcome).length;
const results: { name: string; result: "failed" | "asked" | "repaired" | "missed" }[] = [];
const before = new Map<string, PageResult>();
async function pool(jobs: (() => Promise<void>)[]): Promise<void> {
  let next = 0;
  await Promise.all([1, 2, 3, 4].map(async () => { while (next < jobs.length) await jobs[next++]!(); }));
}
const scan = async (url: string, js: string | null) => {
  const page = await scanPage(broken(js), url);
  if (page.status !== "scanned") throw new Error(`${url}: ${page.status}, ${page.statusReason ?? ""}`);
  return page;
};
await pool(urls.map((url) => async () => void before.set(url, await scan(url, null))));
await pool(
  urls.flatMap((url) =>
    BREAKAGES.map(([name, , js]) => async () => {
      const was = before.get(url)!;
      const now = await scan(url, js);
      const result = count(now, "failed") > count(was, "failed") ? "failed" : count(now, "needsReview") > count(was, "needsReview") ? "asked" : (await repaired(url, js)) ? "repaired" : "missed";
      results.push({ name, result });
    }),
  ),
);
await browser.close();

const rows = BREAKAGES.map(([name, criterion]) => {
  const of = (result: string) => results.filter((r) => r.name === name && r.result === result).length;
  return { name, criterion, failed: of("failed"), asked: of("asked"), repaired: of("repaired"), missed: of("missed") };
});
const kept = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, unknown>;
kept.breakages = { on: new Date().toISOString().slice(0, 10), pages: urls.length, rows };
writeFileSync(FILE, `${JSON.stringify(kept, null, 2)}\n`);
for (const r of rows) console.log(`${r.failed} failed, ${r.asked} sent to a person, ${r.repaired} repaired by the site, ${r.missed} missed | ${r.name} (${r.criterion})`);
