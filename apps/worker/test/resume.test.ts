import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { requestScan, siteScore, siteStatus } from "@a11yblick/db";
import { planted } from "@a11yblick/demo-site";
import { describe, expect, it } from "vitest";
import { openByPage, rig } from "./helpers.ts";

// Design §16, Phase 2: "Kill the worker mid-scan; it resumes and finishes;
// status survives." The worker here is a real separate process, killed with
// SIGKILL: no chance to tidy up.

describe("a worker killed mid-scan", { timeout: 240_000 }, () => {
  it("is picked up by the next worker, which finishes the same scan with nothing lost or doubled", async () => {
    const r = await rig({ delayMs: 250 });
    try {
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      const child = spawn(process.execPath, [fileURLToPath(new URL("./run-worker.ts", import.meta.url)), r.dbPath], { stdio: "ignore" });
      const scan = () => r.db.prepare("select id, state, pages_done, pages_found from scans where site_id = ? order by id desc limit 1").get(r.siteId) as { id: number; state: string; pages_done: number; pages_found: number } | undefined;
      const deadline = Date.now() + 90_000;
      while ((scan()?.pages_done ?? 0) < 4) {
        if (Date.now() > deadline) throw new Error("the worker process never got going");
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      child.kill("SIGKILL");
      await new Promise((resolve) => child.once("exit", resolve));

      // Status survived the kill: the scan is still there, part done.
      const killed = scan()!;
      expect(killed.state).toBe("scanning");
      expect(killed.pages_done).toBeGreaterThanOrEqual(4);
      expect(killed.pages_done).toBeLessThan(killed.pages_found);
      const claimed = (r.db.prepare("select count(*) as n from frontier where scan_id = ? and state = 'claimed'").get(killed.id) as { n: number }).n;
      expect(claimed).toBeGreaterThan(0); // pages it was in the middle of
      expect(siteStatus(r.db, r.siteId).current).toMatchObject({ scanId: killed.id, state: "scanning", pagesDone: killed.pages_done });
      expect(siteScore(r.db, r.siteId).score).toBeNull();

      // A new worker: same scan, carried on.
      await r.worker().drain();
      const done = scan()!;
      expect(done.id).toBe(killed.id);
      expect(done.state).toBe("completed");
      expect(done.pages_done).toBe(done.pages_found);
      expect(r.events.find((e) => e.event === "scan-picked-up")).toMatchObject({ scanId: killed.id });
      expect((r.db.prepare("select count(*) as n from scans where site_id = ?").get(r.siteId) as { n: number }).n).toBe(1);
      // Every page once.
      const attempts = r.db.prepare("select count(*) as n, count(distinct page_id) as pages from page_attempts where scan_id = ?").get(done.id) as { n: number; pages: number };
      expect(attempts.n).toBe(done.pages_done);
      expect(attempts.pages).toBe(done.pages_done);
      expect((r.db.prepare("select count(*) as n from frontier where scan_id = ? and state in ('pending', 'claimed')").get(done.id) as { n: number }).n).toBe(0);
      // And the answer is the same as an uninterrupted scan's.
      const found = openByPage(r.db, r.siteId);
      for (const key of Object.keys(found)) if (key.startsWith("/events/calendar/")) delete found[key];
      expect(found).toEqual(Object.fromEntries(planted().map((p) => [`${p.page} ${p.check}`, p.count])));
      expect(siteScore(r.db, r.siteId).score).not.toBeNull();
    } finally {
      await r.close();
    }
  });
});
