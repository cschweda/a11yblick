import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The images hold what deploy/Dockerfile copies, less what .dockerignore leaves
// out, and the packages' own `dependencies` (never `devDependencies`). Anything
// else a program there loads is missing only on the server, so each image's
// programs are followed here, import by import, from the file that starts them.

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const lines = (path: string) => read(path).replace(/\\\n/g, " ").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

const ignored = lines(".dockerignore").map((pattern) => new RegExp(`^${pattern.replace(/[.+]/g, "\\$&").replace(/\*\*\/|\*/g, (m) => (m === "*" ? "[^/]*" : "(?:.*/)?"))}(?:/|$)`));

interface Stage {
  parent: string;
  copies: string[];
  installs: boolean;
  text: string;
}
const stages = new Map<string, Stage>();
for (const line of lines("deploy/Dockerfile")) {
  const from = /^FROM (\S+) AS (\S+)/.exec(line);
  if (from) stages.set(from[2]!, { parent: from[1]!, copies: [], installs: false, text: "" });
  const stage = [...stages.values()].at(-1);
  if (!stage) continue;
  stage.text += line + "\n";
  // Each is copied to its own place under /app, which is what the walk below relies on.
  const copy = /^COPY (?!--)(.+) (\S+)$/.exec(line);
  if (copy) for (const from of copy[1]!.split(/ +/)) {
    if (copy[2] !== "./" && copy[2] !== from) throw new Error(`the Dockerfile copies ${from} to another place, ${copy[2]}: teach this test about it`);
    stage.copies.push(from);
  }
  if (line.includes("pnpm install")) stage.installs = true;
}
const lineage = (name: string): Stage[] => (stages.has(name) ? [stages.get(name)!, ...lineage(stages.get(name)!.parent)] : []);

/** What of these programs the image lacks, and every file of the repository they load. */
function follow(image: string, starts: string[], held = (path: string) => lineage(image).some((s) => s.copies.some((c) => path === c || path.startsWith(`${c}/`))) && !ignored.some((i) => i.test(path))) {
  const missing: string[] = [];
  const seen = new Set<string>();
  const installs = lineage(image).some((s) => s.installs);
  const visit = (path: string, by: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    if (!existsSync(join(root, path))) return void missing.push(`${path}, which is not in the repository (${by})`);
    if (statSync(join(root, path)).isDirectory()) return readdirSync(join(root, path)).forEach((name) => visit(join(path, name), by));
    if (!held(path)) return void missing.push(`${path} (${by})`);
    if (!/\.(ts|vue|mjs)$/.test(path)) return;
    const code = read(path).replace(/^\s*(?:\/\/|\*).*$/gm, "").replace(/^(?:import|export) type [^;]*;|\bimport\("[^"]+"\)\.[A-Z]/gm, ""); // types load nothing
    const home = /^(?:packages|apps)\/[^/]+/.exec(path)?.[0];
    const own = home ? (JSON.parse(read(`${home}/package.json`)) as { dependencies?: Record<string, string> }).dependencies ?? {} : {};
    for (const [, name] of code.matchAll(/(?:\bfrom |\bimport |\bimport\(|\brequire\(|\brequire\.resolve\(|\bworkspace<[^(]*>\(|new URL\((?="\.[^"]*", import\.meta\.url))"([^"]+)"/g)) {
      if (name!.startsWith(".")) {
        const to = join(dirname(path), name!);
        visit([to, `${to}.ts`, `${to}/index.ts`].find((p) => existsSync(join(root, p))) ?? to, path);
      } else if (!/^(?:node:|~|#)/.test(name!)) {
        const [, id, rest] = /^((?:@[^/]+\/)?[^/]+)(.*)$/.exec(name!)!;
        const workspace = id!.startsWith("@a11yblick/");
        // The web app's other packages are bundled into it when it is built.
        if (!own[id!] && installs && (workspace || home !== "apps/web")) missing.push(`${id}, not among the dependencies of ${home} (${path})`);
        if (!installs && !workspace) missing.push(`${id}: no package is installed there (${path})`);
        if (workspace) {
          const folder = `packages/${id!.slice(11)}`;
          const file = (JSON.parse(read(`${folder}/package.json`)) as { exports: Record<string, string> }).exports[`.${rest}`];
          if (file) visit(join(folder, file), path);
          else missing.push(`${name}, which ${folder} does not export (${path})`);
        }
      }
    }
  };
  for (const start of starts) visit(start, `starts the ${image}`);
  return { missing, seen };
}
const under = (folder: string) => (readdirSync(join(root, folder), { recursive: true }) as string[]).map((f) => relative(root, join(root, folder, f))).filter((f) => /\.(ts|vue)$/.test(f));

const COMMANDS = "packages/cli/src/main.ts";
/** The library as the web app loads it, and the two programs it starts beside it. */
const LIBRARY = ["packages/db/src/index.ts", "packages/db/src/nightly-main.ts", "packages/db/src/offsite-main.ts", "packages/db/src/voicecap-main.ts"];

describe("what the images hold", () => {
  it("the web app, its helpers and the commands have every file and package they load", () => {
    const { missing, seen } = follow("web", [...under("apps/web/server"), ...under("apps/web/app"), "apps/web/nuxt.config.ts", ...LIBRARY, COMMANDS]);
    expect(missing).toEqual([]);
    for (const file of ["a11yblick.config.ts", "security/audits.json", "rule-map/rule-map.json", "packages/scan-core/src/light.ts", "packages/scan-core/src/page-agent.js", "packages/db/wordlists/common-passwords.txt", "packages/cli/src/scan-site.ts"]) expect([...seen]).toContain(file);
    expect([...seen].some((f) => /^packages\/db\/migrations\/\d+/.test(f))).toBe(true);
    // The built app itself, from the stage that builds it.
    expect(stages.get("web")!.text).toMatch(/COPY --from=web-build \/app\/apps\/web\/\.output apps\/web\/\.output/);
    expect(lineage("web-build").some((s) => s.copies.includes("apps"))).toBe(true);
  });

  it("the worker", () => {
    const { missing, seen } = follow("worker", ["apps/worker/src/main.ts", COMMANDS]);
    expect(missing).toEqual([]);
    for (const file of ["packages/scan-core/src/index.ts", "packages/scan-core/src/engines/alfa-thread.ts", "packages/scan-core/src/image-reader.ts", "packages/scan-core/data/block-markers.json"]) expect([...seen]).toContain(file);
  });

  it("the egress proxy and the demo site, which copy only their own folders", () => {
    expect(follow("egress-proxy", ["apps/egress-proxy/src/main.ts"]).missing).toEqual([]);
    expect(follow("demo-site", ["apps/demo-site/src/main.ts"]).missing).toEqual([]);
  });

  it("notices a file that is not copied, and one that is left out", () => {
    expect(follow("web", LIBRARY, (path) => !path.startsWith("rule-map/")).missing.join()).toContain("rule-map/rule-map.json");
    expect(follow("web", LIBRARY, (path) => !path.endsWith("/light.ts")).missing.join()).toContain("packages/scan-core/src/light.ts");
    expect(follow("web", ["packages/cli/test/image.test.ts"]).missing.length).toBeGreaterThan(0);
  });
});

describe("what reads results loads no engine", () => {
  it("the web app's server and the library never reach scan-core's index", () => {
    const { seen } = follow("web", [...under("apps/web/server"), ...LIBRARY]);
    expect([...seen].filter((f) => /^packages\/scan-core\/src\/(?:index|scan|cross-check|engines\/(?!engine\.ts).*)\.ts$/.test(f))).toEqual([]);
  });
});
