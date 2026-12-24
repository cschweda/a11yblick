// a11yblick.com, held to its own standard: every page in its menu, dark and
// light, tested by both engines with no WCAG 2.1 A or AA failure; nothing
// wider than a 320-pixel screen (1.4.10); and a menu that opens, and closes
// with Escape, from the keyboard. Part of `pnpm gates`.
//
//   node corpus/site-scan.ts
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { scanPages } from "@a11yblick/scan-core";
import { writeResult } from "./lib/out.ts";
import { serve } from "./lib/server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const built = spawnSync(process.execPath, ["src/build.ts"], { cwd: join(root, "apps/site"), stdio: "inherit" });
if (built.status !== 0) throw new Error("the public site did not build");
const dist = join(root, "apps/site/dist");
const paths = [...readFileSync(join(dist, "sitemap.xml"), "utf8").matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)<\/loc>/g)].map((m) => `${m[1]}index.html`);

// Light is the reader's own choice, kept in their browser: here it is written into a copy of each page.
const work = mkdtempSync(join(tmpdir(), "a11yblick-site-"));
cpSync(dist, join(work, "dark"), { recursive: true });
cpSync(dist, join(work, "light"), { recursive: true });
for (const file of readdirSync(join(work, "light"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"))) {
  const at = join(work, "light", file);
  writeFileSync(at, readFileSync(at, "utf8").replace('<html lang="en">', '<html lang="en" data-theme="light">'));
}

const failures: string[] = [];
const browser = await chromium.launch();
const servers = await Promise.all(["dark", "light"].map((theme) => serve({ mounts: { "/": join(work, theme) } })));
try {
  for (const [i, theme] of ["dark", "light"].entries()) {
    const results = await scanPages(browser, paths.map((p) => `${servers[i]!.origin}${p}`), { concurrency: 3 });
    results.forEach((r, n) => {
      if (r.status !== "scanned") failures.push(`${theme} ${paths[n]}: not scanned, ${r.statusReason ?? r.status}`);
      for (const f of r.findings) if (f.outcome === "failed" && f.scored) failures.push(`${theme} ${paths[n]}: ${f.check} ${f.criteria.join(" ")} ${f.nodePath ?? ""}`);
    });
  }
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  for (const path of paths) {
    await page.goto(`${servers[0]!.origin}${path}`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) failures.push(`${path}: ${over} pixels wider than a 320-pixel screen`);
    if (await page.isVisible("#links")) failures.push(`${path}: the menu is open before it is asked for`);
    await page.focus("#menu");
    await page.keyboard.press("Enter");
    if (!(await page.isVisible("#links"))) failures.push(`${path}: the menu does not open from the keyboard`);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    if (await page.isVisible("#links")) failures.push(`${path}: Escape does not close the menu`);
    if ((await page.evaluate(() => document.activeElement?.id)) !== "menu") failures.push(`${path}: closing the menu loses the keyboard's place`);
  }
} finally {
  await browser.close();
  await Promise.all(servers.map((s) => s.close()));
  rmSync(work, { recursive: true, force: true });
}
writeResult("site-scan.json", { pages: paths.length, failures });
for (const f of failures) console.log(`  ${f}`);
console.log(`a11yblick.com: ${paths.length} pages in 2 themes, ${failures.length} failures`);
process.exit(failures.length ? 1 : 0);
