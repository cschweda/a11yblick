import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileList, requestScan, upsertSite } from "@a11yblick/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// A site whose one page links to a file that is there and one that is not (design §17.2).
let links = '<a href="/uploads/plan.pdf">The plan</a> <a href="/uploads/gone.docx">A form</a>';
const site = createServer((request, response) => {
  if (request.url === "/") response.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html lang="en"><title>One</title><main><h1>One</h1><p>${links}</p></main></html>`);
  else if (request.url === "/uploads/plan.pdf") response.writeHead(200, { "content-type": "application/pdf", "content-length": "4", "last-modified": "Mon, 14 Dec 2026 21:15:51 GMT" }).end(request.method === "HEAD" ? undefined : "%PDF");
  else response.writeHead(404).end();
});
let r: Rig;
let id = 0;
beforeAll(async () => {
  r = await rig();
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  id = upsertSite(r.db, { name: "One", baseUrl: `http://127.0.0.1:${(site.address() as AddressInfo).port}/` }).id;
});
afterAll(async () => {
  await r.close();
  site.close();
});

describe("the files a scan meets", () => {
  it("are listed with what their server says, and never opened as pages", { timeout: 60_000 }, async () => {
    const worker = r.worker({ askFiles: true });
    requestScan(r.db, id, { type: "full", trigger: "user", by: "test" });
    await worker.drain();
    for (let i = 0; i < 100 && fileList(r.db, id).waiting > 0; i++) {
      await worker.tick();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const list = fileList(r.db, id, { sort: "name" });
    expect(list).toMatchObject({ files: 2, broken: 1, waiting: 0, pagesRead: 1, pagesInAll: 1 });
    expect(list.rows).toMatchObject([
      { name: "gone.docx", kind: "word", answer: "missing", httpStatus: 404 },
      { name: "plan.pdf", kind: "pdf", answer: "file", size: 4, modifiedAt: "2026-12-14T21:15:51.000Z", pages: 1 },
    ]);
  });

  it("are noted for a page an incremental scan finds unchanged", { timeout: 60_000 }, async () => {
    // As it is on the day this version arrives: pages scanned before, and no links read.
    r.db.exec("delete from files; update pages set links_read_at = null");
    requestScan(r.db, id, { type: "incremental", trigger: "user", by: "test" });
    await r.worker().drain();
    expect(r.db.prepare("select reason from frontier where scan_id = (select max(id) from scans) and url like '%/'").get()).toMatchObject({ reason: "unchanged since its last scan" });
    expect(fileList(r.db, id)).toMatchObject({ files: 2, pagesRead: 1 });
  });

  it("leave the list when the page no longer links to them", { timeout: 60_000 }, async () => {
    links = "No files now.";
    requestScan(r.db, id, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    expect(fileList(r.db, id)).toMatchObject({ files: 0, pagesRead: 1 });
  });
});
