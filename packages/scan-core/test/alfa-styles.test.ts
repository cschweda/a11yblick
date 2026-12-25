import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alfaEngine } from "../src/engines/alfa.ts";

// Alfa gives up a whole style sheet over one kind of rule it does not know,
// and then judges the page as if it had no design (design §5.3).

let browser: Browser;
beforeAll(async () => void (browser = await chromium.launch()));
afterAll(() => browser.close());

async function outcomes(html: string, look?: string) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!doctype html><html lang="en"><head><title>A page</title>${html}</html>`);
    await page.waitForFunction(() => !document.querySelector("iframe") || document.querySelector("iframe")!.contentDocument?.querySelector("p"));
    const run = await alfaEngine.run(page);
    const said = (rule: string) => run.results.filter((r) => r.ruleId === rule && r.outcome !== "inapplicable").map((r) => r.outcome);
    return { label: said("sia-r14"), contrast: said("sia-r69"), looked: look ? await page.evaluate(look) : undefined };
  } finally {
    await page.close();
  }
}

const HIDDEN = ".hid{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}";
const BUTTON = `<button aria-label="Dark mode"><span>Dark</span><span class="hid">Switched to dark mode</span></button>`;
const PALE = ".pale{color:#ccc;background:#fff}";
/** Kinds of rule Alfa does not know. */
const UNKNOWN = {
  "@property": `@property --x{syntax:"*";inherits:false}`,
  "@container": "@container (min-width:1px){.other{color:red}}",
  "@counter-style": `@counter-style dots{system:cyclic;symbols:"*";suffix:" "}`,
  "@starting-style": "@starting-style{.other{opacity:0}}",
};

describe("the style sheets Alfa is shown", () => {
  for (const [name, rule] of Object.entries(UNKNOWN)) {
    it(`keep every other rule when one is ${name}`, async () => {
      const got = await outcomes(`<style>${rule}${HIDDEN}${PALE}</style></head><body>${BUTTON}<p class="pale">Too pale to read</p>`);
      expect(got.label).toEqual(["passed"]);
      expect(got.contrast).toContain("failed");
    });
  }

  it("keep them inside @layer, @media and @supports too", async () => {
    for (const group of ["@layer a", "@media all", "@supports (color:red)"]) {
      const got = await outcomes(`<style>${group}{${UNKNOWN["@container"]}${PALE}}</style></head><body><p class="pale">Too pale to read</p>`);
      expect(got.contrast, group).toContain("failed");
    }
  });

  it("keep them in a shadow tree and in a frame of the same site", async () => {
    const css = `<style>${UNKNOWN["@property"]}${UNKNOWN["@container"]}${PALE}</style><p class="pale">Too pale to read</p>`;
    expect((await outcomes(`</head><body><div id="h"></div><script>document.getElementById("h").attachShadow({mode:"open"}).innerHTML=${JSON.stringify(css)}</script>`)).contrast).toContain("failed");
    expect((await outcomes(`</head><body><iframe title="A frame" srcdoc="${css.replaceAll('"', "&quot;")}"></iframe>`)).contrast).toContain("failed");
  });

  it("are the page's own again afterwards", async () => {
    const look = `[document.styleSheets[0].cssRules.length, document.styleSheets[0].cssRules[0].constructor.name, String(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, "cssRules").get).includes("[native code]"), String(Object.getOwnPropertyDescriptor(CSSGroupingRule.prototype, "cssRules").get).includes("[native code]")]`;
    expect((await outcomes(`<style>${UNKNOWN["@property"]}${PALE}</style></head><body><p>Words</p>`, look)).looked).toEqual([2, "CSSPropertyRule", true, true]);
  });
});
