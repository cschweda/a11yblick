import { requestScan } from "@a11yblick/db";
import { describe, expect, it } from "vitest";
import { rig } from "./helpers.ts";

// A page that brings the scanner down each time is given up, and the rest of
// the site is still scanned (design §6.4).
describe("a page the scanner has gone down on three times", () => {
  it("is recorded as failed without being opened, and the scan is completed", async () => {
    const r = await rig();
    try {
      r.db.exec("create trigger down after insert on frontier when new.url like '%/events/' begin update frontier set lost = 3 where scan_id = new.scan_id and url = new.url; end");
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      await r.worker().drain();
      const scan = r.db.prepare("select id, state from scans order by id desc limit 1").get() as { id: number; state: string };
      expect(scan.state).toBe("completed");
      const tried = r.db.prepare("select a.status, a.reason from page_attempts a join pages p on p.id = a.page_id where a.scan_id = ? and p.url like '%/events/'").all(scan.id).map((row) => ({ ...row }));
      expect(tried).toEqual([{ status: "failed", reason: "the scanner stopped 3 times while it was on this page" }]);
      expect(r.demo.hits.get("/events/")).toBeUndefined();
      expect((r.db.prepare("select count(*) as n from page_attempts where scan_id = ? and status = 'scanned'").get(scan.id) as { n: number }).n).toBeGreaterThan(5);

      // A page read before, in a scan of what has changed: it is not opened to see whether it has.
      r.db.exec("drop trigger down");
      requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
      await r.worker().drain();
      const hits = r.demo.hits.get("/events/");
      expect(hits).toBeGreaterThan(0);
      r.db.exec("create trigger down after insert on frontier when new.url like '%/events/' begin update frontier set lost = 3 where scan_id = new.scan_id and url = new.url; end");
      requestScan(r.db, r.siteId, { type: "incremental", trigger: "user", by: "test" });
      await r.worker().drain();
      expect(r.demo.hits.get("/events/")).toBe(hits);
    } finally {
      await r.close();
    }
  }, 180_000);
});
