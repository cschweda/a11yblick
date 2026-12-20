import { describe, expect, it } from "vitest";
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

  it("keeps the app off the ports other programs usually take", () => {
    expect([3000, 8000, 8080, 5000, 80, 443]).not.toContain(config.ports.web.host);
    const all = [config.ports.web.host, config.ports.web.dev, config.ports.demoSite.dev];
    expect(new Set(all).size).toBe(all.length);
  });
});
