import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { siteIds, upsertSite } from "@a11yblick/db";
import { afterEach, describe, expect, it } from "vitest";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// The weekly self-check, run as the sentinel runs it: a process of its own
// beside a running worker.

const NAME = "Demo: Harbor County Library";
let r: Rig;
afterEach(() => r?.close());

async function check(): Promise<{ code: number | null; said: string }> {
  const worker = r.worker();
  const child = spawn(process.execPath, [fileURLToPath(new URL("../src/demo-check.ts", import.meta.url))], { env: { ...process.env, DEMO_URL: r.demo.origin, A11YBLICK_DB: r.dbPath } });
  let said = "";
  child.stdout.on("data", (d) => (said += d));
  child.stderr.on("data", (d) => (said += d));
  let code: number | null | undefined;
  child.on("close", (c) => (code = c));
  while (code === undefined) {
    await worker.drain();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { code, said };
}

describe("the demo check", { timeout: 120_000 }, () => {
  it("takes its site away again when all is well", async () => {
    r = await rig({}, { name: NAME });
    const { code, said } = await check();
    expect(said).toContain("PASS");
    expect(code).toBe(0);
    expect(siteIds(r.db)).toEqual([]);
  });

  it("leaves its site to be looked at when something is wrong", async () => {
    r = await rig({ fixed: new Set(["/hours/ color-contrast"]) }, { name: NAME });
    const { code, said } = await check();
    expect(said).toContain("MISSING");
    expect(code).toBe(1);
    expect(siteIds(r.db)).toEqual([r.siteId]);
  });

  it("never removes a site someone else added at that address", async () => {
    r = await rig({}, { name: "Harbor County Library" });
    upsertSite(r.db, { name: "Our own library", baseUrl: `${r.demo.origin}/`, depthCap: 3 });
    const { code } = await check();
    expect(code).toBe(0);
    expect(siteIds(r.db)).toEqual([r.siteId]);
  });
});
