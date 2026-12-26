// The gates in parts. `pnpm gates` runs every step on one machine. CI runs
// each part on a machine of its own (`--part <name>`), and one more puts the
// results side by side and decides (`--decide`). A step that left no outcome
// did not run, and that is never a pass.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const STEPS = ["tests", "act", "traps", "recorded", "self-scan", "site"] as const;
export type Step = (typeof STEPS)[number];

/** Which steps share a machine. The matrix in .github/workflows/ci.yml lists the same names. */
export const PARTS: Record<string, Step[]> = {
  tests: ["tests"],
  act: ["act"],
  recorded: ["recorded"],
  "self-scan": ["self-scan"],
  "traps-and-site": ["traps", "site"],
};

export function partOf(args: string[]): string | null {
  const at = args.indexOf("--part");
  if (at < 0) return null;
  const name = args[at + 1];
  if (!name || !Object.hasOwn(PARTS, name)) throw new Error(`There is no part "${name ?? ""}": ${Object.keys(PARTS).join(", ")}.`);
  return name;
}

const fileOf = (dir: string, step: Step) => join(dir, `step-${step}.json`);

export function record(dir: string, step: Step, ok: boolean): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(fileOf(dir, step), JSON.stringify({ ok }) + "\n");
}

export function outcomeOf(dir: string, step: Step): "passed" | "failed" | "did not run" {
  try {
    return (JSON.parse(readFileSync(fileOf(dir, step), "utf8")) as { ok?: unknown }).ok === true ? "passed" : "failed";
  } catch {
    return "did not run";
  }
}
