import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dueFiles, fileList, recordFiles, requestScan, upsertSite } from "@a11yblick/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { proxyTransport } from "../src/proxy-transport.ts";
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

  it("are not on the list when the page has the link but does not show it", { timeout: 60_000 }, async () => {
    const f = (n: string) => `<a href="/uploads/${n}.pdf">${n}</a>`;
    links = `${f("shown")} <span style="opacity:0">${f("fades-in")}</span> <a href="/uploads/image.pdf"><img alt="Report" width="40" height="40" style="float:left" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></a>
      <span hidden>${f("not-shown")}</span> <span style="visibility:hidden">${f("invisible")}</span> <a href="/uploads/empty.pdf"></a> <!-- ${f("comment")} -->
      <details><summary>More</summary>${f("closed-section")}</details> <details hidden><summary>More</summary>${f("lost-section")}</details>
      <div role="tablist"><button role="tab" id="t2" aria-controls="p2">Two</button></div><div role="tabpanel" id="p2" aria-labelledby="t2" style="display:none">${f("tab")} <span hidden>${f("hidden-in-tab")}</span> <button aria-expanded="false" aria-controls="p3">In</button><div id="p3" hidden>${f("section-in-tab")}</div></div>
      <h3><button aria-expanded="false">Forms</button></h3><div hidden>${f("accordion")}</div>
      <button hidden aria-controls="p4">No way in</button><div id="p4" hidden>${f("no-way-in")}</div>
      <div id="p5" hidden><button aria-controls="p5">Close</button>${f("closed-from-inside")}</div>
      <details>${f("no-summary")}</details> <details><summary style="display:none">More</summary>${f("lost-summary")}</details>
      <button popovertarget="p6">More</button><div popover id="p6">${f("popover")}</div>
      <div><button aria-expanded="false" aria-controls="menu">Menu</button></div><div hidden>${f("after-menu")}</div>
      <img usemap="#m" width="50" height="50" alt="Map" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><map name="m"><area href="/uploads/map.pdf" alt="Area" shape="rect" coords="0,0,50,50"></map>`;
    const names = (hidden: boolean) => fileList(r.db, id, { sort: "name", hidden }).rows.map((x) => x.name.replace(".pdf", ""));
    for (const type of ["full", "incremental"] as const) {
      requestScan(r.db, id, { type, trigger: "user", by: "test" });
      await r.worker().drain();
      expect(names(false)).toEqual(["accordion", "closed-section", "fades-in", "image", "map", "no-summary", "popover", "section-in-tab", "shown", "tab"]);
      expect(names(true)).toEqual(["after-menu", "closed-from-inside", "empty", "hidden-in-tab", "invisible", "lost-section", "lost-summary", "no-way-in", "not-shown"]);
    }
  });

  it("leave the list when the page no longer links to them", { timeout: 60_000 }, async () => {
    links = "No files now.";
    requestScan(r.db, id, { type: "full", trigger: "user", by: "test" });
    await r.worker().drain();
    expect(fileList(r.db, id)).toMatchObject({ files: 0, pagesRead: 1 });
  });
});

describe("a file whose server cannot be reached", () => {
  const through = async (status: number | null) => {
    const own = await rig();
    const proxy = createServer().on("connect", (_, socket) => void socket.end(`HTTP/1.1 ${status} No\r\n\r\n`));
    await new Promise<void>((done) => proxy.listen(0, "127.0.0.1", done));
    const address = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
    if (status === null) await new Promise((done) => proxy.close(done));
    const page = own.db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://x.test/', '', '') returning id").get(own.siteId) as { id: number };
    recordFiles(own.db, own.siteId, page.id, ["https://files.test/a.pdf"]);
    const worker = own.worker({ askFiles: true, browser: { sandbox: false, proxy: address }, net: { transport: proxyTransport(address) } });
    await worker.tick();
    await worker.stop();
    const waiting = dueFiles(own.db, 1).length;
    await own.close();
    proxy.close();
    return waiting;
  };
  it("waits until tomorrow, so that it holds up no other", async () => expect(await through(502)).toBe(0));
  it("is noted when the site's own error speaks of a proxy that is away", async () => {
    const own = await rig();
    const page = own.db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://x.test/', '', '') returning id").get(own.siteId) as { id: number };
    recordFiles(own.db, own.siteId, page.id, ["https://files.test/a.pdf"]);
    const transport = async () => Promise.reject(new Error("altnames: DNS:ECONNREFUSED.the egress proxy answered 503.test"));
    const worker = own.worker({ askFiles: true, browser: { sandbox: false, proxy: "http://127.0.0.1:9" }, net: { transport } });
    await worker.tick();
    await worker.stop();
    expect(dueFiles(own.db, 1)).toEqual([]);
    await own.close();
  });
  it("is still to be asked when it was the scanner's own proxy that was away", async () => {
    expect(await through(null)).toBe(1);
    expect(await through(503)).toBe(1);
  });
});
