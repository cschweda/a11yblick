import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCAN_CORE_VERSION, USER_AGENT } from "@a11yblick/scan-core";
import config from "../../../a11yblick.config.ts";
import { drift, envExample } from "../../../scripts/config-sync.ts";

// a11yblick.config.ts is the one place a port, a limit or a default is set.
// The compose files, the Dockerfile, rebuild.sh, the Caddy and Nginx
// configuration and deploy/.env.example cannot import it, so `pnpm
// config:sync` writes its values into them. This is the check that they agree.

describe("a11yblick.config.ts", () => {
  it("is what every deploy file and quoted command says: nothing is out of step", () => {
    expect(drift(), "run `pnpm config:sync` and commit what it rewrote").toEqual([]);
  });

  it("lists each setting of deploy/.env once, with its explanation", () => {
    const names = config.settings.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const setting of config.settings) expect(setting.about.length, setting.name).toBeGreaterThan(0);
    const example = envExample();
    for (const name of names) expect(example).toContain(`\n${name}=`);
  });

  it("is the version stamped on every scan and named in the user agent", () => {
    expect(SCAN_CORE_VERSION).toBe(config.instance.version);
    expect(USER_AGENT.startsWith(`a11yblick/${config.instance.version} `)).toBe(true);
  });

  it("gives one version: every package.json carries the release the config names", () => {
    const root = new URL("../../../", import.meta.url);
    const files = ["package.json", ...["packages", "apps"].flatMap((dir) => readdirSync(new URL(`${dir}/`, root)).map((name) => `${dir}/${name}/package.json`))].filter((file) => existsSync(new URL(file, root)));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(JSON.parse(readFileSync(new URL(file, root), "utf8")).version, file).toBe(config.instance.version);
  });

  it("keeps the app off the ports other programs usually take", () => {
    expect([3000, 8000, 8080, 5000, 80, 443]).not.toContain(config.ports.web.host);
    const all = [config.ports.web.host, config.ports.web.dev, config.ports.demoSite.dev];
    expect(new Set(all).size).toBe(all.length);
  });

  it("compresses behind Nginx only what the app or the person asked for, and never the live status", () => {
    const nginx = readFileSync(new URL("../../../deploy/nginx-site.conf.template", import.meta.url), "utf8").replace(/^\s*#.*$/gm, "");
    // Off unless the browser says who asked: a signed-in page holds the CSRF token.
    expect(nginx.match(/\bgzip (on|off);/g)).toEqual(["gzip off;", "gzip on;"]);
    const rule = /if \(\$http_sec_fetch_site ~ "([^"]+)"\) \{\s*gzip on;\s*\}/.exec(nginx)![1]!;
    const compressed = ["cross-site", "same-site", "", "none", "same-origin", "not-same-origin", "none, cross-site"].filter((from) => new RegExp(rule).test(from));
    expect(compressed).toEqual(["none", "same-origin"]);
    const types = /gzip_types ([^;]+);/.exec(nginx)![1]!.split(/\s+/);
    expect(types).toEqual(["application/json", "text/csv"]);
    expect(nginx).toContain("proxy_buffering off;");
    // The block people paste by hand says the same as the template.
    const block = (text: string) => /a11yblick compression: begin([\s\S]*?)#\s*a11yblick compression: end/.exec(text)![1]!.replace(/^\s*#.*$/gm, "").replace(/\s+/g, " ").trim();
    const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
    expect(block(read("docs/install.md"))).toBe(block(read("deploy/nginx-site.conf.template")));
  });
});
