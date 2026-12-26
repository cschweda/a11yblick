import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// The web app and the commands that scan nothing read results; they must not
// load the engines or the browser to do it. On a small server that was 65 MB of
// the web app's 512, and more than half of its start. One import of scan-core's
// index anywhere under @a11yblick/db brings all of it back, so each is started
// here in a process of its own, which writes down every file it loads.

const root = fileURLToPath(new URL("../../../", import.meta.url));
const url = (path: string) => pathToFileURL(join(root, path)).href;
const dir = mkdtempSync(join(tmpdir(), "a11yblick-light-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const HOOK = `data:text/javascript,${encodeURIComponent(`
  import { writeFileSync } from "node:fs";
  import { registerHooks } from "node:module";
  const seen = new Set();
  registerHooks({ load(url, context, next) { seen.add(url); return next(url, context); } });
  process.on("exit", () => writeFileSync(process.env.LOADED, JSON.stringify([...seen])));
`)}`;
const HEAVY = /node_modules\/(?:@siteimprove|axe-core|@axe-core|playwright|playwright-core|accessibility-checker-engine|tesseract)|scan-core\/src\/(?:index|scan|cross-check)\.ts|scan-core\/src\/engines\/(?!engine\.ts)/;

function run(args: string[]): { status: number | null; stdout: string; loaded: string[]; heavy: string[] } {
  const done = spawnSync(process.execPath, ["--import", HOOK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH ?? "", LOADED: join(dir, "loaded.json") } });
  const loaded = JSON.parse(readFileSync(join(dir, "loaded.json"), "utf8")) as string[];
  return { status: done.status, stdout: done.stdout, loaded, heavy: loaded.filter((file) => HEAVY.test(file)) };
}
const load = (what: string) => run(["--input-type=module", "-e", `await import(${JSON.stringify(what)})`]);

describe("what only reads results loads no engine", () => {
  it("sees the engines and the browser where they are loaded", () => {
    const heavy = load(url("packages/scan-core/src/index.ts")).heavy.join("\n");
    for (const part of ["@siteimprove/alfa-rules", "axe-core/axe.js", "playwright-core", "scan-core/src/scan.ts"]) expect(heavy).toContain(part);
  });

  it("@a11yblick/db", () => {
    const { status, loaded, heavy } = load(url("packages/db/src/index.ts"));
    expect(status).toBe(0);
    expect(loaded).toContain(url("packages/scan-core/src/light.ts"));
    expect(heavy).toEqual([]);
  });

  it("a command that scans nothing", () => {
    const { status, stdout, heavy } = run(["packages/cli/src/main.ts", "--help"]);
    expect(status).toBe(0);
    expect(stdout).toContain("Usage");
    expect(heavy).toEqual([]);
  });

  it("the web app's server names scan-core's light entry only", () => {
    const server = join(root, "apps/web/server");
    const named = (readdirSync(server, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) => readFileSync(join(server, file), "utf8").split("\n"))
      .filter((line) => line.includes("@a11yblick/scan-core") && !line.startsWith("import type"));
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((line) => !line.includes('"@a11yblick/scan-core/light"'))).toEqual([]);
  });
});

describe("the light entry", () => {
  it("is the index's own functions, not a second copy", async () => {
    const [light, index] = (await Promise.all([import("@a11yblick/scan-core/light"), import("@a11yblick/scan-core")])) as unknown as Record<string, unknown>[];
    for (const [name, value] of Object.entries(light!)) expect(index![name], name).toBe(value);
  });
});
