import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanPage } from "../src/scan.ts";

// The same page gives the same result, whatever its own scripts happened to do
// first (design §15.2, determinism). Both cases are real pages of the corpus:
// a menu placed by measuring its text, and a heading left with an empty class.

const FONT = readFileSync(createRequire(new URL("../../../apps/web/package.json", import.meta.url)).resolve("@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2"));
let browser: Browser;
let server: Server;
let at = "";
const doc = (script: string, main: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page</title><style>@font-face{font-family:Wide;src:url(/wide.woff2)}span{font:40px Wide,serif}</style></head><body><main><h1>Heading</h1>${main}</main><script>${script}</script></body></html>`;
const place = `const place = () => { document.querySelector("#to").style.marginLeft = Math.round(document.querySelector("span").getBoundingClientRect().width) + "px"; }; addEventListener("resize", place);`;
const pages: Record<string, string> = {
  "/before": doc(`${place} place();`, `<span>Measured words</span><p id="to">Placed</p>`),
  "/after": doc(`${place} document.fonts.load("40px Wide").then(place);`, `<span>Measured words</span><p id="to">Placed</p>`),
  "/empty": doc("", `<h2 class="">Part</h2>`),
  "/none": doc("", `<h2>Part</h2>`),
  "/named": doc("", `<h2 class="a">Part</h2>`),
};

beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((req, res) => {
    if (req.url === "/wide.woff2") return void setTimeout(() => res.writeHead(200, { "content-type": "font/woff2" }).end(FONT), 150);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(pages[req.url!] ?? "");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await browser.close();
  server.closeAllConnections();
  server.close();
});

const hash = async (path: string) => {
  const result = await scanPage(browser, `${at}${path}`);
  expect(result.status).toBe("scanned");
  return result.contentHash;
};

describe("the same page", () => {
  it("is laid out the same whether its script measured text before the web font came or after", async () => {
    expect(await hash("/before")).toBe(await hash("/after"));
  }, 60_000);

  it("is not a changed page when an element has an empty class instead of none", async () => {
    expect(await hash("/empty")).toBe(await hash("/none"));
    expect(await hash("/named")).not.toBe(await hash("/none"));
  }, 60_000);
});
