import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Report data from `pnpm corpus`. Git-ignored: it holds timings. */
export const RESULTS_DIR = fileURLToPath(new URL("../.results/", import.meta.url));

export function writeResult(name: string, data: unknown): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = `${RESULTS_DIR}${name}`;
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return file;
}
