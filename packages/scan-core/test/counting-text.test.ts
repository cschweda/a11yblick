import { createServer } from "node:http";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agent, installAgent } from "../src/render.ts";
import { scanPage } from "../src/scan.ts";

// A page is tested while it stands still. A line whose numbers count up
// ("Up 6h 36m 7s") cannot change what is found; anything else can (design §5.3).

let browser: Browser;
beforeAll(async () => void (browser = await chromium.launch()));
afterAll(() => browser.close());

async function changes(body: string, script: string): Promise<number> {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!doctype html><html lang="en"><head><title>t</title></head><body>${body}</body></html>`);
    await installAgent(page);
    await agent(page, "begin");
    await page.evaluate(script);
    return await agent<number>(page, "mutations");
  } finally {
    await page.close();
  }
}
const P = '<p id="p">Up 6h 35m 47s</p>';

describe("what counts as a change while a page is tested", () => {
  it("is not a number in a line of text", async () => {
    expect(await changes(P, `document.getElementById("p").textContent = "Up 6h 36m 7s"`)).toBe(0);
    expect(await changes(P, `document.getElementById("p").firstChild.data = "Up 12h 0m 7s"`)).toBe(0);
    expect(await changes("<p id=p>13,333</p>", `document.getElementById("p").textContent = "1,013,334.5"`)).toBe(0);
    expect(await changes(P, `const t = document.getElementById("p").firstChild; for (let i = 0; i < 9; i++) t.data = "Up 6h 36m " + i + "s"`)).toBe(0);
  });

  it("is any other change", async () => {
    for (const script of [
      `document.getElementById("p").textContent = "Down 6h 35m 47s"`,
      `document.getElementById("p").firstChild.data = "Up 6h 35m"`,
      `document.getElementById("p").textContent = ""`,
      `document.getElementById("p").innerHTML = "Up 6h <b>36</b>m 7s"`,
      `document.getElementById("p").className = "row-2"`,
      `document.getElementById("p").append(" 5")`,
      `document.getElementById("p").remove()`,
    ])
      expect(await changes(P, script), script).toBeGreaterThan(0);
  });

  it("is a number in anything but words: a style, a script, an attribute", async () => {
    expect(await changes('<style id="s">p{font-size:16px}</style>', `document.getElementById("s").textContent = "p{font-size:2px}"`)).toBeGreaterThan(0);
    expect(await changes('<img id="i" alt="Chart 1">', `document.getElementById("i").alt = "Chart 2"`)).toBeGreaterThan(0);
  });
});

describe("a page that never stands still", () => {
  const tick = (words: string) => `<!doctype html><html lang="en"><head><title>Status</title></head><body><main><h1>Status</h1><p id="p">Up 6h 36m 0s</p></main>
    <script>let n = 0; setInterval(() => { n++; document.getElementById("p").textContent = ${words}; }, 10)</script></body></html>`;
  const scan = async (html: string) => {
    const server = createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end(html));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      return await scanPage(browser, `http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    } finally {
      server.close();
    }
  };

  it("is scored when only a clock ticks, and is not when its words change", async () => {
    expect(await scan(tick('"Up 6h 36m " + n + "s"'))).toMatchObject({ status: "scanned", score: { score: 100 } });
    expect(await scan(tick('n % 2 ? "Open" : "Closed"'))).toMatchObject({ status: "unstable", score: null });
  }, 90_000);
});
