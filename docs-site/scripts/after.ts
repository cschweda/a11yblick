// After the build: the security headers, with the hash of each script that
// stands in a page (Starlight's own, for the theme and the menus), so that no
// other script can run; and a check that every link within the site leads somewhere.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const pages = (readdirSync(dist, { recursive: true }) as string[]).filter((f) => f.endsWith(".html"));
const hashes = new Set<string>();
const broken: string[] = [];
const ids = new Map<string, Set<string>>();
const idsOf = (file: string) => ids.get(file) ?? ids.set(file, new Set([...readFileSync(dist + file, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!))).get(file)!;
// A table or a block of code that is wider than the window is scrolled inside a box of its own, which the keyboard can reach.
const WRAP = '<div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">';
for (const page of pages) {
  const html = readFileSync(dist + page, "utf8").replace(/<table\b[\s\S]*?<\/table>/g, (t) => `${WRAP}${t}</div>`).replace(/<pre (?![^>]*tabindex)/g, '<pre tabindex="0" ')
    // Starlight leaves the box beside the text without a name.
    .replace(/<aside class="right-sidebar-container/g, '<aside aria-label="Contents of this page" class="right-sidebar-container');
  writeFileSync(dist + page, html);
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) if (!/\bsrc=/.test(attributes!) && code) hashes.add(`'sha256-${createHash("sha256").update(code).digest("base64")}'`);
  for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    if (!/^[/#]/.test(href!)) continue;
    const [path, hash] = href!.split("#") as [string, string?];
    const file = path === "" ? page : path.endsWith("/") ? `${path.slice(1)}index.html` : path.slice(1);
    if (!existsSync(dist + file)) broken.push(`${page}: ${href}`);
    else if (hash && file.endsWith(".html") && !idsOf(file).has(decodeURIComponent(hash))) broken.push(`${page}: ${href} (no such place)`);
  }
}
if (broken.length) {
  console.error(`Links that lead nowhere:\n${[...new Set(broken)].join("\n")}`);
  process.exit(1);
}
writeFileSync(`${dist}_headers`, `/*
  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval' ${[...hashes].join(" ")}; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/_astro/*
  Cache-Control: public, max-age=31536000, immutable
`);
console.log(`${pages.length} pages; every link within the site leads somewhere; ${hashes.size} scripts allowed by hash.`);
