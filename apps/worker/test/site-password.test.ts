import { createServer } from "node:http";
import type { IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as lib from "@a11yblick/db";
import { passHeader } from "@a11yblick/scan-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keepPasses, signIn, visitorCookies } from "../../web/server/utils/site-password.ts";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// A site that stands behind one password, as Netlify's does (design §17.4),
// and a stranger's server that its pages load a picture from.
const COOKIE = "nf_visitor=inside.a-b_c==";
let password = "open sesame & more";
let failing = 0;
/** what happens as the home page is asked for from the inside */
let atHome = () => {};
const posts: string[] = [];
const paths: string[] = [];
const strangers: IncomingMessage[] = [];
const stranger = createServer((request, response) => {
  strangers.push(request);
  response.writeHead(200, { "content-type": "image/gif" }).end(Buffer.from("R0lGODlhAQABAAAAACw=", "base64"));
});
const site = createServer((request, response) => {
  const path = request.url ?? "/";
  if (request.method === "POST") {
    let body = "";
    request.on("data", (part: Buffer) => (body += part.toString()));
    request.on("end", () => {
      posts.push(body);
      if (failing-- > 0) return void response.writeHead(502).end();
      if (new URLSearchParams(body).get("password") !== password) return void response.writeHead(401, { "content-type": "text/html" }).end("<title>Password Protection</title>");
      response.writeHead(302, { location: `http://127.0.0.1:${(stranger.address() as AddressInfo).port}/after`, "set-cookie": [`${COOKIE}; Path=/; HttpOnly; Secure`, "old=; Max-Age=0"] }).end();
    });
    return;
  }
  if (!(request.headers.cookie ?? "").includes(COOKIE)) return void response.writeHead(401, { "content-type": "text/html" }).end("<!doctype html><html lang=en><title>Password Protection</title><form method=post><input type=password name=password aria-label=Password><button>Submit</button></form>");
  paths.push(`${request.method} ${path}`);
  const page = (title: string, more = "") => response.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html lang="en"><title>${title}</title><main><h1>${title}</h1>${more}<p id="seen"></p><script>document.getElementById("seen").textContent = "scripts see: [" + document.cookie + "]"; document.title += document.cookie ? " LEAK" : "";</script></main></html>`);
  if (path === "/") atHome();
  if (path === "/") return void page("Home", `<p><a href="/two">Two</a> <a href="/plan.pdf">Plan</a> <img alt="" src="http://localhost:${(stranger.address() as AddressInfo).port}/x.gif"></p>`);
  if (path === "/two" || path === "/listed") return void page(path.slice(1));
  if (path === "/robots.txt") return void response.writeHead(200, { "content-type": "text/plain" }).end(`Sitemap: http://${request.headers.host}/sitemap.xml`);
  if (path === "/sitemap.xml") return void response.writeHead(200, { "content-type": "application/xml" }).end(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>http://${request.headers.host}/listed</loc></url></urlset>`);
  if (path === "/plan.pdf") return void response.writeHead(200, { "content-type": "application/pdf", "content-length": "4" }).end(request.method === "HEAD" ? undefined : "%PDF");
  response.writeHead(404).end();
});

let r: Rig;
let id = 0;
let origin = "";
let accounts: lib.Db;
let end = () => {};
const said: Record<string, unknown>[] = [];
const policy = () => ({ allow: [new URL(origin).host] });
const times = { lookMs: 20, waitMs: 5000 };
const last = () => r.db.prepare("select state, pause_reason from scans order by id desc limit 1").get() as { state: string; pause_reason: string | null };
beforeAll(async () => {
  r = await rig();
  await Promise.all([site, stranger].map((s) => new Promise<void>((done) => s.listen(0, s === site ? "127.0.0.1" : undefined, done))));
  origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  id = lib.upsertSite(r.db, { name: "Closed", baseUrl: `${origin}/` }).id;
  accounts = lib.auth.openAuthDb(":memory:");
  end = keepPasses({ db: () => r.db, accounts, lib, say: (event) => said.push(event), enter: (kept) => signIn(kept, { policy: policy() }), lookMs: 20, againMs: 30 });
});
afterAll(async () => {
  end();
  await r.close();
  site.close();
  stranger.close();
});

describe("a site behind one password", () => {
  it("is not scanned when the password is wrong: the scan is paused, and the password page is never taken for a page", { timeout: 60_000 }, async () => {
    lib.auth.setSitePassword(accounts, id, { password: "wrong", origin });
    lib.syncPasses(r.db, lib.auth.sitesWithPassword(accounts));
    lib.requestScan(r.db, id, { type: "full", trigger: "user", by: "test" });
    await r.worker({ passTimes: times }).drain();
    expect(last()).toMatchObject({ state: "paused", pause_reason: expect.stringContaining("did not accept the password") });
    expect(r.db.prepare("select count(*) as n from pages where site_id = ?").get(id)).toEqual({ n: 0 });
    expect(posts).toHaveLength(1);
  });

  it("is scanned once it is right: robots.txt, sitemap, pages and files, and the cookie goes nowhere else", { timeout: 90_000 }, async () => {
    failing = 1; // an answer that says nothing is asked for again
    lib.auth.setSitePassword(accounts, id, { password, origin });
    lib.resumeScan(r.db, (r.db.prepare("select max(id) as id from scans").get() as { id: number }).id);
    const worker = r.worker({ passTimes: times, askFiles: true });
    await worker.drain();
    expect(last().state).toBe("completed");
    expect(r.db.prepare("select url, latest_status, title from pages where site_id = ? order by url").all(id)).toEqual([
      { url: `${origin}/`, latest_status: "scanned", title: "Home" },
      { url: `${origin}/listed`, latest_status: "scanned", title: "listed" },
      { url: `${origin}/two`, latest_status: "scanned", title: "two" },
    ]);
    expect(paths).toContain("GET /sitemap.xml");
    for (let i = 0; i < 100 && lib.fileList(r.db, id).waiting > 0; i++) {
      await worker.tick();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(lib.fileList(r.db, id).rows).toMatchObject([{ name: "plan.pdf", answer: "file", size: 4 }]);
    expect(strangers.length).toBeGreaterThan(0);
    expect(strangers.every((asked) => asked.headers.cookie === undefined)).toBe(true);
    // The redirect after the password was not followed.
    expect(strangers.map((asked) => asked.url)).not.toContain("/after");
  });

  it("leaves neither the password nor the cookie in the scan database, nor in what is logged", () => {
    expect(r.db.prepare("select * from site_passes").all()).toEqual([{ site_id: id, wanted_at: null, cookies: null, problem: null }]);
    r.db.exec("pragma wal_checkpoint(truncate)");
    const everything = readFileSync(r.dbPath).toString("latin1") + JSON.stringify([r.events, said]);
    expect(everything).not.toContain(password);
    expect(JSON.stringify([r.events, said])).not.toContain("inside.a-b_c");
    for (const { name } of r.db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as { name: string }[]) expect(JSON.stringify(r.db.prepare(`select * from "${name}"`).all())).not.toContain("inside.a-b_c");
  });

  it("one page of it can be checked", { timeout: 60_000 }, async () => {
    const check = lib.requestSpotCheck(r.db, { siteId: id, url: `${origin}/two`, by: "test" });
    await r.worker({ passTimes: times }).drain();
    expect(lib.getSpotCheck(r.db, check.id)).toMatchObject({ result: { status: "scanned", title: "two" } });
  });

  it("the password goes only to the address it was entered for, whatever the scan database says", { timeout: 60_000 }, async () => {
    const before = posts.length;
    const elsewhere = lib.upsertSite(r.db, { name: "Elsewhere", baseUrl: `http://localhost:${(site.address() as AddressInfo).port}/` }).id;
    lib.auth.setSitePassword(accounts, elsewhere, { password, origin });
    lib.syncPasses(r.db, lib.auth.sitesWithPassword(accounts));
    lib.requestScan(r.db, elsewhere, { type: "full", trigger: "user", by: "test" });
    await r.worker({ passTimes: times }).drain();
    expect(last()).toMatchObject({ state: "paused", pause_reason: expect.stringContaining("No password is saved for this site’s address") });
    expect(posts).toHaveLength(before);
  });

  it("keeps no picture that it took from the inside once the password is removed, even in the middle of a page", { timeout: 90_000 }, async () => {
    const shots = mkdtempSync(join(tmpdir(), "a11yblick-pass-"));
    const pictured = async () => {
      lib.syncPasses(r.db, [id]);
      lib.requestScan(r.db, id, { type: "full", trigger: "user", by: "test" });
      await r.worker({ passTimes: times, shots }).drain();
      return lib.homePictureAt(shots, id) !== null;
    };
    try {
      atHome = () => lib.syncPasses(r.db, []);
      expect(await pictured()).toBe(false);
      atHome = () => {};
      r.db.exec("update scans set state = 'cancelled' where state not in ('completed', 'cancelled', 'failed')");
      expect(await pictured()).toBe(true);
    } finally {
      atHome = () => {};
      rmSync(shots, { recursive: true, force: true });
    }
  });

  it("without an answer from the web app the scan is paused, not run on the password page", { timeout: 60_000 }, async () => {
    end();
    lib.requestScan(r.db, id, { type: "full", trigger: "user", by: "test" });
    await r.worker({ passTimes: { lookMs: 20, waitMs: 200 } }).drain();
    expect(last()).toMatchObject({ state: "paused", pause_reason: expect.stringContaining("in time") });
    expect(lib.passesWanted(r.db)).toEqual([]);
  });
});

describe("a scanner that has been taken over", () => {
  it("cannot have the app flood a site with sign-ins, however often it asks", async () => {
    let entered = 0;
    lib.auth.setSitePassword(accounts, id, { password, origin });
    const stop = keepPasses({ db: () => r.db, accounts, lib, say: () => {}, enter: async () => (entered++, { is: "refused" }), lookMs: 5, againMs: 200 });
    for (const until = Date.now() + 900; Date.now() < until; ) {
      lib.wantPass(r.db, id);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    stop();
    expect(entered).toBeGreaterThan(1);
    expect(entered).toBeLessThanOrEqual(5);
  });
  it("sends the cookie to the site's own address alone", () => {
    const pass = { origin: "https://docs.example.org", cookies: [{ name: "a", value: "1" }, { name: "b", value: "2" }] };
    expect(passHeader(pass, "https://docs.example.org/sitemap.xml")).toBe("a=1; b=2");
    for (const url of ["http://docs.example.org/", "https://www.docs.example.org/", "https://docs.example.org.evil.test/", "https://docs.example.org:8443/", "https://evil.test/?https://docs.example.org/", "https://docs.example.org@evil.test/"]) expect(passHeader(pass, url), url).toBeUndefined();
  });
});

describe("signing in", () => {
  const kept = () => ({ password, origin });
  it("tells a right password, a wrong one, and a site that asks for none", async () => {
    expect(await signIn(kept(), { policy: policy() })).toEqual({ is: "in", cookies: [{ name: "nf_visitor", value: "inside.a-b_c==" }] });
    expect(await signIn({ password: "no", origin }, { policy: policy() })).toEqual({ is: "refused" });
    const open = `http://127.0.0.1:${(stranger.address() as AddressInfo).port}`;
    expect(await signIn({ password, origin: open }, { policy: { allow: [new URL(open).host] } })).toEqual({ is: "open" });
  });
  it("never sends the password without https, nor to a private address", async () => {
    const before = posts.length;
    expect(await signIn(kept())).toMatchObject({ is: "later", why: expect.stringContaining("https") });
    expect(await signIn({ password, origin: "https://127.0.0.1" })).toMatchObject({ is: "later", why: expect.stringContaining("private") });
    expect(await signIn({ password, origin: "https://rebind.example" }, { policy: { resolve: async () => ["93.184.215.14", "10.0.0.8"] } })).toMatchObject({ is: "later", why: expect.stringContaining("private") });
    expect(posts).toHaveLength(before);
  });
  it("keeps only well-formed cookies, and not too many", () => {
    expect(visitorCookies(["a=1; Path=/", "a=2", "b=; Path=/", "c=x; Max-Age=0", "d=x; Expires=Thu, 01 Jan 1970 00:00:00 GMT", "e f=1", "g=x\r\nHost: y", "=z", "h=ok; Expires=Fri, 01 Jan 2100 00:00:00 GMT"])).toEqual([{ name: "a", value: "2" }, { name: "h", value: "ok" }]);
    expect(visitorCookies(Array.from({ length: 50 }, (_, i) => `c${i}=1`))).toHaveLength(10);
  });
});
