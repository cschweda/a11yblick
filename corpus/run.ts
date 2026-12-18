// `pnpm corpus`: the three corpora, then the report.
//   1. W3C ACT test cases  -> rule trust (rule-map/trust.json)
//   2. trap pages          -> designed truths
//   3. recorded real pages -> determinism, grouping, engine comparison
// Trust is built first because the other two are scored with it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));
const steps: [string, string, string[]][] = [
  ["W3C ACT test cases", here("./act/run.ts"), []],
  ["Trap pages", here("./traps/run.ts"), []],
  ["Recorded pages", here("./recorded/run.ts"), []],
  ["Report", here("./report.ts"), []],
];

let failed = false;
for (const [name, file, args] of steps) {
  console.log(`\n== ${name}`);
  const run = spawnSync(process.execPath, [file, ...args], { stdio: "inherit" });
  if (run.status !== 0) {
    failed = true;
    console.log(`== ${name}: exited with ${run.status}`);
  }
}
process.exit(failed ? 1 : 0);
