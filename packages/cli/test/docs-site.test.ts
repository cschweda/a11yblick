import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";

const root = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

describe("docs.a11yblick.com", () => {
  it("lists the commands that the command line has", () => {
    const help = execFileSync(process.execPath, [fileURLToPath(new URL("packages/cli/src/main.ts", root)), "--help"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    expect(read("docs-site/src/content/docs/develop/command-line.md")).toContain(help.trim());
  });
  it("runs on the Node that the project runs on", () => {
    expect(read("docs-site/.nvmrc")).toBe(read(".nvmrc"));
  });
  it("names the address that the config file gives", () => {
    expect(config.instance.homepageDocs).toMatch(/^https:\/\/docs\.[a-z0-9.]+\/$/);
    expect(read("docs-site/astro.config.mjs")).toContain("site: config.instance.homepageDocs");
  });
});
