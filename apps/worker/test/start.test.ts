import { getSpotCheck, openDb, requestScan, requestSpotCheck } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// What someone is waiting for starts when it is asked for, not at the
// worker's next pass. The passes here are a minute apart, so whatever starts
// sooner was noticed between two of them.

const PASS = 60_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (what: () => boolean, ms = 20_000) => {
  for (const end = performance.now() + ms; !what(); await wait(10)) if (performance.now() > end) throw new Error("it did not happen in time");
};

describe("between two passes of the worker", { timeout: 90_000 }, () => {
  let r: Rig;
  /** another connection, as the web app has: a worker does not notice its own writes */
  let web: Db;
  beforeAll(async () => {
    r = await rig();
    web = openDb(r.dbPath);
  }, 60_000);
  afterAll(async () => {
    web.close();
    await r.close();
  });
  beforeEach(() => void r.events.splice(0));
  afterEach(() => void vi.restoreAllMocks());

  const beat = () => (r.db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string }).heartbeat_at;
  const count = (event: string) => r.events.filter((e) => e.event === event).length;
  const url = (path: string) => `${r.demo.origin}${path}`;
  const rescan = (path: string) => requestScan(web, r.siteId, { type: "urls", urls: [url(path)], trigger: "user", by: "test" });
  /** a worker at rest, its first pass and first look behind it */
  const resting = async () => {
    const worker = r.worker();
    const passes = vi.spyOn(worker, "tick");
    const over = worker.run(PASS, 20);
    await wait(300);
    expect(passes).toHaveBeenCalledTimes(1);
    return { worker, passes, stop: async () => { await worker.stop(); await over; } };
  };

  it("a check of one page starts at once, and the next one when it ends", async () => {
    const { passes, stop } = await resting();
    const pulse = beat();
    const [first, second] = ["/", "/hours/"].map((path) => requestSpotCheck(web, { siteId: r.siteId, url: url(path), by: "test" }));
    await until(() => getSpotCheck(web, first!.id)!.state === "running", 2_000);
    expect(getSpotCheck(web, second!.id)!.state).toBe("queued"); // one at a time
    await until(() => getSpotCheck(web, second!.id)!.state === "done");
    expect(getSpotCheck(web, first!.id)!.state).toBe("done");
    // No pass was made for it: the heartbeat, the schedules and the housekeeping kept their time.
    expect(passes).toHaveBeenCalledTimes(1);
    expect(beat()).toBe(pulse);
    await stop();
  });

  it("a rescan keeps to the passes, so that pages asked for one after another are one scan", async () => {
    const { worker, passes, stop } = await resting();
    const entries = () => (r.db.prepare("select count(*) as n from scan_ledger").get() as { n: number }).n;
    const before = entries();
    expect([rescan("/").merged, rescan("/hours/").merged]).toEqual([false, true]);
    // Looks are made and find news, also after a check has started and ended.
    const check = requestSpotCheck(web, { siteId: r.siteId, url: url("/"), by: "test" });
    await until(() => getSpotCheck(web, check.id)!.state === "done");
    expect(rescan("/contact/").merged).toBe(true);
    await wait(200);
    expect(count("scan-started")).toBe(0);
    expect(entries()).toBe(before);
    expect(passes).toHaveBeenCalledTimes(1);
    await worker.drain();
    expect(count("scan-started")).toBe(1);
    expect(JSON.parse((r.db.prepare("select urls from scans order by id desc limit 1").get() as { urls: string }).urls)).toEqual([url("/"), url("/hours/"), url("/contact/")]);
    await stop();
  });

  it("the ordinary pass of the loop picks a rescan up", async () => {
    const worker = r.worker();
    const passes = vi.spyOn(worker, "tick");
    const over = worker.run(1_000, 20);
    await wait(300);
    const { request } = rescan("/");
    const at = passes.mock.calls.length;
    await until(() => count("scan-started") === 1, 5_000);
    expect(passes.mock.calls.length).toBe(at + 1);
    await until(() => count("scan-ended") === 1);
    expect((r.db.prepare("select s.state from scans s join scan_requests q on q.scan_id = s.id where q.id = ?").get(request.id) as { state: string }).state).toBe("completed");
    await worker.stop();
    await over;
  });

  it("a scan of the whole site keeps to the passes", async () => {
    const { passes, stop } = await resting();
    const { request } = requestScan(web, r.siteId, { type: "incremental", trigger: "user", by: "test" });
    await wait(300);
    expect(count("scan-started")).toBe(0);
    expect(passes).toHaveBeenCalledTimes(1);
    web.prepare("update scan_requests set state = 'cancelled' where id = ?").run(request.id);
    await stop();
  });

  it("reads no table while nobody writes, and does not go round and round while a check is running", async () => {
    const { stop } = await resting();
    const asked = vi.spyOn(r.db, "prepare");
    const looks = () => asked.mock.calls.filter(([sql]) => sql === "pragma data_version").length;
    const claims = () => asked.mock.calls.filter(([sql]) => /update spot_checks set state = 'running'/.test(sql)).length;
    await wait(400);
    expect(looks()).toBeGreaterThan(5);
    expect(asked.mock.calls.length).toBe(looks());
    const [first, second] = ["/", "/hours/"].map((path) => requestSpotCheck(web, { siteId: r.siteId, url: url(path), by: "test" }));
    await until(() => getSpotCheck(web, first!.id)!.state === "running", 2_000);
    await until(() => getSpotCheck(web, second!.id)!.state === "done");
    await wait(200);
    // One for each check, and one that found nothing when the last had ended.
    expect(claims()).toBe(3);
    await stop();
  });

  it("a look that fails is written down once, and the passes go on", async () => {
    const worker = r.worker();
    const prepare = r.db.prepare.bind(r.db);
    vi.spyOn(r.db, "prepare").mockImplementation((sql: string) => {
      if (sql === "pragma data_version") throw new Error("disk I/O error");
      return prepare(sql);
    });
    const passes = vi.spyOn(worker, "tick");
    const over = worker.run(300, 20);
    await until(() => passes.mock.calls.length >= 3, 5_000);
    expect(count("look-failed")).toBeGreaterThanOrEqual(2);
    expect(count("look-failed")).toBeLessThanOrEqual(passes.mock.calls.length);
    expect(count("tick-failed")).toBe(0);
    await worker.stop();
    await over;
  });

  it("a worker that is stopped looks no more", async () => {
    const { worker, stop } = await resting();
    const started = performance.now();
    await stop(); // the loop itself has ended too, a minute before its next pass
    expect(performance.now() - started).toBeLessThan(3_000);
    const check = requestSpotCheck(web, { siteId: r.siteId, url: url("/"), by: "test" });
    await wait(200);
    expect(getSpotCheck(web, check.id)!.state).toBe("queued");
    expect(await worker.tick()).toBe(0);
  });
});
