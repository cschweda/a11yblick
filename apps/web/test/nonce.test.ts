import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { holdsScript, stampPage, stampScripts } from "../server/utils/nonce.ts";
import type { PageParts } from "../server/utils/nonce.ts";

// The browser runs no inline script without the page's nonce (design §10.4),
// and nothing that is only text may be changed.

const N = "bm9uY2U=";
const page = (body: string): PageParts => ({ head: ["<script>a()</script>", '<link rel="x">'], bodyPrepend: [], body: [body, '<div id="teleports"></div>'], bodyAppend: ['<script type="application/json">{"name":"\\u003Cscript>"}</script><script>b()</script>'] });
/** What the app did before it looked at the pieces: every part stamped whole. */
const whole = (parts: PageParts): PageParts => ({ head: parts.head.map((p) => stampScripts(p, N)), bodyPrepend: parts.bodyPrepend.map((p) => stampScripts(p, N)), body: parts.body.map((p) => stampScripts(p, N)), bodyAppend: parts.bodyAppend.map((p) => stampScripts(p, N)) });

describe("the nonce on the page's scripts", () => {
  it("goes on every script, and once", () => {
    expect(stampScripts('<script>a</script><p>x</p><script src="/x.js" defer></script>', N)).toBe(`<script nonce="${N}">a</script><p>x</p><script nonce="${N}" src="/x.js" defer></script>`);
    expect(stampScripts('<script type="module" nonce="own">a</script>', N)).toBe('<script type="module" nonce="own">a</script>');
  });

  it("goes on the scripts beside a body that holds none, and leaves the body as it was", () => {
    const pieces = ["<div>", "<p>one</p>", "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>", "</div>"];
    const parts = page(pieces.join(""));
    const expected = whole(page(pieces.join("")));
    stampPage(parts, N, pieces);
    expect(parts).toEqual(expected);
    expect(parts.body[0]).toBe(pieces.join(""));
    expect(parts.head[0]).toContain(`nonce="${N}"`);
    expect(parts.bodyAppend[0]!.match(/<script nonce=/g)).toHaveLength(2);
    expect(parts.bodyAppend[0]).toContain('"\\u003Cscript>"');
  });

  it("finds a script in the body, also one cut in two between pieces", () => {
    for (const pieces of [["<p>", "<script>x</script>", "</p>"], ["<p></p><scr", "ipt>x</script>"], ["<", "s", "c", "r", "i", "p", "t", ">x</script>"], ["<scrip", "", "t>x</script>"]]) {
      expect(holdsScript(pieces)).toBe(true);
      const parts = page(pieces.join(""));
      stampPage(parts, N, pieces);
      expect(parts.body[0]).toContain(`<script nonce="${N}">x</script>`);
      expect(parts).toEqual(whole(page(pieces.join(""))));
    }
    expect(holdsScript(["<scrip", "<t>"])).toBe(false);
    expect(holdsScript([])).toBe(false);
  });

  it("stamps the whole body when there are no pieces, or they are not what is sent", () => {
    const body = "<p>x</p><script>x</script>";
    for (const pieces of [undefined, [], ["<p>x</p>"], ["<p>something else</p>"]]) {
      const parts = page(body);
      stampPage(parts, N, pieces);
      expect(parts).toEqual(whole(page(body)));
    }
  });

  it("gives what stamping everything gives, wherever the pieces end", () => {
    const words = ["<script", ">", "<scr", "ipt", " src=x", ' nonce="own"', "&lt;script", "<p>", "’", "<", "script ", "</script>", "\n"];
    let seed = 7;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let i = 0; i < 3000; i++) {
      const pieces = Array.from({ length: next(8) }, () => Array.from({ length: next(4) }, () => words[next(words.length)]!).join(""));
      const parts = page(pieces.join(""));
      stampPage(parts, N, pieces);
      expect(parts).toEqual(whole(page(pieces.join(""))));
    }
  });

  it("still finds the pieces under the name Nuxt gives them", () => {
    // Without them nothing on the page changes, but a very large site's record could end the web app again.
    const own = readFileSync(fileURLToPath(new URL("../app/plugins/pieces.server.ts", import.meta.url)), "utf8");
    const name = /ssrContext\["([^"]+)"\]/.exec(own)![1]!;
    const nuxt = dirname(createRequire(new URL("../package.json", import.meta.url)).resolve("nuxt/package.json"));
    expect(readFileSync(join(nuxt, "dist/runtime/server/renderer/build-files.js"), "utf8")).toContain(`context["${name}"] = chunks`);
  });
});
