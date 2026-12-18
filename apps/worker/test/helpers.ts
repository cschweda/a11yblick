import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, upsertSite } from "@a11yblick/db";
import type { Db, SiteInput } from "@a11yblick/db";
import { startDemoSite } from "@a11yblick/demo-site";
import type { DemoOptions, DemoSite } from "@a11yblick/demo-site";
import { Worker } from "../src/index.ts";
import type { WorkerOptions } from "../src/index.ts";

export interface Rig {
  dir: string;
  dbPath: string;
  db: Db;
  demo: DemoSite;
  siteId: number;
  events: Record<string, unknown>[];
  worker(options?: Partial<WorkerOptions>): Worker;
  close(): Promise<void>;
}

/** A demo site, a database with that site in it, and a way to make workers. */
export async function rig(demoOptions: DemoOptions = {}, site: Partial<SiteInput> = {}): Promise<Rig> {
  const dir = mkdtempSync(join(tmpdir(), "a11yblick-worker-"));
  const dbPath = join(dir, "test.db");
  const db = openDb(dbPath);
  const demo = await startDemoSite(demoOptions);
  // Three links deep is enough to reach every page, and keeps the endless
  // calendar short.
  const siteId = upsertSite(db, { name: "Harbor County Library", baseUrl: `${demo.origin}/`, depthCap: 3, ...site }).id;
  const events: Record<string, unknown>[] = [];
  const workers: Worker[] = [];
  return {
    dir,
    dbPath,
    db,
    demo,
    siteId,
    events,
    worker(options = {}) {
      const worker = new Worker({
        db,
        // Local tests: no proxy in front (the demo site is on this machine),
        // and no Chromium sandbox, which a CI runner may not permit. The
        // container runs with both; see docker-compose.yml.
        browser: { sandbox: false },
        concurrency: 3,
        net: { allowPrivateHosts: true },
        log: (event) => events.push(event),
        ...options,
      });
      workers.push(worker);
      return worker;
    },
    async close() {
      for (const worker of workers) await worker.stop().catch(() => {});
      await demo.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Open occurrences by page path and check, as "path check" -> count. */
export function openByPage(db: Db, siteId: number): Record<string, number> {
  const rows = db
    .prepare("select p.url, i.check_id, count(*) as n from occurrences o join issues i on i.id = o.issue_id join pages p on p.id = o.page_id where i.site_id = ? and o.state = 'open' and i.scored = 1 group by p.url, i.check_id")
    .all(siteId) as { url: string; check_id: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [`${new URL(r.url).pathname}${new URL(r.url).search} ${r.check_id}`, r.n]));
}
