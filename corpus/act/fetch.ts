// Downloads the pinned W3C ACT test cases into corpus/act/.cache.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

interface Source {
  repository: string;
  commit: string;
  paths: string[];
  servedAt: string;
}

export const SOURCE = JSON.parse(readFileSync(new URL("./source.json", import.meta.url), "utf8")) as Source;
export const CACHE = fileURLToPath(new URL("./.cache/wcag-act-rules", import.meta.url));

function git(args: string[], cwd: string): string {
  return execFileSync("git", ["-c", "http.version=HTTP/1.1", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** Make sure the cache holds exactly the pinned commit. Returns its path. */
export function fetchActCases(): string {
  if (existsSync(`${CACHE}/.git`)) {
    try {
      if (git(["rev-parse", "HEAD"], CACHE) === SOURCE.commit) return CACHE;
    } catch {
      // fall through and fetch again
    }
    rmSync(CACHE, { recursive: true, force: true });
  }
  mkdirSync(CACHE, { recursive: true });
  git(["init", "-q"], CACHE);
  git(["remote", "add", "origin", SOURCE.repository], CACHE);
  git(["config", "remote.origin.promisor", "true"], CACHE);
  git(["config", "remote.origin.partialclonefilter", "blob:none"], CACHE);
  git(["sparse-checkout", "set", "--no-cone", ...SOURCE.paths], CACHE);
  git(["fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", SOURCE.commit], CACHE);
  git(["checkout", "-q", "FETCH_HEAD"], CACHE);
  return CACHE;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`ACT test cases at ${SOURCE.commit}: ${fetchActCases()}`);
}
