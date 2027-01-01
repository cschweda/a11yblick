import { spawn, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cancelRequest, recordElsewhere, recordFiles, auth, createSite, deleteSite, finishScan, holdScan, openDb, requestScan, saveHomePicture, saveProofPicture, startScan, storePage } from "@a11yblick/db";
import { loadRuleMap } from "@a11yblick/scan-core";
import config from "../../../a11yblick.config.ts";
import type { Db } from "@a11yblick/db";

// The built app, started on this machine against an empty instance, and
// asked what each kind of visitor may do (AGENTS.md rule 10, design §10.2).

const web = fileURLToPath(new URL("../", import.meta.url));
let server: ChildProcess;
let origin = "";
let dir = "";
let db: Db;
let accounts: Db;
let siteA = 0;
let siteB = 0;
let setupToken = "";
const log: string[] = [];

interface Who {
  cookie: string;
  csrf: string;
}
const who: Record<"admin" | "editor" | "viewer", Who> = { admin: { cookie: "", csrf: "" }, editor: { cookie: "", csrf: "" }, viewer: { cookie: "", csrf: "" } };

/** The address of a screen with a number in it leads on to the one with the site's short name, and that is the screen to look at (`stay` stays at the first). */
const call = async (path: string, options: { as?: Who; method?: string; body?: unknown; headers?: Record<string, string>; origin?: string | null; stay?: boolean } = {}): Promise<Response> => {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { ...(options.body !== undefined ? { "content-type": "application/json" } : {}) };
  if (method !== "GET" && options.origin !== null) headers.origin = options.origin ?? origin;
  if (options.as) {
    headers.cookie = options.as.cookie;
    if (method !== "GET") headers["x-csrf-token"] = options.as.csrf;
  } else if (method !== "GET") headers["x-a11yblick"] = "1";
  const res = await fetch(`${origin}${path}`, { method, headers: { ...headers, ...options.headers }, redirect: "manual", ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) });
  const to = res.headers.get("location") ?? "";
  return !options.stay && options.as && /^\/sites\/(?!\d+(\/|$))/.test(to) ? call(to, { ...options, stay: true }) : res;
};

/**
 * A code this person's phone would show now. Everyone must have one, so whoever has none is given it here, straight in the database:
 * how it is set up through the app has tests of its own. No code works twice; for the tests about other things the last one is forgotten.
 */
const secrets = new Map<number, string>();
function phone(id: number): string {
  if (!auth.twoStepState(accounts, id).on) {
    const { secret } = auth.beginTwoStep(accounts, id);
    auth.confirmTwoStep(accounts, id, auth.codeAt(secret, new Date()));
    secrets.set(id, secret);
  }
  accounts.prepare("update two_step set last_step = 0 where user_id = ?").run(id);
  return auth.codeAt(secrets.get(id)!, new Date());
}
const idOf = (email: string) => (accounts.prepare("select id from users where email = ?").get(email) as { id: number }).id;
const holderOf = (as: Who) => (accounts.prepare("select user_id as id from sessions where token_hash = ?").get(createHash("sha256").update(as.cookie.split("=")[1]!).digest("hex")) as { id: number }).id;
/** Signed in as everybody has to be: with the password and a code. */
const signIn = (email: string, password: string) => enterWith({ email, password, code: phone(idOf(email)) });
/** Signed in with the password alone, by somebody who has not set up the second step: their own account page opens, and nothing else. */
const signInAlone = (email: string, password: string) => enterWith({ email, password });
async function enterWith(body: Record<string, string>): Promise<Who> {
  const res = await call("/api/auth/login", { method: "POST", body });
  expect(res.status, await res.clone().text()).toBe(200);
  const cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
  const me = (await (await call("/api/auth/me", { as: { cookie, csrf: "" } })).json()) as { csrf: string };
  return { cookie, csrf: me.csrf };
}

/** Says again who they are, as before a change to other people's accounts. */
const again = async (as: Who, password: string, code: string | null = phone(holderOf(as))) => (await call("/api/auth/confirm", { as, method: "POST", body: { password, code } })).status;
/** Sets up the second step through the app, as a person does. The session that began it is over then: this is the one that takes its place. */
async function setUp(as: Who, password: string): Promise<Who & { secret: string; codes: string[] }> {
  const begun = (await (await call("/api/auth/two-step", { as, method: "POST", body: { do: "begin", password } })).json()) as { key: string };
  const secret = begun.key.replaceAll(" ", "");
  const id = holderOf(as);
  const on = await call("/api/auth/two-step", { as, method: "POST", body: { do: "confirm", code: auth.codeAt(secret, new Date()) } });
  expect(on.status).toBe(200);
  secrets.set(id, secret);
  const said = (await on.json()) as { codes: string[]; csrf: string };
  return { cookie: on.headers.getSetCookie()[0]!.split(";")[0]!, csrf: said.csrf, secret, codes: said.codes };
}
/** A superadmin of their own, for a test after one in which the first has used up their tries. */
async function another(name: string): Promise<Who> {
  const password = "copper willow sextant 64 plume";
  await auth.createUser(accounts, { email: `${name}@example.org`, name: "Rae Stone", role: "superadmin", password });
  const as = await signIn(`${name}@example.org`, password);
  expect(await again(as, password)).toBe(200);
  return as;
}

const PASSWORD = { admin: "orchard kettle violin 41 meadow", editor: "lantern pebble harbor 77 quilt", viewer: "thimble canyon marble 12 fennel" };

beforeAll(async () => {
  const built = spawnSync("pnpm", ["--filter", "@a11yblick/web", "build"], { cwd: join(web, "../.."), stdio: ["ignore", "ignore", "pipe"] });
  if (built.status !== 0) throw new Error(`the web app did not build: ${built.stderr}`);
  dir = mkdtempSync(join(tmpdir(), "a11yblick-web-"));
  db = openDb(join(dir, "a11yblick.db"));
  siteA = createSite(db, { name: "Site A", baseUrl: "https://a.example.org/" }).id;
  siteB = createSite(db, { name: "Site B", baseUrl: "https://b.example.org/" }).id;
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
  origin = `http://localhost:${port}`;
  server = spawn(process.execPath, ["--import", new URL("../../../corpus/lib/no-netlify.mjs", import.meta.url).href, join(web, ".output/server/index.mjs")], {
    cwd: web,
    env: { PATH: process.env.PATH ?? "", A11YBLICK_APP_DIR: web, A11YBLICK_DB: join(dir, "a11yblick.db"), A11YBLICK_ACCOUNTS_DB: join(dir, "accounts.db"), A11YBLICK_BACKUPS: join(dir, "backups"), NITRO_HOST: "localhost", NITRO_PORT: String(port), A11YBLICK_URL: origin, A11YBLICK_HELP_NAME: "Example Desk" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [server.stdout!, server.stderr!]) stream.on("data", (chunk: Buffer) => log.push(chunk.toString()));
  for (let i = 0; i < 150; i++) {
    if (await fetch(`${origin}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  // The app's first backup began when it started. Tests below lock its folder and tamper with the database, and it would rightly fail.
  const nightly = join(dir, "backups", "nightly");
  const taken = () => existsSync(nightly) && readdirSync(nightly).some((name) => name.endsWith(".db.gz"));
  for (let i = 0; i < 300 && !taken(); i++) await new Promise((done) => setTimeout(done, 100));
  expect(taken(), log.filter((line) => line.includes("backup")).join("")).toBe(true);
  setupToken = /setup\?token=([\w-]+)/.exec(log.join(""))?.[1] ?? "";
  accounts = auth.openAuthDb(join(dir, "accounts.db"));
}, 120_000);

afterAll(() => {
  server?.kill();
  accounts?.close();
  db?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("before anyone has an account", () => {
  it("prints a one-time setup link, and sends every page to setup", async () => {
    expect(setupToken.length).toBeGreaterThan(20);
    const res = await call("/");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/setup");
  });

  it("answers /health with one word for the whole, one for each part, the version and the time, and nothing else", async () => {
    const res = await call("/health");
    const said = (await res.json()) as { status: string; degraded?: string[]; systems: { id: string; label: string; ok: boolean | null; state: string }[] };
    // No scanner runs beside this test, which is a fault to report and no outage: 200, and the word a monitor looks for.
    expect(res.status).toBe(200);
    expect(Object.keys(said).sort()).toEqual(["checked_at", "degraded", "status", "systems", "version"]);
    expect(said.status).toBe("degraded");
    expect(said.degraded).toContain("scanner");
    expect(said.systems.map((s) => s.id)).toEqual(["web", "database", "scanner", "backup", "disk"]);
    for (const system of said.systems) expect(Object.keys(system).sort()).toEqual(["id", "label", "ok", "state"]);
    expect(JSON.stringify(said)).not.toContain(dir);
    // Uptime monitors ask with HEAD; a 404 there would report a working app as down.
    expect((await fetch(`${origin}/health`, { method: "HEAD" })).status).toBe(200);
    expect((await fetch(`${origin}/health`, { method: "POST", body: "{}" })).status).toBe(405);
  });

  it("does not call backups that cannot be read an outage, which would undo an update", async () => {
    const folder = join(dir, "backups");
    const had = existsSync(folder);
    mkdirSync(folder, { recursive: true });
    const mode = statSync(folder).mode;
    chmodSync(folder, 0o000);
    try {
      const res = await call("/health");
      expect(res.status).toBe(200);
      expect(((await res.json()) as { degraded: string[] }).degraded).toContain("backup");
    } finally {
      chmodSync(folder, mode);
      if (!had) rmSync(folder, { recursive: true, force: true });
    }
  });

  it("refuses setup without the token, and a weak password with it", async () => {
    expect((await call("/api/auth/setup", { method: "POST", body: { token: "wrong", email: "a@example.org", name: "A", password: PASSWORD.admin } })).status).toBe(400);
    const weak = await call("/api/auth/setup", { method: "POST", body: { token: setupToken, email: "admin@example.org", name: "Ada Admin", password: "password1234" } });
    expect(weak.status).toBe(400);
    expect(auth.userCount(accounts)).toBe(0);
  });

  it("makes the first admin once; the link is then dead", async () => {
    const res = await call("/api/auth/setup", { method: "POST", body: { token: setupToken, email: "admin@example.org", name: "Ada Admin", password: PASSWORD.admin } });
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()[0]).toMatch(/HttpOnly/i);
    expect(res.headers.getSetCookie()[0]).toMatch(/Secure/i);
    expect(res.headers.getSetCookie()[0]).toMatch(/SameSite=Lax/i);
    expect((await call("/api/auth/setup", { method: "POST", body: { token: setupToken, email: "b@example.org", name: "B", password: PASSWORD.editor } })).status).toBe(400);
    expect(auth.userCount(accounts)).toBe(1);
    who.admin = await signInAlone("admin@example.org", PASSWORD.admin);
  });

  it("gives a superadmin without two-step sign-in their own account page, to set it up, and nothing else", async () => {
    for (const path of ["/", "/security", "/admin", `/sites/${siteA}`, "/trust"]) {
      const res = await call(path, { as: who.admin });
      expect([res.status, res.headers.get("location")], path).toEqual([302, "/account"]);
    }
    for (const path of ["/api/sites", `/api/sites/${siteA}`, "/api/admin/users", "/api/admin/ledger", "/api/export/report.csv", "/api/status", "/api/status/stream"]) expect((await call(path, { as: who.admin })).status, path).toBe(403);
    expect((await call("/api/sites", { as: who.admin, method: "POST", body: { name: "No", baseUrl: "https://no.example.org/" } })).status).toBe(403);
    const page = await call("/account", { as: who.admin });
    expect(page.status).toBe(200);
    expect(await page.text()).toMatch(/One step is left: connect your phone/);
    expect((await call("/api/auth/me", { as: who.admin })).status).toBe(200);
    expect((await call("/api/auth/two-step", { as: who.admin })).status).toBe(200);
    // Set up, everything opens, in a session that takes the place of this one.
    const before = who.admin;
    who.admin = await setUp(before, PASSWORD.admin);
    expect((await call("/api/sites", { as: who.admin })).status).toBe(200);
    expect((await call("/api/auth/me", { as: before })).status).toBe(401);
  });
});

describe("compression", () => {
  const raw = async (path: string, headers: Record<string, string>, method = "GET") => {
    const { request } = await import("node:http");
    return new Promise<{ headers: Record<string, string | string[] | undefined>; body: Buffer }>((done, no) => {
      const ask = request(`${origin}${path}`, { method, headers }, (res) => {
        const parts: Buffer[] = [];
        res.on("data", (part: Buffer) => parts.push(part));
        res.on("end", () => done({ headers: res.headers, body: Buffer.concat(parts) }));
      });
      ask.on("error", no);
      ask.end();
    });
  };

  it("sends the app's own scripts and styles compressed, the same once unpacked, and kept by the browser", async () => {
    const { brotliDecompressSync, gunzipSync } = await import("node:zlib");
    const page = await (await call("/login")).text();
    const files = [/\/_nuxt\/[\w.-]+\.js/, /\/_nuxt\/[\w.-]+\.css/].map((p) => p.exec(page)![0]);
    for (const file of files) {
      const plain = await raw(file, {});
      expect(plain.headers["content-encoding"]).toBeUndefined();
      expect(Number(plain.headers["content-length"])).toBe(plain.body.length);
      for (const [accept, encoding, unpack] of [["gzip", "gzip", gunzipSync], ["gzip, deflate, br, zstd", "br", brotliDecompressSync]] as const) {
        const packed = await raw(file, { "accept-encoding": accept });
        expect(packed.headers["content-encoding"]).toBe(encoding);
        expect(packed.headers.vary).toMatch(/Accept-Encoding/i);
        expect(packed.headers["cache-control"]).toBe(plain.headers["cache-control"]);
        expect(packed.headers["cache-control"]).toMatch(/immutable/);
        expect(packed.headers["content-type"]).toBe(plain.headers["content-type"]);
        expect(Number(packed.headers["content-length"])).toBe(packed.body.length);
        expect(packed.body.length).toBeLessThan(plain.body.length / 2);
        expect(unpack(packed.body).equals(plain.body)).toBe(true);
        const head = await raw(file, { "accept-encoding": accept }, "HEAD");
        expect([head.headers["content-encoding"], head.headers["content-length"], head.body.length]).toEqual([encoding, packed.headers["content-length"], 0]);
      }
    }
  });

  it("never compresses a page or an answer by itself: they hold the session's CSRF token", async () => {
    for (const from of ["cross-site", "same-site", "none", "same-origin"]) {
      for (const path of ["/", "/api/auth/me", "/api/sites"]) {
        const answer = await raw(path, { cookie: who.admin.cookie, "accept-encoding": "gzip, br", "sec-fetch-site": from });
        expect(answer.headers["content-encoding"], `${path} ${from}`).toBeUndefined();
      }
    }
    expect((await raw("/", { cookie: who.admin.cookie })).body.toString()).toContain(who.admin.csrf);
  });
});

describe("the public summary", () => {
  it("does not exist until an admin turns it on", async () => {
    expect((await call("/api/public/summary/a")).status).toBe(401);
    expect((await call("/summary/a")).headers.get("location")).toMatch(/^\/login/);
    expect((await call("/api/public/summary")).status).toBe(401);
    const page = await call("/summary");
    expect(page.status).toBe(302);
    expect(page.headers.get("location")).toMatch(/^\/login/);
    expect((await call("/api/admin/public", { method: "PUT", body: { enabled: true } })).status).toBe(401);
  });

  it("is turned on by an admin only, and then shows scores and nothing else", async () => {
    const res = await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: true, owner: "Example Agency", contactName: "Ada Admin", contactEmail: "ada@example.org", sites: [siteA] } });
    expect(res.status).toBe(200);
    const open = await call("/api/public/summary");
    expect(open.status).toBe(200);
    const body = (await open.json()) as { sites: Record<string, unknown>[]; contact: unknown };
    expect(body.sites.map((s) => s.name)).toEqual(["Site A"]);
    expect(Object.keys(body.sites[0]!).sort()).toEqual(["address", "change", "elsewhere", "embedded", "failed", "files", "first", "held", "lastScanAt", "name", "noScore", "onlyParts", "pages", "pagesBeyond", "pagesNotRead", "pagesSetAside", "partsLeftOut", "passed", "picture", "pictureSuppliedAt", "provisional", "robotsLeftOut", "scans", "score", "scoredSince", "slug", "splits", "tags", "trend", "waiting", "wholeSite"]);
    // This instance names a help desk: the person saved as the contact is given nowhere, and the desk is.
    expect(body.contact).toEqual({ name: "", email: "" });
    const shownToAll = await (await call("/summary")).text();
    expect(shownToAll).not.toMatch(/Ada Admin|ada@example\.org/);
    expect(await (await call("/api/admin/public", { as: who.admin })).text()).not.toMatch(/Ada Admin|ada@example\.org/);
    for (const path of ["/summary", "/login", "/trust", "/status"]) expect(await (await call(path)).text(), path).toContain("file a ticket with Example Desk");
    expect((await call("/summary")).status).toBe(200);
    const front = await call("/");
    expect(front.status).toBe(302);
    expect(front.headers.get("location")).toBe("/summary");
    // The two pages that say how it is measured open with it, and carry none of the instance's data.
    expect((await call("/trust")).status).toBe(200);
    expect((await call("/proof")).status).toBe(200);
    const proof = (await (await call("/api/public/proof")).json()) as Record<string, unknown>;
    expect(Object.keys(proof).sort()).toEqual(["act", "real", "traps"]);
    expect(proof.real).toEqual([]); // no page is shown until one is chosen
    const unknown = await call("/api/admin/public", { as: who.admin, method: "PUT", body: { proofPages: ["https://nowhere.example.org/"] } });
    expect(unknown.status).toBe(400);
    expect(JSON.stringify(proof)).not.toContain("Site A");
    // Score verification: what was done to the scanner, and counts of the last comparison. What concerns people's passes needs a sign-in.
    expect((await call("/verification")).status).toBe(200);
    const verified = (await (await call("/api/public/verification")).json()) as { report: object };
    expect(Object.keys(verified).sort()).toEqual(["record", "report"]);
    expect(Object.keys(verified.report).sort()).toEqual(["breakages", "by", "outside"]);
    expect(await (await call("/verification")).text()).not.toMatch(/Site A|Passes given by a person|contrastCheck|measured again on/);
    expect((await call("/api/verification")).status).toBe(401);
    const forReader = await call("/api/verification", { as: who.admin });
    expect(forReader.status, await forReader.clone().text()).toBe(200);
    const signedIn = (await forReader.json()) as { passes: Record<string, number> };
    expect(Object.keys(signedIn.passes).sort()).toEqual(["focusClear", "focusFaint", "judged", "measured", "measuredBelow", "measuredEarlier", "people", "total"]);
    expect((await call("/technical")).status).toBe(200);
    const built = await call("/built");
    expect(built.status).toBe(200);
    const words = await built.text();
    expect(words).toContain("with the help of an AI coding assistant");
    expect(words).not.toContain("Site A");
    const about = await call("/api/public/trust");
    expect(about.status).toBe(200);
    expect(Object.keys((await about.json()) as object).sort()).toEqual(["exceptions", "proof", "version"]);
    // The sign-in page's figures are totals: nothing in them tells one site from another.
    const figures = await call("/api/public/figures");
    expect(figures.status).toBe(200);
    const totals = (await figures.json()) as Record<string, unknown>;
    expect(Object.keys(totals).sort()).toEqual(["at", "checks", "files", "pages", "since", "tests", "traps"]);
    for (const key of ["checks", "files", "pages"]) expect(typeof totals[key], key).toBe("number");
    expect((await call("/api/public/figures", { method: "POST", body: {} })).status).not.toBe(200);
    // Status says up or down and nothing else.
    const status = await call("/api/public/status");
    expect(status.status).toBe(200);
    const said = (await status.json()) as { parts: Record<string, string> };
    expect(Object.keys(said).sort()).toEqual(["at", "level", "ok", "parts", "scanning", "version"]);
    // The full status is for people who have signed in.
    expect((await call("/api/status")).status).toBe(401);
    expect(Object.keys(said.parts).sort()).toEqual(["backup", "database", "disk", "web", "worker"]);
    expect((await call("/status")).status).toBe(200);
    // The ledger and the answers for auditors are an admin's.
    for (const path of ["/api/admin/evidence", "/api/admin/ledger", "/api/admin/ledger/export", "/api/admin/questions/score?site=1", "/api/admin/questions/score/export?site=1"]) expect((await call(path)).status, path).toBe(401);
    // Security does not: it needs a sign-in, like everything else.
    expect((await call("/security")).headers.get("location")).toMatch(/^\/login/);
    expect((await call("/api/security")).status).toBe(401);
    expect((await call("/api/security", { as: who.admin })).status).toBe(200);
    // It is read-only, and it opens nothing else.
    expect((await call("/api/public/summary", { method: "POST", body: {} })).status).toBe(401);
    for (const path of ["/api/sites", `/api/sites/${siteA}`, `/api/sites/${siteA}/record`, `/api/sites/${siteA}/evidence`, `/api/sites/${siteA}/scanning`, `/api/sites/${siteA}/export/report.csv`, "/api/export/report.csv", "/api/trust", "/api/admin/public"]) expect((await call(path)).status, path).toBe(401);
  });

  it("gives each chosen site a page of its own, with the summary's figures and nothing more, and can change nothing", async () => {
    const all = (await (await call("/api/public/summary")).json()) as { sites: Record<string, unknown>[] } & Record<string, unknown>;
    const { sites, ...rest } = all;
    const own = await call("/api/public/summary/a");
    expect(own.status).toBe(200);
    expect(await own.json()).toEqual({ ...rest, site: sites[0] });
    const page = await call("/summary/a");
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Site A: website accessibility");
    expect(html).toContain('content="noindex"');
    expect(html).not.toMatch(/Ada Admin|ada@example\.org|Site B/);
    expect(await (await call("/summary")).text()).toContain('href="/summary/a"');
    // One that is not on the summary answers as one that does not exist, word for word.
    const [hidden, nobody] = await Promise.all(["b", "nobody"].map(async (n) => { const res = await call(`/api/public/summary/${n}`); return [res.status, (await res.text()).replaceAll(`/${n}"`, "")]; }));
    expect(hidden).toEqual(nobody);
    expect(hidden![0]).toBe(404);
    for (const n of ["b", "nobody"]) expect((await call(`/summary/${n}`)).status, n).toBe(404);
    // Anyone can make up a name: it must not fill the server's log.
    const lines = log.length;
    for (let i = 0; i < 5; i++) expect(await (await call(`/summary/made-up-${i}`)).text()).toContain("404");
    await new Promise((done) => setTimeout(done, 100));
    expect(log.slice(lines).join("")).toBe("");
    // What is not a short name opens nothing, and nothing under a site's page does.
    for (const path of ["/api/public/summary/A", `/api/public/summary/${"a".repeat(41)}`, "/api/public/summary/a/issues", "/api/public/summary/..%2fsites", "/api/public/summary/a%00"]) expect([400, 401, 404], path).toContain((await call(path)).status);
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) for (const path of ["/api/public/summary/a", "/summary/a"]) expect((await call(path, { method, body: {} })).status, `${method} ${path}`).not.toBe(200);
    expect(await (await call("/api/public/summary/a")).json()).toEqual({ ...rest, site: sites[0] });
  });

  it("gives the picture of a chosen site's home page, and of no other site", async () => {
    const jpeg = Buffer.from("ffd8ffe000104a464946", "hex");
    for (const id of [siteA, siteB]) saveHomePicture(join(dir, "screenshots"), id, jpeg);
    const shown = await call(`/api/public/picture/${siteA}`);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await shown.arrayBuffer()).equals(jpeg)).toBe(true);
    for (const id of [siteB, 999_999]) expect((await call(`/api/public/picture/${id}`)).status, String(id)).toBe(404);
    expect((await call(`/api/public/picture/${siteA}`, { method: "POST", body: {} })).status).toBe(401);
    for (const id of [siteA, siteB]) expect((await call(`/api/sites/${id}/picture`)).status).toBe(401);
    expect((await call("/api/pages/1/shot")).status).toBe(401);
  });

  it("shows a picture an admin supplied in place of the scan's, says so, and goes back when it is removed", async () => {
    const { width, height } = config.instance.ownPicture;
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 7, 7]), Buffer.from([0xff, 0xd9])]);
    const put = (as: Who | undefined, body: unknown, site = siteA) => call(`/api/sites/${site}/picture`, { as, method: "PUT", body });
    const good = { jpeg: jpeg.toString("base64") };
    // As it is kept: with a plain header of the app's own.
    const kept = Buffer.concat([jpeg.subarray(0, 2), Buffer.from("ffe000104a46494600010100000100010000", "hex"), jpeg.subarray(2)]);
    // Nobody but an admin, though an editor or auditor may see the site.
    expect((await put(undefined, good)).status).toBe(401);
    for (const as of [who.viewer, who.editor]) for (const body of [good, { remove: true }]) expect((await put(as, body)).status).toBe(403);
    const shown = async () => Buffer.from(await (await call(`/api/public/picture/${siteA}`)).arrayBuffer());
    const before = await shown();
    for (const body of [{}, { jpeg: 7 }, { jpeg: Buffer.from("<svg onload='alert(1)'/>").toString("base64") }, []]) expect((await put(who.admin, body)).status).toBe(400);
    expect((await shown()).equals(before)).toBe(true);
    const said = async () => ((await (await call("/api/public/summary")).json()) as { sites: { pictureSuppliedAt: string | null }[] }).sites[0]!.pictureSuppliedAt;
    expect(await said()).toBeNull();
    expect((await put(who.admin, good)).status).toBe(200);
    expect((await shown()).equals(kept)).toBe(true);
    expect(await said()).toMatch(/^\d{4}-/);
    // A scan's new picture does not take its place, and a site that is not on the summary shows neither.
    saveHomePicture(join(dir, "screenshots"), siteA, before);
    expect((await shown()).equals(kept)).toBe(true);
    expect((await put(who.admin, good, siteB)).status).toBe(200);
    expect((await call(`/api/public/picture/${siteB}`)).status).toBe(404);
    for (const id of [siteA, siteB]) expect((await put(who.admin, { remove: true }, id)).status).toBe(200);
    expect((await shown()).equals(before)).toBe(true);
    expect(await said()).toBeNull();
  });

  it("drops a deleted site at once, not when the kept copy runs out", async () => {
    const gone = createSite(db, { name: "Site Gone", baseUrl: "https://gone.example.org/" }).id;
    expect((await call("/api/admin/public", { as: who.admin, method: "PUT", body: { sites: [siteA, gone] } })).status).toBe(200);
    const names = async () => ((await (await call("/api/public/summary")).json()) as { sites: { name: string }[] }).sites.map((s) => s.name).sort();
    expect(await names()).toEqual(["Site A", "Site Gone"]);
    deleteSite(db, gone);
    expect(await names()).toEqual(["Site A"]);
  });

  it("closes at once when turned off", async () => {
    // Taking a site off is seen at once, not when a kept copy runs out.
    expect((await call("/api/admin/public", { as: who.admin, method: "PUT", body: { sites: [] } })).status).toBe(200);
    expect(((await (await call("/api/public/summary")).json()) as { sites: unknown[] }).sites).toEqual([]);
    expect((await call("/api/public/summary/a")).status).toBe(404);
    expect((await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: false } })).status).toBe(200);
    expect((await call("/api/public/summary")).status).toBe(401);
    expect((await call("/api/public/summary/a")).status).toBe(401);
    expect((await call("/summary/a")).headers.get("location")).toMatch(/^\/login/);
    expect((await call(`/api/public/picture/${siteA}`)).status).toBe(401);
    expect((await call("/")).headers.get("location")).toMatch(/^\/login/);
  });
});

describe("one account asking for too much", () => {
  it("may hold only so many live status streams open", async () => {
    const most = config.instance.liveStreamsPerAccount;
    // The response is held too: one that nothing holds may be cleaned up at any moment, which closes its stream.
    const held: { stop: AbortController; res: Response }[] = [];
    const open = async () => {
      const stop = new AbortController();
      const res = await fetch(`${origin}/api/status/stream`, { headers: { cookie: who.admin.cookie }, signal: stop.signal });
      if (res.status === 200) held.push({ stop, res });
      else await res.body?.cancel();
      return res.status;
    };
    for (let i = 0; i < most; i++) expect(await open()).toBe(200);
    expect(await open()).toBe(429);
    // Closing one makes room for one.
    held.pop()!.stop.abort();
    let again = 429;
    for (let i = 0; i < 40 && again !== 200; i++) {
      await new Promise((done) => setTimeout(done, 100));
      again = await open();
    }
    expect(again).toBe(200);
    for (const { stop } of held) stop.abort();
  });

  it("gets an empty list for a page number without end, not an error", async () => {
    for (const path of [`/api/sites/${siteA}/issues?page=1e300`, `/api/sites/${siteA}/pages?page=1e300`, `/api/sites/${siteA}/scans?page=1e300`, "/api/admin/ledger?offset=1e300&limit=2.5"]) expect((await call(path, { as: who.admin })).status, path).toBe(200);
  });
});

describe("a start that finds the database busy", () => {
  it("still puts the page's nonce, the backups and the checkpoints in place", async () => {
    const other = mkdtempSync(join(tmpdir(), "a11yblick-busy-"));
    const scan = openDb(join(other, "a11yblick.db"));
    auth.openAuthDb(join(other, "accounts.db")).close();
    // Whoever has the scan database (the worker's container, a long write) keeps it.
    scan.exec("begin immediate");
    const said: string[] = [];
    const at = Number(new URL(origin).port) + 1;
    const second = spawn(process.execPath, [join(web, ".output/server/index.mjs")], {
      cwd: web,
      env: { PATH: process.env.PATH ?? "", A11YBLICK_APP_DIR: web, A11YBLICK_DB: join(other, "a11yblick.db"), A11YBLICK_ACCOUNTS_DB: join(other, "accounts.db"), A11YBLICK_BACKUPS: join(other, "backups"), NITRO_HOST: "localhost", NITRO_PORT: String(at) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    second.stdout!.on("data", (chunk: Buffer) => said.push(chunk.toString()));
    try {
      let up = false;
      for (let i = 0; i < 200 && !up; i++) {
        up = await fetch(`http://localhost:${at}/health`).then((r) => r.ok, () => false);
        if (!up) await new Promise((done) => setTimeout(done, 100));
      }
      expect(up).toBe(true);
      expect(said.join("")).toContain("start-job-failed");
      expect(said.join("")).toContain("/setup?token=");
      const html = await (await fetch(`http://localhost:${at}/setup`)).text();
      const scripts = html.match(/<script[^>]*>/g) ?? [];
      expect(scripts.length).toBeGreaterThan(0);
      for (const script of scripts) expect(script).toContain("nonce=");
    } finally {
      // Gone before the lock is: else it takes the backup it waited for, in the folder being deleted.
      const gone = new Promise((done) => second.once("exit", done));
      if (second.exitCode === null && second.signalCode === null) {
        second.kill();
        await gone;
      }
      scan.exec("rollback");
      scan.close();
      rmSync(other, { recursive: true, force: true });
    }
  }, 40_000);
});

describe("text that reads like a script", () => {
  it("stays text, while every script of the page carries the nonce", async () => {
    const name = "<script>alert(1)</script> & “co”";
    const id = createSite(db, { name, baseUrl: "https://script.example.org/" }).id;
    try {
      // Reports shared by link are read with no sign-in.
      const shared = await Promise.all(["images", "others"].map(async (report) => new URL(((await (await call(`/api/sites/${id}/shared`, { as: who.admin, method: "POST", body: { report } })).json()) as { link: string }).link).pathname));
      // A pasted note is the text most likely to hold such a thing.
      expect((await call(`/api/sites/${id}/notes`, { as: who.admin, method: "POST", body: { about: "site:", outcome: "told", body: name } })).status).toBe(200);
      for (const path of [`/sites/${id}/record`, `/sites/${id}/notes`, `/sites/${id}/report`, `/sites/${id}/images`, `/sites/${id}/others`, `/sites/${id}`, "/", ...shared]) {
        const res = await call(path, shared.includes(path) ? {} : { as: who.admin });
        expect(res.status, path).toBe(200);
        const nonce = /'nonce-([^']+)'/.exec(res.headers.get("content-security-policy") ?? "")![1]!;
        const html = await res.text();
        const scripts = html.match(/<script[^>]*>/g) ?? [];
        expect(scripts.length, path).toBeGreaterThan(2);
        for (const tag of scripts) expect(tag, path).toContain(`nonce="${nonce}"`);
        // One nonce to each script, and none in the name wherever it is written.
        expect(html.split(nonce).length - 1, path).toBe(scripts.length);
        expect(html, path).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; “co”");
        expect(html, path).toContain("\\u003Cscript>alert(1)");
      }
    } finally {
      deleteSite(db, id);
    }
  });
});

describe("a scan database that was tampered with", () => {
  it("is not read: a view in it could keep the web app busy for ever", async () => {
    db.exec("alter table worker_state rename to was; create view worker_state as with recursive c(x) as (select 1 union all select x + 1 from c) select x as id, x as heartbeat_at from c where x < 0");
    try {
      const said = (await (await call("/api/public/status", { as: who.admin })).json()) as { parts: Record<string, string> };
      expect(said.parts).toMatchObject({ web: "working", database: "down", worker: "down" });
      expect((await call("/api/sites", { as: who.admin })).status).toBe(503);
      expect((await call("/health")).status).toBe(503);
    } finally {
      db.exec("drop view worker_state; alter table was rename to worker_state");
    }
    expect((await call("/api/sites", { as: who.admin })).status).toBe(200);
  });
});

describe("signed out", () => {
  const closed = ["/api/sites", "/api/auth/me", "/api/auth/password-requests", "/api/admin/users", "/api/review/1/picture", "/api/admin/audit", "/api/admin/system", "/api/security", "/api/trust", "/api/public/trust", "/api/public/figures", "/api/public/status", "/api/admin/evidence", "/api/admin/ledger", "/api/admin/ledger/export", "/api/status/stream", "/api/sites/1", "/api/sites/1/images", "/api/sites/1/others", "/api/sites/1/files", "/api/sites/1/files/1", "/api/sites/1/export/files.csv", "/api/sites/1/shared", "/api/sites/1/notes?about=site:", "/api/sites/1/notes/report", "/api/sites/1/export/notes.csv", "/api/admin/notes.csv", "/api/sites/1/export/images-to-fix.csv", "/api/sites/1/export/screen-reader.csv", "/api/sites/1/export/issues.csv", "/api/issues/1", "/api/issues/1/pages", "/api/issues/1/report.csv", "/api/pages/1", "/api/scans/1", "/api/checks/1", "/api/review/1/focus?view=after"];
  it.each(closed)("%s answers 401", async (path) => {
    expect((await call(path)).status).toBe(401);
  });

  it.each(["/", "/sites/1", "/admin", "/security", "/trust", "/proof", "/verification", "/technical", "/built", "/summary", "/status", "/admin/evidence", "/account", "/issues/1"])("%s goes to sign-in", async (path) => {
    const res = await call(path);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/^\/login/);
  });

  it("serves sign-in with a content security policy, no framing and no caching", async () => {
    const res = await call("/login");
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/default-src 'self'/);
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toMatch(/frame-ancestors 'none'/);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const html = await res.text();
    // every inline script carries the nonce
    const nonce = /'nonce-([^']+)'/.exec(csp)![1]!;
    for (const tag of html.match(/<script(?![^>]*\bsrc=)[^>]*>/g) ?? []) expect(tag).toContain(`nonce="${nonce}"`);
  });

  it("says the same thing for a wrong password and an unknown address", async () => {
    const wrong = await call("/api/auth/login", { method: "POST", body: { email: "admin@example.org", password: "not the password at all" } });
    const unknown = await call("/api/auth/login", { method: "POST", body: { email: "nobody@example.org", password: "not the password at all" } });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(((await wrong.json()) as { message: string }).message).toBe(((await unknown.json()) as { message: string }).message);
  });
});

describe("requests that did not come from the app", () => {
  it("refuses a change with no Origin, another site's Origin, or no CSRF token", async () => {
    expect((await call("/api/sites", { as: who.admin, method: "POST", body: { name: "X", baseUrl: "https://x.example.org/" }, origin: null })).status).toBe(403);
    expect((await call("/api/sites", { as: who.admin, method: "POST", body: { name: "X", baseUrl: "https://x.example.org/" }, origin: "https://evil.example" })).status).toBe(403);
    expect((await call("/api/sites", { as: { cookie: who.admin.cookie, csrf: "wrong" }, method: "POST", body: { name: "X", baseUrl: "https://x.example.org/" } })).status).toBe(403);
    expect((await call("/api/auth/login", { method: "POST", body: { email: "admin@example.org", password: PASSWORD.admin }, headers: { "x-a11yblick": "" } })).status).toBe(403);
    expect(db.prepare("select count(*) as n from sites").get()).toEqual({ n: 2 });
  });

  it("does not take a client's word for the app's own address", async () => {
    // Origin and X-Forwarded-Host agree with each other and with nothing else.
    const res = await call("/api/sites", { as: who.admin, method: "POST", body: { name: "X", baseUrl: "https://x.example.org/" }, origin: "https://evil.example", headers: { "x-forwarded-host": "evil.example" } });
    expect(res.status).toBe(403);
  });

  it("refuses a request too large to be one of its own, before reading it", async () => {
    const res = await fetch(`${origin}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin, "x-a11yblick": "1" }, body: JSON.stringify({ email: "a@example.org", password: "x".repeat(600_000) }) });
    expect(res.status).toBe(413);
  });

  it("does not let a link mark an admin's notices as read, or a sort that is not one break a list", async () => {
    accounts.prepare("insert into notices (at, kind, message) values (?, 'lockout', 'test')").run(new Date().toISOString());
    expect((await call("/api/admin/system", { as: who.admin })).status).toBe(200);
    expect((accounts.prepare("select count(*) as n from notices where seen_at is null").get() as { n: number }).n).toBeGreaterThan(0);
    expect((await call(`/api/sites/${siteA}/issues?sort=__proto__`, { as: who.admin })).status).toBe(200);
    expect((await call(`/api/sites/${siteA}/pages?sort=constructor`, { as: who.admin })).status).toBe(200);
  });

  it("scans only web addresses", async () => {
    const res = await call(`/api/sites/${siteA}/scan`, { as: who.admin, method: "POST", body: { type: "urls", urls: ["file://a.example.org/etc/passwd"] } });
    expect(res.status).toBe(400);
  });
});

describe("roles", () => {
  it("an admin invites an editor and a viewer to one site each; each link works once", async () => {
    // The session alone, which may be stolen, gives nobody access.
    const asked = await call("/api/admin/invitations", { as: who.admin, method: "POST", body: { email: "thief@example.org", role: "superadmin" } });
    expect(asked.status).toBe(403);
    expect(await asked.json()).toMatchObject({ data: { confirm: true } });
    expect(await again(who.admin, "not it")).toBe(400);
    expect((await call("/api/admin/invitations", { as: who.admin, method: "POST", body: { email: "thief@example.org", role: "superadmin" } })).status).toBe(403);
    expect(await again(who.admin, PASSWORD.admin)).toBe(200);
    for (const [role, siteId] of [["editor", siteA], ["viewer", siteA]] as const) {
      const made = await call("/api/admin/invitations", { as: who.admin, method: "POST", body: { email: `${role}@example.org`, role, siteIds: [siteId] } });
      expect(made.status).toBe(200);
      const { link } = (await made.json()) as { link: string };
      const token = link.split("/invite/")[1]!;
      expect(link.startsWith(`${origin}/invite/`)).toBe(true);
      expect(((await (await call(`/api/auth/invitation?token=${token}`)).json()) as { valid: boolean }).valid).toBe(true);
      expect((await call("/api/auth/invitation", { method: "POST", body: { token, name: `${role} person`, password: PASSWORD[role] } })).status).toBe(200);
      expect((await call("/api/auth/invitation", { method: "POST", body: { token, name: "again", password: PASSWORD[role] } })).status).toBe(400);
      who[role] = await signIn(`${role}@example.org`, PASSWORD[role]);
    }
  });

  it("lets admins name the servers that hold the organization's files, on the record, and marks files elsewhere external", async () => {
    const put = (as: Who, servers: unknown) => call("/api/admin/file-servers", { as, method: "PUT", body: { servers } });
    for (const as of [who.viewer, who.editor]) expect((await put(as, ["cms.example.net"])).status).toBe(403);
    expect((await put(who.admin, ["gov"])).status).toBe(400);
    expect((await put(who.admin, "cms.example.net")).status).toBe(400);
    const page = db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://a.example.org/whose-files', '2026-12-28T00:00:00Z', '2026-12-28T00:00:00Z') returning id").get(siteA) as { id: number };
    recordFiles(db, siteA, page.id, ["https://v3.cms.example.net/ours.pdf", "https://elsewhere.test/theirs.pdf"]);
    try {
      expect(await (await put(who.admin, ["cms.example.net"])).json()).toMatchObject({ servers: ["cms.example.net"] });
      expect(JSON.stringify(auth.auditLog(accounts, { limit: 20 }))).toContain("files.own-servers");
      const names = async (whose: string) => ((await (await call(`/api/sites/${siteA}/files?whose=${whose}`, { as: who.viewer })).json()) as { rows: { name: string }[] }).rows.map((f) => f.name);
      expect(await names("external")).toContain("theirs.pdf");
      expect(await names("external")).not.toContain("ours.pdf");
      expect(await names("own")).toContain("ours.pdf");
      expect(await (await call("/admin/system", { as: who.admin })).text()).toContain("Local file servers");
    } finally {
      expect((await put(who.admin, [])).status).toBe(200);
      recordFiles(db, siteA, page.id, []);
      db.prepare("delete from pages where id = ?").run(page.id);
    }
  });
  it("names a site's files on the public summary, with links, until an admin turns that off: then their number alone", async () => {
    const filed = createSite(db, { name: "Files Site", baseUrl: "https://withfiles.example.org/" }).id;
    const url = "https://withfiles.example.org/";
    const scan = startScan(db, filed, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never, pagesFound: 1, state: "scanning" });
    storePage(db, filed, scan, { url, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    const put = (as: Who, body: unknown) => call(`/api/sites/${filed}/settings`, { as, method: "PUT", body });
    const { id: page } = db.prepare("select id from pages where site_id = ?").get(filed) as { id: number };
    expect((await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: true, sites: [filed] } })).status).toBe(200);
    recordFiles(db, filed, page, ["https://v3.cms.example.net/mileage-ours.pdf", "https://elsewhere.test/mileage-theirs.pdf"]);
    expect((await call("/api/admin/file-servers", { as: who.admin, method: "PUT", body: { servers: ["cms.example.net"] } })).status).toBe(200);
    type Files = { count: number; external: number | null; first: { name: string; url: string; external: boolean | null }[]; list: string | null };
    const files = async () => ((await (await call("/api/public/summary")).json()) as { sites: { files: Files }[] }).sites[0]!.files;
    try {
      const before = await files();
      expect(before).toMatchObject({ external: 1, list: `/api/public/files/${filed}` });
      expect(before.first).toContainEqual({ name: "mileage-ours.pdf", url: "https://v3.cms.example.net/mileage-ours.pdf", external: false, archived: null });
      const list = (await (await call(before.list!)).json()) as { files: Record<string, unknown>[] };
      expect(list.files).toHaveLength(before.count);
      for (const f of list.files) expect(Object.keys(f).sort()).toEqual(["archived", "external", "name", "url"]);
      expect(await (await call("/summary")).text()).toContain('href="https://elsewhere.test/mileage-theirs.pdf"');
      expect((await call(`/api/public/files/${siteB}`)).status).toBe(404);

      for (const as of [who.viewer, who.editor]) expect((await put(as, { fileNames: false })).status).toBe(403);
      expect(await (await put(who.admin, { fileNames: false })).json()).toMatchObject({ changed: ["file names not public"] });
      expect(await files()).toMatchObject({ count: before.count, external: 1, first: [], list: null });
      expect((await call(before.list!)).status).toBe(404);
      for (const path of ["/summary", "/api/public/summary"]) expect(await (await call(path)).text(), path).not.toMatch(/mileage-/);
      // Signed in, the files are there either way.
      expect(await (await call(`/api/sites/${filed}/files`, { as: who.viewer })).text()).toContain("mileage-ours.pdf");
      expect(((await (await call(`/api/sites/${filed}/settings`, { as: who.viewer })).json()) as { fileNames: boolean }).fileNames).toBe(false);
      expect(JSON.stringify(auth.auditLog(accounts, { limit: 20 }))).toContain("file names not public");
      expect(await (await put(who.admin, { fileNames: true })).json()).toMatchObject({ changed: ["file names public"] });
      expect((await files()).first.length).toBeGreaterThan(0);
      // Off the summary, the list is closed too.
      await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: false } });
      expect((await call(before.list!)).status).toBe(401);
    } finally {
      await call("/api/admin/file-servers", { as: who.admin, method: "PUT", body: { servers: [] } });
      await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: true, sites: [siteA] } });
      deleteSite(db, filed);
    }
  });
  it("lets a superadmin alone name the archive servers, and marks the files there, on the public list too", async () => {
    const put = (as: Who, body: unknown) => call("/api/admin/file-servers", { as, method: "PUT", body });
    for (const as of [who.viewer, who.editor]) expect((await put(as, { archives: ["archive.example.net"] })).status).toBe(403);
    for (const body of [{ archives: ["net"] }, { archives: "archive.example.net" }, { archives: [], servers: [] }]) expect((await put(who.admin, body)).status).toBe(400);
    const site = createSite(db, { name: "Archiving Site", baseUrl: "https://archiving.example.org/" }).id;
    const page = Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://archiving.example.org/', '2026-12-30', '2026-12-30')").run(site).lastInsertRowid);
    recordFiles(db, site, page, ["https://archive.example.net/files/old.pdf", "https://archiving.example.org/new.pdf"]);
    try {
      expect(await (await put(who.admin, { archives: ["https://archive.example.net/files/"] })).json()).toEqual({ ok: true, servers: ["archive.example.net"] });
      expect(JSON.stringify(auth.auditLog(accounts, { limit: 5 }))).toContain("files.archive-servers");
      const list = (await (await call(`/api/sites/${site}/files?archive=yes`, { as: who.admin })).json()) as { archived: number; rows: { name: string }[] };
      expect([list.archived, list.rows.map((f) => f.name)]).toEqual([1, ["old.pdf"]]);
      const html = await (await call(`/sites/${site}/files`, { as: who.admin })).text();
      expect(html.match(/>Archived<\/span><span class="sr-only">: /g)).toHaveLength(1);
      const csv = await (await call(`/api/sites/${site}/export/files.csv?archive=no`, { as: who.admin })).text();
      expect(csv).toContain("new.pdf");
      expect(csv).not.toContain("old.pdf");
      expect(await (await call("/files", { as: who.admin })).text()).toContain("Archived");
    } finally {
      await put(who.admin, { archives: [] });
      deleteSite(db, site);
    }
  });
  it("a site's password: an admin's to enter, tried before it is kept, shown to nobody, and what is behind it is not public", async () => {
    const closed = createSite(db, { name: "Closed Site", baseUrl: "https://closed.invalid/" }).id;
    const put = (as: Who | undefined, body: unknown) => call(`/api/sites/${closed}/password`, { method: "PUT", body, ...(as ? { as } : {}) });
    const secret = "rosebud-4711";
    try {
      expect([(await put(undefined, { password: secret })).status, (await put(who.viewer, { password: secret })).status, (await put(who.editor, { password: secret })).status]).toEqual([401, 403, 403]);
      for (const password of ["", 7, null, "x".repeat(201)]) expect((await put(who.admin, { password })).status).toBe(400);
      // The site cannot be reached: nothing is kept, and the answer does not repeat it.
      const address = "https://closed.invalid";
      // Nothing is sent unless it goes to the address the admin was shown.
      for (const origin of [undefined, "https://other.example", "http://closed.invalid"]) expect((await put(who.admin, { password: secret, origin })).status).toBe(409);
      const untried = await put(who.admin, { password: secret, origin: address });
      expect(untried.status).toBe(400);
      expect(await untried.text()).not.toContain(secret);
      expect(auth.sitePassword(accounts, closed)).toBeNull();

      const page = Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://closed.invalid/', '2026-12-30', '2026-12-30')").run(closed).lastInsertRowid);
      recordFiles(db, closed, page, ["https://closed.invalid/secret-plan.pdf"]);
      expect((await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: true, sites: [closed] } })).status).toBe(200);
      expect((await call(`/api/public/files/${closed}`)).status).toBe(200);
      saveHomePicture(join(dir, "screenshots"), closed, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
      expect((await call(`/api/public/picture/${closed}`)).status).toBe(200);

      auth.setSitePassword(accounts, closed, { password: secret, origin: "https://closed.invalid" });
      expect((await call(`/api/public/files/${closed}`)).status).toBe(404);
      expect((await call(`/api/public/picture/${closed}`)).status).toBe(404);
      for (const path of ["/api/public/summary", "/summary"]) expect(await (await call(path)).text()).not.toContain("secret-plan");
      // Not even when an admin ticks the box again.
      await call(`/api/sites/${closed}/settings`, { as: who.admin, method: "PUT", body: { fileNames: true } });
      expect((await call(`/api/public/files/${closed}`)).status).toBe(404);
      expect(await (await call(`/api/sites/${closed}/settings`, { as: who.viewer })).json()).toMatchObject({ passworded: true, fileNames: false });
      for (const path of [`/api/sites/${closed}`, `/api/sites/${closed}/settings`, `/sites/${closed}/settings`, "/api/admin/audit", "/api/admin/system"]) expect(await (await call(path, { as: who.admin })).text(), path).not.toContain(secret);
      // The site's address was changed after the password was entered: it is not sent to the new one.
      auth.setSitePassword(accounts, closed, { password: secret, origin: "https://before.invalid" });
      expect((await put(who.admin, { password: secret, origin: address })).status).toBe(409);
      // While a scan reads it from the inside, the password stays.
      const scan = startScan(db, closed, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never, pagesFound: 1, state: "scanning" });
      expect((await put(who.admin, { remove: true })).status).toBe(409);
      expect(auth.sitePassword(accounts, closed)).not.toBeNull();
      // Cancelled, but the scanner is still on its last page.
      holdScan(db, scan, true);
      finishScan(db, scan, "cancelled");
      expect((await put(who.admin, { remove: true })).status).toBe(409);
      holdScan(db, scan, false);
      expect(await (await put(who.admin, { remove: true })).json()).toEqual({ ok: true, on: false });
      expect(JSON.stringify(auth.auditLog(accounts, { limit: 5 }))).toContain("site.password-removed");
      // Taking the password away publishes nothing that was read behind it.
      expect((await call(`/api/public/files/${closed}`)).status).toBe(404);
      expect((await call(`/api/public/picture/${closed}`)).status).toBe(404);
      await call(`/api/sites/${closed}/settings`, { as: who.admin, method: "PUT", body: { fileNames: true } });
      expect((await call(`/api/public/files/${closed}`)).status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 20));
      saveHomePicture(join(dir, "screenshots"), closed, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
      expect((await call(`/api/public/picture/${closed}`)).status).toBe(200);
      auth.setSitePassword(accounts, closed, { password: secret, origin: "https://closed.invalid" });
      auth.forgetSite(accounts, closed);
      expect(auth.sitePassword(accounts, closed)).toBeNull();
    } finally {
      await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: true, sites: [siteA] } });
      deleteSite(db, closed);
    }
  });
  it("lets an admin enter a site's webhook, shows it to nobody, and gives the button to admins only", async () => {
    const secret = "fedcba9876543210fedcba98";
    const put = (as: Who, body: unknown) => call(`/api/sites/${siteA}/rebuild-hook`, { as, method: "PUT", body });
    const good = { hook: `https://api.netlify.com/build_hooks/${secret}`, project: "00000000-1111-4222-8333-444444444444" };
    const rebuildOn = async (as: Who) => ((await (await call(`/api/sites/${siteA}`, { as })).json()) as { rebuildOn: boolean }).rebuildOn;
    expect(await rebuildOn(who.admin)).toBe(false);
    for (const body of [{}, { scan: "urls" }]) expect((await call(`/api/sites/${siteA}/rebuild`, { as: who.admin, method: "POST", body })).status).toBe(400);
    for (const as of [who.viewer, who.editor]) for (const answer of [await put(as, good), await call(`/api/sites/${siteA}/rebuild-project`, { as })]) expect(answer.status).toBe(403);
    expect((await put(who.admin, { ...good, hook: "https://evil.test/build_hooks/0123456789abcdef" })).status).toBe(400);
    try {
      expect(await (await put(who.admin, good)).json()).toEqual({ ok: true, on: true });
      expect(await rebuildOn(who.admin)).toBe(true);
      for (const as of [who.viewer, who.editor]) expect(await rebuildOn(as)).toBe(false);
      for (const as of [who.viewer, who.editor]) for (const method of ["GET", "POST"]) expect((await call(`/api/sites/${siteA}/rebuild`, { as, method, ...(method === "POST" ? { body: {} } : {}) })).status).toBe(403);
      for (const path of [`/api/sites/${siteA}`, `/api/sites/${siteA}/settings`, `/api/sites/${siteA}/rebuild`, `/sites/${siteA}/settings`, `/sites/${siteA}`, "/api/public/summary"]) expect(await (await call(path, { as: who.admin })).text(), path).not.toContain(secret);
      expect(await (await call(`/api/sites/${siteA}/rebuild`, { as: who.admin })).json()).toEqual({ on: true, last: null, netlify: "building", published: { at: "2026-01-02T15:04:05.000Z", told: true } });
      // Everybody who sees the site sees that it is being rebuilt, and not who asked.
      auth.keepRebuild(accounts, siteA, { state: "building", by: "asker@example.org", byName: "Asker", byRole: "admin", askedAt: new Date().toISOString(), scan: "full", seen: true, endedAt: null, why: null, site: null });
      const seen = await (await call("/api/sites", { as: who.viewer })).text();
      expect((JSON.parse(seen) as { sites: { id: number; status: { rebuild: unknown } }[] }).sites.find((s) => s.id === siteA)!.status.rebuild).toMatchObject({ seen: true, scan: "full" });
      expect(seen).not.toContain("asker@example.org");
      const log = JSON.stringify(auth.auditLog(accounts, { limit: 20 }));
      expect(log).toContain("site.rebuild-hook-set");
      expect(log).not.toContain(secret);
    } finally {
      expect(await (await put(who.admin, { remove: true })).json()).toEqual({ ok: true, on: false });
    }
  });
  it("shows a site's files, and one file, to those who may see the site, and to nobody through another site", async () => {
    const page = db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://a.example.org/files-test', '2026-12-28T00:00:00Z', '2026-12-28T00:00:00Z') returning id").get(siteA) as { id: number };
    recordFiles(db, siteA, page.id, ["https://files.example.org/plan.pdf", "https://files.example.org/form.docx"]);
    const list = (await (await call(`/api/sites/${siteA}/files?kind=pdf`, { as: who.viewer })).json()) as { files: number; total: number; rows: { id: number; name: string }[] };
    expect(list).toMatchObject({ files: 2, total: 1, rows: [{ name: "plan.pdf" }] });
    expect(list).not.toHaveProperty("all");
    const file = list.rows[0]!.id;
    expect(await (await call(`/api/sites/${siteA}/files/${file}`, { as: who.viewer })).json()).toMatchObject({ pages: [{ url: "https://a.example.org/files-test" }] });
    expect((await call(`/api/sites/${siteB}/files/${file}`, { as: who.admin })).status).toBe(404);
    expect((await call(`/api/sites/${siteA}/files/1e300`, { as: who.admin })).status).toBe(404);
    expect((await call(`/api/sites/${siteA}/files?sort=constructor&page=1e300`, { as: who.admin })).status).toBe(200);
    expect((await call(`/api/sites/${siteA}/export/files.csv`, { as: who.viewer })).status).toBe(200);
    expect(await (await call(`/api/sites/${siteA}/export/files.csv`, { as: who.editor })).text()).toContain("https://files.example.org/form.docx");
    db.prepare("delete from pages where id = ?").run(page.id);
  });

  it("an auditor reads every site and every report, and nothing they send changes or starts anything", async () => {
    const list = (await (await call("/api/sites", { as: who.viewer })).json()) as { sites: { id: number }[]; canAdd: boolean };
    expect(list.sites.map((s) => s.id)).toEqual(expect.arrayContaining([siteA, siteB]));
    expect(list.canAdd).toBe(false);
    for (const site of [siteA, siteB]) for (const path of ["", "/settings", "/issues", "/pages", "/record", "/scans", "/review", "/approvals", "/files", "/criteria", "/evidence", "/report", "/export/report.csv", "/export/files.csv", "/export/notes.csv"]) expect((await call(`/api/sites/${site}${path}`, { as: who.viewer })).status, path).toBe(200);
    // Every route there is that is not only read, found from its file, so that a new one is tried too.
    const root = join(import.meta.dirname, "../server/api");
    const routes = (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(post|put|patch|delete)\.ts$/.test(f) && !f.startsWith("auth/"));
    expect(routes.length).toBeGreaterThan(25);
    // Checking the ledger's hashes is reading it.
    for (const file of routes.filter((f) => f !== "admin/ledger/verify.post.ts")) {
      const [, path, method] = /^(.*?)(?:\/index)?\.(\w+)\.ts$/.exec(file)!;
      const at = `/api/${path!.replace("sites/[id]", `sites/${siteA}`).replace(/\[\w+\]/g, "1")}`;
      expect([403, 404], `${method} ${at}`).toContain((await call(at, { as: who.viewer, method: method!.toUpperCase(), body: {} })).status);
    }
  });

  it("the order of what waits names only the sites a person may see, in the list and in the live stream", async () => {
    const asked = [siteA, siteB].map((site) => requestScan(db, site, { type: "full", trigger: "user", by: "ana" }).request.id);
    const streamed = async (as: Who) => {
      const stop = new AbortController();
      const res = await fetch(`${origin}/api/status/stream`, { headers: { cookie: as.cookie }, signal: stop.signal });
      let text = "";
      for await (const part of res.body!.pipeThrough(new TextDecoderStream())) {
        text += part;
        const found = /event: order\ndata: (.*)\n/.exec(text);
        if (found) return stop.abort(), (JSON.parse(found[1]!) as { siteId: number }[]).map((w) => w.siteId);
      }
      return null;
    };
    try {
      const listed = async (as: Who) => ((await (await call("/api/sites", { as })).json()) as { waiting: { siteId: number }[] }).waiting.map((w) => w.siteId);
      expect((await listed(who.admin)).toSorted()).toEqual([siteA, siteB].toSorted());
      expect(await listed(who.editor)).toEqual([siteA]);
      expect(await streamed(who.admin)).toEqual(await listed(who.admin));
      expect(await streamed(who.editor)).toEqual([siteA]);
    } finally {
      for (const id of asked) cancelRequest(db, id);
    }
  });

  it("a site an editor was not given looks exactly like one that does not exist", async () => {
    for (const person of [who.editor]) {
      const list = (await (await call("/api/sites", { as: person })).json()) as { sites: { id: number }[]; canAdd: boolean };
      expect(list.sites.map((s) => s.id)).toEqual([siteA]);
      expect(list.canAdd).toBe(false);
      const hidden = await call(`/api/sites/${siteB}`, { as: person });
      const missing = await call("/api/sites/987654", { as: person });
      expect(hidden.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(((await hidden.json()) as { message: string }).message).toBe(((await missing.json()) as { message: string }).message);
      for (const path of ["settings", "issues", "pages", "scanning", "record", "scans", "review", "approvals", "images", "files", "files/1", "export/files.csv", "criteria", "export/manual-approvals.csv", "export/issues.csv", "export/images-to-fix.csv", "others", "others.docx", "export/third-party-content.csv"]) expect((await call(`/api/sites/${siteB}/${path}`, { as: person })).status).toBe(404);
      expect((await call(`/api/sites/${siteB}/elsewhere`, { as: person, method: "POST", body: { id: 1, say: "test-again" } })).status).toBe(404);
      expect((await call(`/api/sites/${siteB}/scan`, { as: person, method: "POST", body: { type: "full" } })).status).toBe(404);
      for (const all of ["review-measured", "review-symbols", "review-focus", "review-cross", "review-images"]) expect((await call(`/api/sites/${siteB}/${all}`, { as: person, method: "POST", body: { verdict: "pass" } })).status).toBe(404);
    }
  });

  it("whose content on another service is, an editor may say and an auditor may not", async () => {
    const tell = (as: Parameters<typeof call>[1] extends { as?: infer W } | undefined ? W : never, body: unknown) => call(`/api/sites/${siteA}/elsewhere`, { as, method: "POST", body });
    expect((await tell(who.viewer, { id: 1, say: "test-again" })).status).toBe(403);
    expect((await tell(who.editor, { id: 1, say: "delete" })).status).toBe(400);
    expect((await tell(who.editor, { id: 987654, say: "test-again" })).status).toBe(400);
    const list = (await (await call(`/api/sites/${siteA}/others`, { as: who.viewer })).json()) as { canEdit: boolean; elsewhere: unknown[] };
    expect(list).toMatchObject({ canEdit: false, elsewhere: [] });
  });

  it("a real page is on Proof only while the summary is public, and only by a superadmin's choice", async () => {
    const url = "https://b.example.org/chosen";
    const scan = startScan(db, siteB, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never, pagesFound: 1, state: "scanning" });
    storePage(db, siteB, scan, { url, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    const real = async (as?: Who) => ((await (await call("/api/public/proof", { as })).json()) as { real: { url: string }[] }).real.map((page) => page.url);
    const set = async (as: Who, body: object) => (await call("/api/admin/public", { as, method: "PUT", body })).status;
    for (const as of [who.viewer, who.editor]) expect(await set(as, { proofPages: [url] })).toBe(403);
    expect(await set(who.admin, { enabled: true, contactName: "Ada", contactEmail: "ada@example.org", proofPages: [url] })).toBe(200);
    expect(await real()).toEqual([url]);
    // Its picture: of a page that was chosen, and of no other, though both have one.
    const idOf = (address: string) => (db.prepare("select id from pages where site_id = ? and url = ?").get(siteB, address) as { id: number }).id;
    const other = `${url}-not`;
    storePage(db, siteB, scan, { url: other, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], score: { criteria: [], passed: 0, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    const jpeg = Buffer.from("ffd8ffe000104a464946", "hex");
    for (const address of [url, other]) saveProofPicture(join(dir, "screenshots"), siteB, idOf(address), jpeg);
    // Marked as the scanner's database could be changed to say: the choice kept with the accounts decides.
    db.prepare("update pages set proof_picture = 1 where id = ?").run(idOf(other));
    // The page's own picture, taken in the same moment, says when and how large.
    for (const address of [url, other]) db.prepare("update pages set shot = ? where id = ?").run(JSON.stringify({ at: "2026-12-25T12:00:00.000Z", scanId: scan, width: 1280, height: 900, cut: false, marks: [], unmarked: 0 }), idOf(address));
    for (const address of [url, other]) writeFileSync(join(dir, "screenshots", String(siteB), `${idOf(address)}.jpg`), jpeg);
    const picture = (address: string) => call(`/api/public/picture/proof/${idOf(address)}`);
    const shown = await picture(url);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await shown.arrayBuffer()).equals(jpeg)).toBe(true);
    expect((await picture(other)).status).toBe(404);
    // A page its site has stopped scanning is off Proof, and so is its picture.
    const lastSeen = db.prepare("update page_attempts set status = ? where page_id = ?");
    lastSeen.run("skipped", idOf(url));
    expect((await picture(url)).status).toBe(404);
    lastSeen.run("scanned", idOf(url));
    expect((await picture(url)).status).toBe(200);
    expect(await set(who.admin, { enabled: false })).toBe(200);
    expect((await picture(url)).status).toBe(401);
    expect((await call("/api/public/proof")).status).toBe(401);
    expect(await real(who.editor)).toEqual([]); // who may not see that site
    expect(await set(who.admin, { proofPages: [] })).toBe(200);

    // The same page in a second site: the site is named in public, so which one is asked and never guessed.
    const twin = createSite(db, { name: "Not for the public", baseUrl: "https://twin.example.org/" }).id;
    const again = startScan(db, twin, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never, pagesFound: 1, state: "scanning" });
    storePage(db, twin, again, { url, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, again, "completed");
    const unclear = await call("/api/admin/public", { as: who.admin, method: "PUT", body: { enabled: true, proofPages: [url] } });
    expect(unclear.status).toBe(400);
    expect(await unclear.text()).toContain("more than one site");
    // A site that has stopped scanning the page (its settings leave it out) is not asked about, and cannot be chosen.
    db.prepare("update pages set latest_status = 'skipped' where site_id = ? and url = ?").run(twin, url);
    expect(await set(who.admin, { enabled: true, proofPages: [url] })).toBe(200);
    expect(await real()).toEqual([url]);
    expect(await set(who.admin, { proofPages: [`${twin}:${url}`] })).toBe(400);
    db.prepare("update pages set latest_status = 'scanned' where site_id = ? and url = ?").run(twin, url);
    expect(await set(who.admin, { enabled: true, proofPages: [`${siteB}:${url}`] })).toBe(200);
    expect(JSON.stringify(await (await call("/api/public/proof")).json())).not.toContain("Not for the public");
    expect(await set(who.admin, { enabled: false, proofPages: [] })).toBe(200);
    deleteSite(db, twin);
  });

  it("one page of no site is checked by editors and admins, and its result is its asker's alone", async () => {
    const ask = (as: Who | undefined, url: string) => call("/api/checks", { ...(as ? { as } : {}), method: "POST", body: { url } });
    expect((await ask(undefined, "https://example.org/")).status).toBe(401);
    expect((await call("/api/checks")).status).toBe(401);
    expect((await ask(who.viewer, "https://example.org/")).status).toBe(403);
    expect((await call("/api/checks", { as: who.viewer })).status).toBe(403);
    expect((await call("/api/checks", { as: { ...who.editor, csrf: "wrong" }, method: "POST", body: { url: "https://example.org/" } })).status).toBe(403);
    for (const url of ["http://169.254.169.254/", "http://localhost:5150/", "http://egress-proxy:3128/", "file:///etc/passwd", ""]) expect((await ask(who.editor, url)).status, url).toBe(400);
    const res = await ask(who.editor, "https://example.org/a");
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: number };
    expect(await (await call(`/api/checks/${id}`, { as: who.editor })).json()).toMatchObject({ site: null, check: { state: "queued", url: "https://example.org/a" } });
    for (const as of [who.viewer, who.admin]) expect((await call(`/api/checks/${id}`, { as })).status).toBe(404);
    const mine = async (as: Who) => ((await (await call("/api/checks", { as })).json()) as { checks: { id: number }[] }).checks.map((c) => c.id);
    expect(await mine(who.editor)).toEqual([id]);
    expect(await mine(who.admin)).toEqual([]);
    expect(accounts.prepare("select actor, detail from audit_log where action = 'page-check.requested'").all()).toEqual([{ actor: "editor@example.org", detail: '{"url":"https://example.org/a"}' }]);
    db.prepare("delete from spot_checks where id = ?").run(id);
  });

  it("a new site says it was never scanned, until its first scan is asked for", async () => {
    const id = createSite(db, { name: "Site New", baseUrl: "https://new-one.example.org/" }).id;
    const never = async () => ((await (await call(`/api/sites/${id}/settings`, { as: who.admin })).json()) as { neverScanned: boolean }).neverScanned;
    expect(await never()).toBe(true);
    expect(await (await call(`/sites/${id}/settings`, { as: who.admin, headers: { accept: "text/html" } })).text()).toContain("Scan now");
    expect((await call(`/api/sites/${id}/scan`, { as: who.admin, method: "POST", body: { type: "full" } })).status).toBe(200);
    expect(await never()).toBe(false);
    db.prepare("delete from scan_requests where site_id = ?").run(id);
    deleteSite(db, id);
  });

  it("a pass for one item says what the person saw, and is refused when a scan has found something else", async () => {
    const site = createSite(db, { name: "Seen", baseUrl: "https://seen.example.org/" }).id;
    const found = (evidence: string) => {
      const scan = startScan(db, site, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "6" } as never, pagesFound: 1, state: "scanning" });
      storePage(db, site, scan, { url: "https://seen.example.org/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], imageText: { asked: [], unread: 0 }, findings: [{ check: "closed-part", criteria: ["4.1.2"], scored: true, kind: null, rules: [], foundBy: [], fingerprint: "chat", nodePath: "/x-chat[1]", snippet: "<x-chat>", outcome: "needsReview", label: "own-review", evidence }], score: { criteria: [{ criterion: "1.3.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 1, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
      finishScan(db, scan, "completed");
    };
    const seen = async () => ((await (await call(`/api/sites/${site}/review`, { as: who.admin })).json()) as { rows: { id: number; shown: string }[] }).rows[0]!;
    try {
      found("aa");
      const first = await seen();
      // As the screen sends it: the list is of groups, and the pass is for the group.
      const pass = async (shown?: string, everywhere = true) => (await call(`/api/review/${first.id}`, { as: who.admin, method: "POST", body: { verdict: "pass", everywhere, ...(shown ? { shown } : {}) } })).status;
      expect(await pass()).toBe(400);
      found("bb");
      expect(await pass(first.shown)).toBe(400);
      const now = (await seen()).shown;
      expect(await pass(now, false)).toBe(400);
      expect(await pass(now)).toBe(200);
    } finally {
      deleteSite(db, site);
    }
  });

  it("a viewer reads; only an editor or admin changes", async () => {
    expect((await call(`/api/sites/${siteA}`, { as: who.viewer })).status).toBe(200);
    expect(await (await call(`/api/sites/${siteA}/images`, { as: who.viewer })).json()).toMatchObject({ count: { pages: 0 }, total: 0, rows: [] });
    expect((await call(`/api/sites/${siteA}/export/images-to-fix.csv`, { as: who.viewer })).status).toBe(200);
    expect((await call(`/api/sites/${siteA}/export/screen-reader.csv`, { as: who.viewer })).status).toBe(200);
    expect(await (await call(`/api/sites/${siteA}/export/screen-reader.csv`, { as: who.editor })).text()).toContain("read by a screen reader");
    expect(await (await call(`/api/sites/${siteA}/export/images-to-fix.csv`, { as: who.editor })).text()).toContain("page URL");
    expect((await call(`/api/sites/${siteA}/scan`, { as: who.viewer, method: "POST", body: { type: "full" } })).status).toBe(403);
    for (const all of ["review-measured", "review-symbols", "review-focus", "review-images"]) {
      expect((await call(`/api/sites/${siteA}/${all}`, { as: who.viewer, method: "POST", body: { verdict: "pass" } })).status).toBe(403);
      expect((await call(`/api/sites/${siteA}/${all}`, { as: who.editor, method: "POST", body: { verdict: "fail" } })).status).toBe(400);
      // It says which items the person was shown, and is refused for any others.
      expect((await call(`/api/sites/${siteA}/${all}`, { as: who.editor, method: "POST", body: { verdict: "pass" } })).status).toBe(400);
      expect((await call(`/api/sites/${siteA}/${all}`, { as: who.editor, method: "POST", body: { verdict: "pass", shown: "0123456789abcdef" } })).status).toBeGreaterThanOrEqual(400);
      const none = createHash("sha256").update("").digest("hex").slice(0, 16);
      expect(await (await call(`/api/sites/${siteA}/${all}`, { as: who.editor, method: "POST", body: { verdict: "pass", shown: none } })).json()).toEqual({ ok: true, items: 0 });
    }
    // The scores beside an audit are those of the sites the person was given, and no other.
    const at = "2026-12-20T01:02:03.000Z";
    for (const site of [siteA, siteB]) db.prepare("insert into score_history (site_id, cause, at, score, passed, failed, needs_review, pages_included, pages_excluded, false_positives, formula_version) values (?, 'review', ?, 100, 1, 0, 0, 1, 0, 0, '2')").run(site, at);
    const beside = async (as: Who) => ((await (await call("/api/security", { as })).json()) as { audits: { sites: { id: number }[] }[] }).audits.at(-1)!.sites.map((s) => s.id).sort();
    expect(await beside(who.editor)).toEqual([siteA]);
    expect(await beside(who.viewer)).toEqual([siteA, siteB].sort());
    expect(await beside(who.admin)).toEqual([siteA, siteB].sort());
    db.prepare("delete from score_history where at = ?").run(at);
    const cross = async (as: Who, body: unknown) => (await call(`/api/sites/${siteA}/review-cross`, { as, method: "POST", body })).status;
    expect(await cross(who.viewer, { verdict: "unreviewed" })).toBe(403);
    expect(await cross(who.editor, { verdict: "pass", shown: "0123456789abcdef" })).toBe(400); // which group?
    expect(await cross(who.editor, { verdict: "pass", group: "0123456789abcdef" })).toBe(400); // shown what?
    expect(await cross(who.editor, { verdict: "pass", group: "0123456789abcdef", shown: "0123456789abcdef" })).toBeGreaterThanOrEqual(400); // there is none
    expect(await cross(who.admin, { verdict: "unreviewed" })).toBe(200);
    // What was approved, by whom and when: an auditor's login reads it, and only those who may change the site take it away.
    expect(await (await call(`/api/sites/${siteA}/approvals`, { as: who.viewer })).json()).toMatchObject({ one: null, list: { total: 0, rows: [], ended: [] } });
    expect((await call(`/api/sites/${siteA}/approvals?act=p1`, { as: who.viewer })).status).toBe(404);
    expect((await call(`/api/sites/${siteA}/export/manual-approvals.csv`, { as: who.viewer })).status).toBe(200);
    expect(await (await call(`/api/sites/${siteA}/export/manual-approvals.csv`, { as: who.editor })).text()).toContain("how it was given");
    const group = async (value: unknown) => (await call(`/api/sites/${siteA}/review-focus`, { as: who.editor, method: "POST", body: { verdict: "pass", shown: "0123456789abcdef", group: value } })).status;
    for (const wrong of [null, {}, "x", { key: "0123456789abcdef" }]) expect(await group(wrong), JSON.stringify(wrong)).toBe(400);
    expect(await group("0123456789abcdef")).toBeGreaterThanOrEqual(400); // there is no such group
    // Taking back every pass of a kind takes back other people's.
    for (const all of ["review-measured", "review-images", "review-symbols", "review-focus", "review-cross"]) expect((await call(`/api/sites/${siteA}/${all}`, { as: who.editor, method: "POST", body: { verdict: "unreviewed" } })).status, all).toBe(403);
    for (const all of ["review-measured", "review-images", "review-symbols", "review-focus", "review-cross"]) for (const verdict of ["pass", "unreviewed"]) expect((await call(`/api/sites/${siteA}/${all}`, { as: who.viewer, method: "POST", body: { verdict, shown: "0123456789abcdef", group: "0123456789abcdef" } })).status, all).toBe(403);
    expect(await (await call(`/sites/${siteA}/review`, { as: who.viewer })).text()).toContain("ask for Editor access");
    for (const as of [who.viewer, who.editor]) {
      expect(await (await call(`/sites/${siteA}/settings`, { as })).text()).toContain("ask for Admin access");
      expect((await call(`/api/sites/${siteA}/settings`, { as, method: "PUT", body: { name: "Renamed" } })).status).toBe(403);
    }
    expect((await call(`/api/sites/${siteA}/check`, { as: who.viewer, method: "POST", body: { url: "https://a.example.org/" } })).status).toBe(403);
    // An editor starts any scan, the first and a full one too; a schedule and a rebuild are an admin's; an auditor starts nothing.
    const scanAs = async (as: Who, type: string) => (await call(`/api/sites/${siteA}/scan`, { as, method: "POST", body: { type } })).status;
    const plan = async (as: Who, schedules: unknown) => (await call(`/api/sites/${siteA}/settings`, { as, method: "PUT", body: { schedules } })).status;
    const kept = db.prepare("select schedules from sites where id = ?").get(siteA) as { schedules: string };
    const asked = () => db.prepare("select count(*) as n from scan_requests").get();
    const before = asked();
    const ofPage = Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://a.example.org/again/', '2026-01-01', '2026-01-01')").run(siteA).lastInsertRowid);
    for (const type of ["full", "incremental", "urls"]) expect(await scanAs(who.viewer, type), type).toBe(403);
    for (const [path, body] of [[`sites/${siteA}/rescan`, { pages: "https://a.example.org/again/" }], [`pages/${ofPage}/rescan`, {}], [`sites/${siteA}/resume`, {}], [`sites/${siteA}/cancel`, { what: "queued" }]] as const) expect((await call(`/api/${path}`, { as: who.viewer, method: "POST", body })).status, path).toBe(403);
    for (const as of [who.viewer, who.editor]) expect((await call(`/api/sites/${siteA}/rebuild`, { as, method: "POST", body: {} })).status).toBe(403);
    db.prepare("delete from pages where id = ?").run(ofPage);
    expect(asked()).toEqual(before);
    expect(await (await call(`/sites/${siteA}`, { as: who.editor })).text()).toContain("Scan now (full)");
    expect(await (await call(`/sites/${siteA}`, { as: who.viewer })).text()).not.toContain("Scan now (full)");
    // No setting is an editor's, whatever it is.
    for (const as of [who.viewer, who.editor]) expect(await plan(as, { incremental: { every: "day", hour: 2 } })).toBe(403);
    expect(await plan(who.admin, { full: { every: "week", hour: 3, weekday: 6 } })).toBe(200);
    db.prepare("update sites set schedules = ? where id = ?").run(kept.schedules, siteA);
    expect(await scanAs(who.editor, "incremental")).toBe(200);
    expect(await scanAs(who.editor, "full")).toBe(200);
    // A scan that waits has no scan of its own yet: Status counts it and names it, to those who may see the site.
    const queue = (await (await call("/api/status", { as: who.editor })).json()) as { queue: { queued: number }; waiting: { siteId: number }[] };
    expect(queue.queue.queued).toBe(1);
    expect(queue.waiting.map((w) => w.siteId)).toEqual([siteA]);
    expect((await call(`/api/sites/${siteA}/settings`, { as: who.admin, method: "PUT", body: { name: "Site A, renamed" } })).status).toBe(200);
    expect(db.prepare("select name from sites where id = ?").get(siteA)).toEqual({ name: "Site A, renamed" });
    expect((await call(`/api/sites/${siteA}/scan`, { as: who.editor, method: "POST", body: { type: "urls", urls: ["https://a.example.org/"] } })).status).toBe(200);
  });

  it("an auditor can change nothing and start nothing, at any address the app has", async () => {
    // Read from the source, so that an address added later is tried too. Only what concerns the person's own sign-in is left out.
    const api = join(web, "server/api");
    const routes = (readdirSync(api, { recursive: true }) as string[]).filter((f) => /\.(post|put|patch|delete)\.ts$/.test(f) && !f.startsWith("auth/")).sort();
    expect(routes.length).toBeGreaterThan(30);
    // Nothing outside these folders answers to more than reading: a file that names no method answers to all.
    expect((readdirSync(api, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !/\.(get|post|put|patch|delete)\.ts$/.test(f)).sort()).toEqual(["auth/invitation.ts", "auth/reset.ts", "auth/setup.ts", "auth/two-step.ts"]);
    const scan = Number(db.prepare("insert into scans (site_id, type, trigger, state, versions, engine_versions, rule_map_version, formula_version, started_at, finished_at) values (?, 'full', 'user', 'cancelled', '{}', 'alfa 1 / axe 1', '1', '1', '2026-12-01', '2026-12-01')").run(siteA).lastInsertRowid);
    const page = Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://a.example.org/locked/', '2026-01-01', '2026-01-01')").run(siteA).lastInsertRowid);
    const issue = Number(db.prepare("insert into issues (site_id, fingerprint, check_id, criteria, scored, state, first_seen_scan, last_seen_scan) values (?, 'locked-1', 'image-alt', '[\"1.1.1\"]', 1, 'open', ?, ?)").run(siteA, scan, scan).lastInsertRowid);
    const item = Number(db.prepare("insert into review_items (site_id, page_id, fingerprint, check_id, node_path, snippet, agreement, criteria, first_seen_scan, last_seen_scan) values (?, ?, 'locked-2', 'image-alt', '/html[1]', '<img>', 'axe-only', '[\"1.1.1\"]', ?, ?)").run(siteA, page, scan, scan).lastInsertRowid);
    const standing = () => JSON.stringify([db.prepare("select * from sites order by id").all(), ...["scan_requests", "spot_checks", "issues", "review_items", "pages", "elsewhere"].map((t) => db.prepare(`select * from ${t} order by id`).all()), ...["users", "invitations", "notes"].map((t) => accounts.prepare(`select count(*) as n from ${t}`).get())]);
    const before = standing();
    for (const route of routes) {
      const [, path, method] = /^(.*?)(?:\/index)?\.(\w+)\.ts$/.exec(route)!;
      const id = path!.startsWith("pages/") ? page : path!.startsWith("issues/") ? issue : path!.startsWith("review/") ? item : siteA;
      const answer = await call(`/api/${path!.replace("[id]", String(id)).replace(/\[\w+\]/, "1")}`, { as: who.viewer, method: method!.toUpperCase(), body: {} });
      // Comparing the ledger with its own hashes again is reading: it is what an auditor is there to do, and it changes nothing.
      expect(answer.status, route).toBe(route === "admin/ledger/verify.post.ts" ? 200 : 403);
    }
    expect(standing()).toBe(before);
    for (const [table, id] of [["review_items", item], ["issues", issue], ["pages", page], ["scans", scan]] as const) db.prepare(`delete from ${table} where id = ?`).run(id);
  });

  it("a pasted list scans again only pages the site has, for those who may change it", async () => {
    const again = (as: Who, site: number, pages: unknown) => call(`/api/sites/${site}/rescan`, { as, method: "POST", body: { pages } });
    const own = "https://a.example.org/pasted/";
    const page = db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, ?, '2026-01-01', '2026-01-01')").run(siteA, own).lastInsertRowid;
    expect((await again(who.viewer, siteA, own)).status).toBe(403);
    expect((await again(who.editor, siteB, own)).status).toBe(404);
    for (const nothing of ["", " \n", undefined, [own], { a: 1 }]) expect((await again(who.editor, siteA, nothing)).status).toBe(400);
    expect((await again(who.editor, siteA, "a".repeat(200_001))).status).toBe(400);
    const waiting = () => db.prepare("select count(*) as n from scan_requests where site_id = ? and state = 'queued' and type = 'urls'").get(siteA);
    const before = waiting();
    expect(await (await again(who.editor, siteA, "https://elsewhere.example/ /no-such-page")).json()).toMatchObject({ pages: 0, unknown: ["https://elsewhere.example/", "/no-such-page"] });
    expect(waiting()).toEqual(before);
    expect(await (await again(who.editor, siteA, `${own}\n/no-such-page`)).json()).toMatchObject({ pages: 1, unknown: ["/no-such-page"] });
    const { urls } = db.prepare("select urls from scan_requests where site_id = ? and state = 'queued' and type = 'urls'").get(siteA) as { urls: string };
    expect(JSON.parse(urls)).toContain(own);
    expect(urls).not.toContain("no-such-page");
    db.prepare("delete from pages where id = ?").run(page);
  });

  it("a screen's data and the small question agree on how the site's scans stand, and the record leaves the pages out", async () => {
    const get = async (path: string) => (await (await call(`/api/sites/${siteA}/${path}`, { as: who.viewer })).json()) as { scanning: unknown; progress: Record<string, number> };
    const standing = await get("scanning");
    expect(Object.keys(standing)).toEqual(["scanning", "progress"]);
    expect(standing.progress).toEqual({ ended: expect.any(Number), completed: expect.any(Number), pagesRead: expect.any(Number) });
    for (const path of ["issues", "pages"]) expect(await get(path), path).toMatchObject(standing);
    const { ended, completed } = standing.progress;
    expect((await get("record")).progress).toEqual({ ended, completed });
    expect((await call(`/api/sites/${siteB}/scanning`, { as: who.viewer })).status).toBe((await call(`/api/sites/${siteB}/issues`, { as: who.viewer })).status);
  });

  it("an AAA issue is not to be had, even by its address, until the site's settings ask for it", async () => {
    const scan = Number(db.prepare("insert into scans (site_id, type, trigger, state, versions, engine_versions, rule_map_version, formula_version, started_at, finished_at) values (?, 'full', 'user', 'completed', '{}', 'alfa 1 / axe 1', '1', '1', '2026-12-01', '2026-12-01')").run(siteA).lastInsertRowid);
    const issue = Number(db.prepare("insert into issues (site_id, fingerprint, check_id, criteria, scored, state, first_seen_scan, last_seen_scan) values (?, 'aaa-1', 'target-size-enhanced', '[\"2.5.5\"]', 0, 'open', ?, ?)").run(siteA, scan, scan).lastInsertRowid);
    const list = async () => ((await (await call(`/api/sites/${siteA}/issues?group=none&scored=all`, { as: who.viewer })).json()) as { rows: { id: number }[] }).rows.map((r) => r.id);
    expect(await list()).not.toContain(issue);
    for (const path of ["", "/pages", "/report.csv"]) {
      const answer = await call(`/api/issues/${issue}${path}`, { as: who.editor });
      expect(answer.status).toBe(404);
      expect(await answer.text()).toContain("not a failure of the standard");
    }
    for (const as of [who.viewer, who.editor]) expect((await call(`/api/issues/${issue}/mark`, { as, method: "POST", body: { state: "false-positive", reason: "The engine is wrong here." } })).status).toBe(403);
    const screen = await call(`/issues/${issue}`, { as: who.viewer, headers: { accept: "text/html" } });
    expect(screen.status).toBe(404);
    expect(await screen.text()).toContain("Not part of WCAG 2.1 AA.");
    const put = (as: Who, alsoShow: string[]) => call(`/api/sites/${siteA}/settings`, { as, method: "PUT", body: { alsoShow } });
    expect((await put(who.viewer, ["aaa"])).status).toBe(403);
    expect((await put(who.admin, ["everything"])).status).toBe(400);
    expect((await put(who.admin, ["aaa"])).status).toBe(200);
    expect(await list()).toContain(issue);
    expect((await call(`/api/issues/${issue}`, { as: who.viewer })).status).toBe(200);
    expect((await put(who.admin, [])).status).toBe(200);
    expect(await list()).not.toContain(issue);
    db.prepare("delete from issues where id = ?").run(issue);
    db.prepare("delete from scans where id = ?").run(scan);
  });

  it("no editor or auditor adds or deletes sites, sets robots.txt aside, or sees admin screens", async () => {
    for (const person of [who.editor, who.viewer]) {
      expect((await call("/api/sites", { as: person, method: "POST", body: { name: "New", baseUrl: "https://new.example.org/" } })).status).toBe(403);
      expect((await call(`/api/sites/${siteA}`, { as: person, method: "DELETE", body: { confirm: "Site A, renamed" } })).status).toBe(403);
      for (const path of ["/api/admin/users", "/api/admin/audit", "/api/admin/system", "/api/admin/public"]) expect((await call(path, { as: person })).status, path).toBe(403);
      // The evidence and the ledger are for whoever audits.
      for (const path of ["/api/admin/evidence", "/api/admin/ledger", "/api/admin/ledger/export", "/api/admin/notes.csv", `/api/admin/questions/score?site=${siteA}`, `/api/admin/questions/score/export?site=${siteA}`]) expect((await call(path, { as: person })).status, path).toBe(person === who.viewer ? 200 : 403);
      expect((await call("/api/admin/ledger/verify", { as: person, method: "POST", body: {} })).status).toBe(person === who.viewer ? 200 : 403);
      expect((await call("/api/admin/backup-copy", { as: person, method: "POST", body: {} })).status).toBe(403);
      expect((await call("/api/admin/invitations", { as: person, method: "POST", body: { email: "x@example.org", role: "admin" } })).status).toBe(403);
      expect((await call(`/api/admin/users/1`, { as: person, method: "POST", body: { role: "viewer" } })).status).toBe(403);
    }
    // An admin reads the ledger, downloads it and checks it; the check is in the audit log.
    expect((await call("/api/admin/evidence", { as: who.admin })).status).toBe(200);
    // A superadmin may ask for a copy in a second place; there is none on this server, which it says.
    const copy = await call("/api/admin/backup-copy", { as: who.admin, method: "POST", body: {} });
    expect(copy.status).toBe(409);
    expect(await copy.text()).toContain("No second place");
    expect((await call("/api/admin/backup-copy", { method: "POST", body: {} })).status).toBe(401);
    // The full status: an admin sees the server's own details; anyone else sees counts for their own sites and nothing of the server.
    const forAdmin = (await (await call("/api/status", { as: who.admin })).json()) as Record<string, unknown>;
    expect(Object.keys(forAdmin).sort()).toEqual(["admin", "at", "backup", "database", "day", "last", "ledger", "level", "memory", "offsite", "queue", "scans", "scansTotal", "siteChanges", "sites", "version", "waiting", "web", "worker"]);
    for (const person of [who.editor, who.viewer]) {
      const said = (await (await call("/api/status", { as: person })).json()) as Record<string, unknown>;
      expect(Object.keys(said).sort()).toEqual(["admin", "at", "day", "last", "level", "queue", "scans", "scansTotal", "sites", "waiting"]);
      // The scans listed under the counts are of sites this person may see, and of no other.
      for (const scan of [...(said.scans as { siteId: number }[]), ...(said.waiting as { siteId: number }[])]) expect((await call(`/api/sites/${scan.siteId}`, { as: person })).status).toBe(200);
      if (person === who.viewer) expect(said.sites).toBe(forAdmin.sites);
      else expect(said.sites as number).toBeLessThan(forAdmin.sites as number);
    }
    expect((await call(`/api/admin/evidence?site=${siteA}`, { as: who.admin })).status).toBe(200);
    expect((await call("/api/admin/ledger?kind=page&from=2026-01-01", { as: who.admin })).status).toBe(200);
    // The auditor's questions: ten, each answered for one site, and each a file. The download is in the audit log.
    const { questions } = (await (await call("/api/admin/evidence", { as: who.admin })).json()) as { questions: { id: string }[] };
    expect(questions).toHaveLength(10);
    for (const { id } of questions) expect((await call(`/api/admin/questions/${id}?site=${siteA}`, { as: who.admin })).status, id).toBe(200);
    for (const path of ["/api/admin/questions/score", "/api/admin/questions/nothing?site=1", "/api/admin/questions/score?site=999999", "/api/admin/questions/score/export?site=999999"]) expect((await call(path, { as: who.admin })).status, path).toBe(404);
    const asked = await call(`/api/admin/questions/scans/export?site=${siteA}`, { as: who.admin });
    expect(asked.headers.get("content-type")).toMatch(/text\/csv/);
    expect((await asked.text()).split("\r\n")[5]).toContain("started (UTC)");
    expect(await (await call("/api/admin/audit", { as: who.admin })).text()).toContain("question-scans");
    // The numbers beside the entries go on from list to list, newest first.
    const newest = (await (await call("/api/admin/audit", { as: who.admin })).json()) as { total: number; start: number; rows: { id: number }[] };
    expect([newest.start, newest.total >= newest.rows.length]).toEqual([0, true]);
    const older = (await (await call(`/api/admin/audit?before=${newest.rows[2]!.id}`, { as: who.admin })).json()) as typeof newest;
    expect([older.start, older.total >= newest.total, older.rows[0]!.id]).toEqual([3 + (older.total - newest.total), true, newest.rows[3]!.id]);
    // The same answers on the site's own page: for an auditor, and not for an editor who was not given it.
    const page = (await (await call(`/api/sites/${siteA}/evidence`, { as: who.viewer })).json()) as { answers: { rows: unknown[] }[] };
    expect(page.answers).toHaveLength(10);
    expect((await call(`/api/sites/${siteB}/evidence`, { as: who.editor })).status).toBe(404);
    expect((await call(`/api/sites/${siteA}/picture`, { as: who.viewer })).status).toBe(200);
    expect((await call(`/api/sites/${siteB}/picture`, { as: who.editor })).status).toBe(404);
    // The bar's two links are told apart: the account link never carries a name such as "admin".
    expect(await (await call("/", { as: who.admin, headers: { accept: "text/html" } })).text()).toMatch(/<a[^>]*href="\/account"[^>]*><span class="sr-only">Your account: <\/span>admin@example\.org<\/a>/);
    const file = await call("/api/admin/ledger/export", { as: who.admin });
    expect(file.headers.get("content-type")).toMatch(/text\/csv/);
    expect((await file.text()).split("\r\n")[5]).toContain("Hash of the entry before");
    const verified = await call("/api/admin/ledger/verify", { as: who.admin, method: "POST", body: {} });
    // The ledger is whole. A test above stored a page after its scan had ended, which the scanner never does: that scan’s results are pointed out, and no other.
    const found = (await verified.json()) as { ok: boolean; brokenAt: unknown; compared: { ok: boolean; differ: { why: string }[] } };
    expect(found).toMatchObject({ ok: true, brokenAt: null, compared: { ok: false, differing: 2 } });
    expect(new Set(found.compared.differ.map((d) => d.why))).toEqual(new Set(["no scan recorded this result"]));
    // What was found is on the public summary from then on, in counts.
    const record = ((await (await call("/api/public/summary")).json()) as { record?: Record<string, unknown> }).record;
    if (record) expect(Object.keys(record).sort()).toEqual(["at", "before", "differing", "late", "ok", "pages", "same"]);
    expect(auth.auditLog(accounts, { limit: 20 }).map((row) => row.action)).toContain("ledger.verified");
    expect((await call(`/api/sites/${siteA}/settings`, { as: who.editor, method: "PUT", body: { robotsOverride: true, robotsReason: "ours" } })).status).toBe(403);
    expect((await call(`/api/sites/${siteA}/cancel`, { as: who.editor, method: "POST", body: { what: "running" } })).status).toBe(403);
  });

  it("what waits is cancelled by its number, by the one who asked for it alone or an admin; and nobody asks without end", async () => {
    const site = createSite(db, { name: "Queued", baseUrl: "https://queued.example.org/" }).id;
    const post = (as: Who, what: string, body: unknown) => call(`/api/sites/${site}/${what}`, { as, method: "POST", body });
    const waiting = () => (db.prepare("select id, type from scan_requests where site_id = ? and state = 'queued' order by id").all(site) as { id: number; type: string }[]);
    expect((await post(who.admin, "scan", { type: "full" })).status).toBe(200);
    expect((await post(who.admin, "scan", { type: "urls", urls: ["https://queued.example.org/a"] })).status).toBe(200);
    const [full, pages] = waiting() as unknown as [{ id: number }, { id: number }];
    expect((await post(who.admin, "cancel", { what: "queued" })).status).toBe(400);
    expect((await post(who.admin, "cancel", { what: 12345, scan: 1 })).status).toBe(400);
    expect((await post(who.admin, "cancel", { what: "queued", request: pages.id })).status).toBe(200);
    expect(waiting()).toMatchObject([{ id: full.id, type: "full" }]);
    const queue = (await (await call("/api/queue", { as: who.admin })).json()) as { scans: Record<string, number>; rebuilds: Record<string, number> };
    expect(Object.keys(queue).sort()).toEqual(["rebuilds", "scans"]);
    expect(queue.scans.yours).toBeGreaterThanOrEqual(1);
    expect((await call("/api/queue", {})).status).toBe(401);
    // Joining what waits already adds nothing, and is not a line in the audit log each time.
    const lines = () => auth.auditLog(accounts, { limit: 500 }).filter((row) => row.action === "scan.requested" && row.target === `site:${site}`).length;
    const before = lines();
    const answers = await Promise.all(Array.from({ length: 80 }, () => post(who.admin, "scan", { type: "full" }).then((r) => r.status)));
    expect(answers).toContain(429);
    expect(answers.filter((status) => status === 200).length).toBeLessThanOrEqual(60);
    expect(lines()).toBe(before);
    cancelRequest(db, full.id);
  });

  it("every screen of a site has the site's short name in its address, and never another site's", async () => {
    const site = createSite(db, { name: "Named", baseUrl: "https://named.example.org/" }).id;
    const scan = startScan(db, site, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "4" } as never, pagesFound: 1, state: "scanning" });
    finishScan(db, scan, "cancelled");
    const leads = async (path: string, as: Who = who.admin) => {
      const res = await call(path, { as, stay: true });
      return [res.status, res.headers.get("location")];
    };
    expect(await leads(`/sites/${site}`)).toEqual([302, "/sites/named"]);
    expect(await leads(`/sites/${site}/issues?owner=all&state=open`)).toEqual([302, "/sites/named/issues?owner=all&state=open"]);
    expect(await leads("/sites/named/issues")).toEqual([200, null]);
    // One scan, by its number alone or under the wrong site: under its own.
    for (const path of [`/scans/${scan}`, `/sites/a/scans/${scan}`, `/sites/${site}/scans/${scan}`]) expect(await leads(path), path).toEqual([302, `/sites/named/scans/${scan}`]);
    expect(await leads(`/sites/named/scans/${scan}`)).toEqual([200, null]);
    // The links on the screen have it too.
    const html = await (await call("/sites/named", { as: who.admin })).text();
    expect(html).toContain('href="/sites/named/settings"');
    expect(html).not.toContain(`href="/sites/${site}`);
    // An admin changes it; the old one is then nobody's, and the number still leads there.
    const name = (slug: string, as: Who) => call(`/api/sites/${site}/settings`, { as, method: "PUT", body: { slug } });
    expect((await name("other", who.editor)).status).toBe(403);
    for (const wrong of ["12", "../admin", "a"]) expect((await name(wrong, who.admin)).status, wrong).toBe(400);
    expect((await name("renamed", who.admin)).status).toBe(200);
    expect(await leads(`/sites/${site}/review`)).toEqual([302, "/sites/renamed/review"]);
    expect((await leads("/sites/named"))[0]).toBe(404);
    db.prepare("update sites set deleting_at = '2026-01-01' where id = ?").run(site);
    for (const path of ["/sites/renamed", `/sites/${site}`, `/scans/${scan}`]) expect((await leads(path))[0], path).toBe(404);
  });

  it("tells nobody the names of sites they may not see", async () => {
    const names = async (as: Who) => Object.keys((await (await call("/api/sites/names", { as })).json()) as object).map(Number);
    const seen = async (as: Who) => ((await (await call("/api/sites", { as })).json()) as { sites: { id: number }[] }).sites.map((x) => x.id);
    for (const as of [who.admin, who.editor, who.viewer]) expect((await names(as)).sort()).toEqual((await seen(as)).sort());
    expect((await call("/api/sites/names")).status).toBe(401);
    expect((await call("/api/where/scans/1")).status).toBe(401);
    expect((await call("/api/where/users/1", { as: who.admin })).status).toBe(404);
  });

  it("beside a score stand the links to what is left to do", async () => {
    const site = createSite(db, { name: "Boxed", baseUrl: "https://boxed.example.org/" }).id;
    const scan = startScan(db, site, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "4" } as never, pagesFound: 1, state: "scanning" });
    storePage(db, site, scan, { url: "https://boxed.example.org/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], popUp: { behind: 9, buttons: ["Close"], pressed: null }, score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    const html = await (await call(`/sites/${site}`, { as: who.admin, headers: { accept: "text/html" } })).text();
    expect(html).toContain("/sites/boxed/settings#press");
    expect(html).toContain("/sites/boxed/pages?status=covered");
    db.prepare("update sites set deleting_at = '2026-01-01' where id = ?").run(site);
  });

  it("a running scan says which kind it is, apart from the kind of the last one", async () => {
    const site = createSite(db, { name: "Kinds", baseUrl: "https://kinds.example.org/" }).id;
    const versions = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
    finishScan(db, startScan(db, site, { type: "incremental", trigger: "schedule", versions, pagesFound: 1, state: "scanning" }), "completed");
    const running = startScan(db, site, { type: "full", trigger: "user", versions, pagesFound: 4, state: "scanning" });
    const read = async (path: string) => (await (await call(path, { as: who.admin, headers: { accept: "text/html" } })).text()).replace(/<!--.*?-->/g, "");
    for (const path of ["/", `/sites/${site}`, `/sites/${site}/scans`]) {
      const html = await read(path);
      expect(html, path).toContain("Full scan: every page");
      expect(html, path).toContain('aria-label="Full scan progress: 0 percent"');
      expect(html, path).toContain("Last completed scan");
    }
    // The buttons carry the same two words, and nothing promises that an incremental scan reads pages for their open issues: it does not.
    const overview = await read(`/sites/${site}`);
    expect(overview).toContain("Scan now (full)");
    expect(overview).toContain("Only what changed (incremental)");
    expect(overview).not.toContain("pages with open issues");
    finishScan(db, running, "cancelled");
    db.prepare("update sites set deleting_at = '2026-01-01' where id = ?").run(site);
  });

  it("an editor names the button to press first, a viewer cannot, and it is in the audit log", async () => {
    const at = `/api/sites/${siteA}/settings`;
    expect((await call(at, { as: who.viewer, method: "PUT", body: { pressFirst: "Close" } })).status).toBe(403);
    expect(await (await call(at, { as: who.admin, method: "PUT", body: { pressFirst: " No  thanks " } })).json()).toMatchObject({ changed: ["press_first"] });
    expect(((await (await call(at, { as: who.viewer })).json()) as { settings: { pressFirst: string } }).settings.pressFirst).toBe("No thanks");
    expect(auth.auditLog(accounts, { limit: 5 }).some((row) => row.action === "site.settings-changed" && JSON.stringify(row).includes("press_first"))).toBe(true);
    expect((await call(`/api/sites/${siteA}/pages?status=covered`, { as: who.viewer })).status).toBe(200);
    await call(at, { as: who.admin, method: "PUT", body: { pressFirst: "" } });
  });

  it("takes a backup by itself when it has none, and tells an admin how that stands", async () => {
    // It began when the app started, in a process of its own; an account that is not an admin's is told nothing of it (above).
    interface Backup { state: string; last: { file: string; holds: { sites: number } } | null; kept: number }
    let backup: Backup | null = null;
    for (let i = 0; i < 100; i++) {
      backup = ((await (await call("/api/status", { as: who.admin })).json()) as { backup: Backup }).backup;
      if (backup.state !== "none") break;
      await new Promise((done) => setTimeout(done, 100));
    }
    expect(backup).toMatchObject({ state: "ok", kept: 1, last: { holds: { sites: 2 } } });
    expect(readdirSync(join(dir, "backups", "nightly"))).toContain(backup!.last!.file);
    expect(JSON.stringify(backup)).not.toContain(dir);
  });

  it("the files of every site: each person’s sites alone, nothing signed out, and only who may change a site has a file checked again", async () => {
    const names = async (as: Who) => ((await (await call("/api/files", { as })).json()) as { sites: { id: number }[] }).sites.map((s) => s.id).sort();
    expect(await names(who.editor)).toEqual([siteA]);
    expect(await names(who.viewer)).toEqual(expect.arrayContaining([siteA, siteB]));
    expect((await call("/api/files")).status).toBe(401);
    const page = db.prepare("select id from pages where site_id = ? limit 1").get(siteB) as { id: number };
    const file = Number(db.prepare("insert into files (site_id, url, kind, first_seen_at, last_seen_at, checked_at, answer) values (?, 'https://files.test/again.pdf', 'pdf', '2026-12-01', '2026-12-01', '2026-12-01', 'file')").run(siteB).lastInsertRowid);
    db.prepare("insert into file_links (file_id, page_id, shown) values (?, ?, 1)").run(file, page.id);
    const again = async (as: Who | undefined, site = siteB) => (await call(`/api/sites/${site}/files/${file}`, { method: "POST", body: {}, ...(as ? { as } : {}) })).status;
    const checked = () => (db.prepare("select checked_at from files where id = ?").get(file) as { checked_at: string | null }).checked_at;
    expect([await again(undefined), await again(who.viewer), await again(who.editor), await again(who.admin, siteA)]).toEqual([401, 403, 404, 404]);
    expect(checked()).not.toBeNull();
    expect(await again(who.admin)).toBe(200);
    expect(checked()).toBeNull();
    for (const as of [who.viewer, who.admin]) expect(await (await call("/files", { as })).text()).toContain("Every number opens the files behind it");
    db.prepare("delete from files where id = ?").run(file);
  });

  it("the file of every site’s issues is refused while a scan of one of them is unfinished, and the button says why", async () => {
    const unfinished = db.prepare("select id, state from scans where state not in ('completed', 'failed', 'cancelled')").all() as { id: number; state: string }[];
    const requests = db.prepare("select id from scan_requests where state = 'queued'").all() as { id: number }[];
    const setScan = db.prepare("update scans set state = ? where id = ?");
    const setRequest = db.prepare("update scan_requests set state = ? where id = ?");
    for (const { id } of unfinished) setScan.run("cancelled", id);
    for (const { id } of requests) setRequest.run("cancelled", id);
    const file = async (as: Who) => (await call("/api/export/report.csv", { as })).status;
    const button = async () => /<button[^>]*aria-disabled="true"[^>]*>(?:(?!<\/button>).)*Download every open issue on every site/s.test(await (await call("/", { as: who.viewer })).text());
    try {
      expect([await file(who.viewer), await file(who.editor), await button()]).toEqual([200, 200, false]);
      for (const state of ["scanning", "paused", "queued"]) {
        const scan = db.prepare("insert into scans (site_id, type, trigger, state, started_at, versions, engine_versions, rule_map_version, formula_version) values (?, 'full', 'user', ?, ?, '{}', '', '', '')").run(siteB, state, new Date().toISOString()).lastInsertRowid;
        const refused = await call("/api/export/report.csv", { as: who.viewer });
        expect([refused.status, await refused.text()], state).toEqual([409, expect.stringContaining("no scan is running or waiting")]);
        expect(await button(), state).toBe(true);
        // An editor's file does not have that site, and a site's own file is not held back.
        expect(await file(who.editor), state).toBe(200);
        expect((await call(`/api/sites/${siteB}/export/report.csv`, { as: who.viewer })).status, state).toBe(200);
        db.prepare("delete from scans where id = ?").run(scan);
      }
    } finally {
      for (const { id, state } of unfinished) setScan.run(state, id);
      for (const { id } of requests) setRequest.run("queued", id);
    }
  });

  it("four roles: an auditor downloads what they read, and an admin does everything but people, the public summary, and deleting a site", async () => {
    expect((await call(`/api/sites/${siteA}/issues`, { as: who.viewer })).status).toBe(200);
    for (const file of ["report", "issues", "pages", "success-criteria", "needs-review"]) {
      expect((await call(`/api/sites/${siteA}/export/${file}.csv`, { as: who.viewer })).status).toBe(200);
      expect((await call(`/api/sites/${siteA}/export/${file}.csv`, { as: who.editor })).status).toBe(200);
    }
    expect((await call(`/api/sites/${siteA}/report`, { as: who.viewer })).status).toBe(200);
    const report = await call(`/api/sites/${siteA}/report`, { as: who.editor });
    expect(report.status).toBe(200);
    const onPaper = (await report.json()) as { preparedBy: object; criteria: unknown[]; pages: unknown[] };
    expect(Object.keys(onPaper.preparedBy).sort()).toEqual(["email", "name"]);
    expect(Array.isArray(onPaper.criteria) && Array.isArray(onPaper.pages)).toBe(true);
    // Third-party content on every site: those this account may see, and nobody signed out.
    const seen = (await (await call("/api/third-party", { as: who.editor })).json()) as { sites: { id: number }[] };
    expect(seen.sites.map((s) => s.id)).toEqual([siteA]);
    expect((await call("/api/export/third-party-content.csv", { as: who.editor })).status).toBe(200);
    for (const path of ["/api/third-party", "/api/export/third-party-content.csv"]) expect((await call(path)).status).toBe(401);

    // The first account is a superadmin; it makes an admin.
    const made = await call("/api/admin/invitations", { as: who.admin, method: "POST", body: { email: "manager@example.org", role: "admin" } });
    const token = ((await made.json()) as { link: string }).link.split("/invite/")[1]!;
    const password = "copper lantern sparrow 58 tundra";
    expect((await call("/api/auth/invitation", { method: "POST", body: { token, name: "Mid Admin", password } })).status).toBe(200);
    const manager = await signIn("manager@example.org", password);
    const users = ((await (await call("/api/admin/users", { as: who.admin })).json()) as { users: { id: number; email: string; role: string }[] }).users;
    expect(users.find((u) => u.email === "admin@example.org")!.role).toBe("superadmin");
    expect(users.find((u) => u.email === "manager@example.org")!.role).toBe("admin");

    // An admin: every site, adding sites, scans, settings, downloads and the admin screens that only read.
    for (const path of [`/api/sites/${siteA}`, `/api/sites/${siteB}`, `/api/sites/${siteA}/export/report.csv`, "/api/admin/audit", "/api/admin/system", "/api/admin/evidence", "/api/admin/ledger"]) expect((await call(path, { as: manager })).status, path).toBe(200);
    const site = { method: "POST", body: { name: "Site D", baseUrl: "https://d.example.org/" } };
    for (const as of [who.viewer, who.editor]) expect((await call("/api/sites", { as, ...site })).status).toBe(403);
    const added = await call("/api/sites", { as: manager, ...site });
    expect(added.status).toBe(200);
    const { id } = (await added.json()) as { id: number };
    expect((await call(`/api/sites/${id}/settings`, { as: manager, method: "PUT", body: { name: "Site D, renamed" } })).status).toBe(200);
    // Not people, not the public summary, not deleting a site, not a webhook, nor what holds for the whole app.
    expect((await call(`/api/sites/${id}/rebuild-hook`, { as: manager, method: "PUT", body: { hook: "https://api.netlify.com/build_hooks/0123456789abcdef01234567", project: "00000000-1111-4222-8333-444444444444" } })).status).toBe(403);
    expect((await call("/api/admin/file-servers", { as: manager, method: "PUT", body: { servers: [] } })).status).toBe(403);
    expect(await (await call("/admin/system", { as: manager })).text()).toContain("ask for Superadmin access");
    expect((await call("/api/admin/public", { as: manager })).status).toBe(403);
    // Editors and auditors an admin invites, changes and removes, after saying again who they are.
    type Row = { id: number; email: string; role: string; mine: boolean; two_step: number | null; daysLeft: number | null; last_sign_in: string | null };
    const listed = async () => (await (await call("/api/admin/users", { as: manager })).json()) as { isSuper: boolean; users: Row[] };
    const invited = (body: Record<string, unknown>) => call("/api/admin/invitations", { as: manager, method: "POST", body: { email: "temp@example.org", role: "viewer", ...body } });
    expect((await invited({})).status).toBe(403);
    expect(await again(manager, password)).toBe(200);
    for (const role of ["admin", "superadmin"]) expect((await invited({ role })).status, role).toBe(403);
    for (const accessDays of [3, 90, null]) expect((await invited({ accessDays })).status, String(accessDays)).toBe(403);
    const forTemp = await invited({});
    expect(forTemp.status).toBe(200);
    const tempToken = ((await forTemp.json()) as { link: string }).link.split("/invite/")[1]!;
    expect((await call("/api/auth/invitation", { method: "POST", body: { token: tempToken, name: "Temp Person", password: "velvet anchor maple 27 comet" } })).status).toBe(200);
    const list = await listed();
    const boss = list.users.find((u) => u.email === "admin@example.org")!;
    const temp = list.users.find((u) => u.email === "temp@example.org")!;
    expect(list.isSuper).toBe(false);
    expect(boss).toMatchObject({ mine: false, two_step: null, two_step_by: null, daysLeft: null });
    expect(temp).toMatchObject({ mine: true, daysLeft: 30 });
    expect(temp.last_sign_in).not.toBeNull();
    const to = (id: number, body: Record<string, unknown>) => call(`/api/admin/users/${id}`, { as: manager, method: "POST", body });
    for (const body of [{ disabled: true }, { role: "viewer" }, { signOut: true }, { unlock: true }, { twoStepOff: true }, { name: "x" }]) expect((await to(boss.id, body)).status, JSON.stringify(body)).toBe(403);
    for (const body of [{ role: "admin" }, { role: "superadmin" }, { twoStepOff: true }, { unlock: true }, { accessDays: 3 }, { accessDays: null }]) expect((await to(temp.id, body)).status, JSON.stringify(body)).toBe(403);
    expect((await call(`/api/admin/users/${temp.id}/reset`, { as: manager, method: "POST", body: {} })).status).toBe(403);
    expect((await to(temp.id, { role: "editor", siteIds: [siteA] })).status).toBe(200);
    const tempSession = await signIn("temp@example.org", "velvet anchor maple 27 comet");
    expect((await to(temp.id, { disabled: true })).status).toBe(200);
    expect((await call("/api/sites", { as: tempSession })).status).toBe(401);
    // An invitation a superadmin made for an admin is not an admin's to end.
    const forBoss = await call("/api/admin/invitations", { as: who.admin, method: "POST", body: { email: "second@example.org", role: "admin" } });
    expect(forBoss.status).toBe(200);
    const waiting = accounts.prepare("select id from invitations where email = 'second@example.org'").get() as { id: number };
    expect((await call(`/api/admin/invitations/${waiting.id}`, { as: manager, method: "DELETE" })).status).toBe(403);
    // Past its end the account opens nothing, and only the right password is told why.
    expect((await call(`/api/admin/users/${temp.id}`, { as: who.admin, method: "POST", body: { disabled: false, accessDays: 3 } })).status).toBe(200);
    const last = await signIn("temp@example.org", "velvet anchor maple 27 comet");
    accounts.prepare("update users set access_until = '2026-01-01T00:00:00.000Z' where id = ?").run(temp.id);
    expect((await call("/api/sites", { as: last })).status).toBe(401);
    const refused = await call("/api/auth/login", { method: "POST", body: { email: "temp@example.org", password: "velvet anchor maple 27 comet", code: phone(temp.id) } });
    expect(refused.status).toBe(401);
    expect(await refused.text()).toContain("Your access has ended");
    expect((await call(`/api/admin/users/${users.find((u) => u.email === "manager@example.org")!.id}`, { as: manager, method: "POST", body: { role: "superadmin" } })).status).toBe(403);
    expect((await call("/api/admin/public", { as: manager, method: "PUT", body: { enabled: true } })).status).toBe(403);
    expect((await call(`/api/sites/${id}`, { as: manager, method: "DELETE", body: { confirm: "Site D, renamed" } })).status).toBe(403);
    expect((await call(`/api/sites/${id}`, { as: who.admin, method: "DELETE", body: { confirm: "Site D, renamed" } })).status).toBe(200);
  });

  it("the Check a page screen reads what it shows and nothing more, and answers as the site itself does", async () => {
    type Answer = { site: unknown; canEdit: boolean; spotChecks: { url: string; result: unknown }[] };
    const ask = db.prepare("insert into spot_checks (site_id, url, requested_by, state, result, error, created_at, finished_at) values (?, ?, ?, ?, ?, ?, ?, ?)");
    const at = (n: number) => `2026-12-26T10:0${n}:00.000Z`;
    const url = (n: number) => `https://a.example.org/checked-${n}`;
    ask.run(siteA, url(1), "admin@example.org", "done", '{"findings":[]}', null, at(1), at(2));
    ask.run(siteA, url(2), "editor@example.org", "done", "{not json", null, at(2), at(3));
    ask.run(siteA, url(3), "editor@example.org", "failed", null, "The page did not open.", at(3), at(4));
    ask.run(siteB, "https://b.example.org/other", "admin@example.org", "done", null, null, at(4), at(5));
    ask.run(null, "https://elsewhere.example.org/", "admin@example.org", "done", null, null, at(4), at(5));
    ask.run(siteA, url(4), "admin@example.org", "failed", null, null, at(5), at(6));
    ask.run(siteA, url(5), "admin@example.org", "running", null, null, at(6), null);
    ask.run(siteA, url(6), "editor@example.org", "queued", null, null, at(7), null);
    for (const [person, canEdit] of [[who.viewer, false], [who.editor, true], [who.admin, true]] as const) {
      const own = (await (await call(`/api/sites/${siteA}`, { as: person })).json()) as Answer;
      const res = await call(`/api/sites/${siteA}/check`, { as: person });
      expect(res.status).toBe(200);
      const read = (await res.json()) as Answer;
      expect(read).toEqual({ site: own.site, canEdit, spotChecks: own.spotChecks });
      expect(own.canEdit).toBe(canEdit);
      // The newest five of this site, whoever asked for them; what a check found is not sent with the list.
      expect(read.spotChecks.map((c) => c.url)).toEqual([6, 5, 4, 3, 2].map(url));
      expect(read.spotChecks.every((c) => c.result === null)).toBe(true);
    }
    // Refused in the same words: a site of somebody else's, one that never was, one deleted, one being deleted, and what is not a number.
    const gone = createSite(db, { name: "Site Gone", baseUrl: "https://gone.example.org/" }).id;
    deleteSite(db, gone);
    const going = createSite(db, { name: "Site Going", baseUrl: "https://going.example.org/" }).id;
    db.prepare("update sites set deleting_at = ? where id = ?").run(at(1), going);
    const said = async (path: string, as?: Who) => {
      const res = await call(path, as ? { as } : {});
      const { message, statusMessage } = (await res.json()) as Record<string, unknown>;
      return { status: res.status, message, statusMessage };
    };
    for (const id of [siteB, 987_654, gone, going, "0", "-1", "1.5", "abc", "1e999", "%20", `${siteA}x`]) {
      for (const person of [undefined, who.viewer, who.editor, who.admin]) {
        const expected = await said(`/api/sites/${id}`, person);
        if (id === siteB && (person === who.admin || person === who.viewer)) expect(expected.status).toBe(200);
        else expect(expected.status, String(id)).toBe(person ? 404 : 401);
        expect(await said(`/api/sites/${id}/check`, person), String(id)).toEqual(expected);
      }
    }
    // Signed out, the read says nothing (above) and the screen goes to sign-in.
    expect((await call(`/sites/${siteA}/check`)).headers.get("location")).toMatch(/^\/login/);
    // The screen itself: the site's name and the recent checks for everyone, the form for those who may use it.
    for (const [person, form] of [[who.viewer, false], [who.editor, true], [who.admin, true]] as const) {
      const html = await (await call(`/sites/${siteA}/check`, { as: person })).text();
      expect(html).toContain("Recent checks");
      expect(html).toContain(url(6));
      expect(html.includes('id="url"')).toBe(form);
      expect(html.includes("Checking a page needs Editor access to this site.")).toBe(!form);
      // Not the site's overview, which takes seconds to work out for a large site.
      expect(html).not.toContain("fixFirst");
    }
    db.exec("delete from spot_checks");
    db.prepare("delete from sites where id = ?").run(going);
  });

  it("an admin adds a site, and deletes one only by typing its name", async () => {
    const made = await call("/api/sites", { as: who.admin, method: "POST", body: { name: "Site C", baseUrl: "https://c.example.org/" } });
    expect(made.status).toBe(200);
    const { id } = (await made.json()) as { id: number };
    expect((await call(`/api/sites/${id}`, { as: who.admin, method: "DELETE", body: { confirm: "site c" } })).status).toBe(400);
    // A superadmin's session alone is not enough to delete a site: the password again.
    const root = await signIn("admin@example.org", PASSWORD.admin);
    const refused = await call(`/api/sites/${id}`, { as: root, method: "DELETE", body: { confirm: "Site C" } });
    expect([refused.status, JSON.stringify(await refused.json()).includes('"confirm":true')]).toEqual([403, true]);
    expect(await again(who.admin, PASSWORD.admin)).toBe(200);
    expect((await call(`/api/sites/${id}`, { as: who.admin, method: "DELETE", body: { confirm: "Site C" } })).status).toBe(200);
    expect((await call(`/api/sites/${id}`, { as: who.admin })).status).toBe(404);
    // Nobody can be given a site that is being deleted, and its number is never used for another site.
    const users = ((await (await call("/api/admin/users", { as: who.admin })).json()) as { users: { id: number; email: string; siteIds: number[] }[] }).users;
    const editor = users.find((u) => u.email === "editor@example.org")!;
    expect((await call(`/api/admin/users/${editor.id}`, { as: who.admin, method: "POST", body: { siteIds: [...editor.siteIds, id] } })).status).toBe(200);
    const after = ((await (await call("/api/admin/users", { as: who.admin })).json()) as { users: { id: number; siteIds: number[] }[] }).users.find((u) => u.id === editor.id)!;
    expect(after.siteIds).toEqual(editor.siteIds);
    const next = (await (await call("/api/sites", { as: who.admin, method: "POST", body: { name: "Site D", baseUrl: "https://d.example.org/" } })).json()) as { id: number };
    expect(next.id).toBeGreaterThan(id);
  });

  it("Status counts the last day's scans by kind, and names the sites added and deleted, to an admin only", async () => {
    const ended = (type: string, state: string, hoursAgo: number, pages: number) => db.prepare("insert into scans (site_id, type, trigger, state, pages_done, status_counts, started_at, finished_at, versions, engine_versions, rule_map_version, formula_version) values (?, ?, 'user', ?, ?, ?, ?, ?, '{}', 'x', 'x', 'x')").run(siteA, type, state, pages + 5, JSON.stringify({ scanned: pages, failed: 5 }), new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), new Date(Date.now() - hoursAgo * 3_600_000).toISOString());
    interface Said { day: { completed: number; pages: number; kinds: Record<string, unknown>[] }; siteChanges?: { added: { name: string; siteId: number | null }[]; deleted: { name: string; siteId: number | null }[] } }
    const ask = async (as: Who) => (await (await call("/api/status", { as })).json()) as Said;
    const before = (await ask(who.admin)).day;
    ended("full", "completed", 1, 10);
    ended("full", "failed", 2, 3);
    ended("incremental", "completed", 3, 4);
    ended("incremental", "completed", 25, 100); // more than a day ago
    const said = await ask(who.admin);
    expect(said.day.completed - before.completed).toBe(2);
    expect(said.day.pages - before.pages).toBe(17);
    expect(said.day.kinds.map((k) => k.type)).toEqual(["full", "incremental", "urls"]);
    const sum = (key: string) => said.day.kinds.reduce((n, k) => n + (k[key] as number), 0);
    for (const key of ["completed", "failed", "cancelled", "pages"] as const) expect(sum(key), key).toBe((said.day as unknown as Record<string, number>)[key]);
    // Site C was added and deleted above, Site D only added: a deleted site has no page left to open.
    expect(said.siteChanges!.added.map((s) => s.name)).toEqual(expect.arrayContaining(["Site C", "Site D"]));
    expect(said.siteChanges!.added.find((s) => s.name === "Site C")!.siteId).toBeNull();
    expect(said.siteChanges!.added.find((s) => s.name === "Site D")!.siteId).toEqual(expect.any(Number));
    expect(said.siteChanges!.deleted.map((s) => s.name)).toContain("Site C");
    expect((await ask(who.viewer)).siteChanges).toBeUndefined();
    // One line of the audit log that cannot be read is said to be so; it is no outage.
    accounts.prepare("insert into audit_log (at, actor, action, target, detail) values (?, 'cli', 'site.added', 'site:999', 'not json')").run(new Date().toISOString());
    expect((await ask(who.admin)).siteChanges!.added.map((s) => s.name)).toContain("not readable in the audit log");
    expect((await call("/api/admin/audit", { as: who.admin })).status).toBe(200);
  });

  it("every screen ends with a bar: the version, the last commit, the status, the changelog, security and the source", async () => {
    const bar = /<nav class="bottombar"[\s\S]*?<\/nav>/;
    const inside = bar.exec(await (await call("/", { as: who.admin })).text())![0];
    for (const part of [`a11yblick ${config.instance.version}`, "Last commit", `href="${config.instance.homepageDocs}"`, '<time datetime="', 'href="/status"', 'href="/security"', `href="${config.instance.homepage}whats-new/"`, `href="${config.instance.repository}"`]) expect(inside, part).toContain(part);
  });

  it("writes what was done to the audit log, with who did it", async () => {
    const { rows } = (await (await call("/api/admin/audit", { as: who.admin })).json()) as { rows: { actor: string; action: string }[] };
    const actions = rows.map((r) => `${r.actor} ${r.action}`);
    expect(actions).toContain("admin@example.org site.added");
    expect(actions).toContain("admin@example.org site.deleted");
    expect(actions).toContain("editor@example.org scan.requested");
    expect(actions).toContain("admin@example.org site.settings-changed");
    expect(actions).toContain("admin@example.org invitation.created");
  });
});

describe("notes", () => {
  const add = (site: number, body: Record<string, unknown>, as: Who) => call(`/api/sites/${site}/notes`, { as, method: "POST", body: { about: "site:", outcome: "will-not-fix", person: "Dana", body: "We will not fix this.\n\n— D.", ...body } });

  it("are added by those who may change the site, with the server's time and the signed-in name, and read by those who may see it", async () => {
    const before = Date.now();
    // A time or a name sent along is not taken.
    const made = (await (await add(siteA, { at: "2001-01-01T00:00:00Z", byName: "Someone else", by: { name: "Someone else" } }, who.editor)).json()) as { seq: number; at: string };
    expect(Date.parse(made.at)).toBeGreaterThanOrEqual(before);
    const seen = (await (await call(`/api/sites/${siteA}/notes?about=site:`, { as: who.viewer })).json()) as { canEdit: boolean; notes: Record<string, unknown>[] };
    expect(seen.canEdit).toBe(false);
    expect(seen.notes.at(-1)).toMatchObject({ seq: made.seq, body: "We will not fix this.\n\n— D.", person: "Dana", outcome: "will-not-fix" });
    expect(JSON.stringify(seen)).not.toContain("Someone else");
    expect((await add(siteA, {}, who.viewer)).status).toBe(403);
    expect((await add(siteB, {}, who.editor)).status).toBe(404);
    expect((await call(`/api/sites/${siteB}/notes/report`, { as: who.editor })).status).toBe(404);
    const report = (await (await call(`/api/sites/${siteA}/notes/report`, { as: who.viewer })).json()) as { check: { ok: boolean }; matters: unknown[] };
    expect(report.check.ok).toBe(true);
    expect(report.matters).toHaveLength(1);
    const log = await (await call("/api/admin/audit?action=note", { as: who.admin })).text();
    expect(log).toContain("note.added");
    expect(log).not.toContain("will not fix");
  });

  it("cannot be changed or removed through the app, and are about something the site has", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) for (const path of [`/api/sites/${siteA}/notes`, `/api/sites/${siteA}/notes/1`]) expect((await call(path, { as: who.admin, method, body: { body: "x" } })).status, `${method} ${path}`).toBeGreaterThanOrEqual(404);
    for (const about of ["page:999999", "issue:0", "supplier:nobody.example", "nothing:1", "", 7]) expect((await add(siteA, { about }, who.editor)).status, String(about)).toBe(404);
    expect((await add(siteA, { body: "  " }, who.editor)).status).toBe(400);
    expect((await add(siteA, { outcome: "maybe" }, who.editor)).status).toBe(400);
    expect((await add(siteA, { body: "x".repeat(60_001) }, who.editor)).status).toBe(400);
    const { notes } = (await (await call(`/api/sites/${siteA}/notes?about=site:`, { as: who.editor })).json()) as { notes: unknown[] };
    expect(notes).toHaveLength(1);
  });

  it("are downloaded by those who may see the site, and all of them by an auditor or an admin", async () => {
    expect((await call(`/api/sites/${siteA}/export/notes.csv`, { as: who.viewer })).status).toBe(200);
    expect(await (await call(`/api/sites/${siteA}/export/notes.csv`, { as: who.editor })).text()).toContain("We will not fix this.");
    expect((await call("/api/admin/notes.csv", { as: who.editor })).status).toBe(403);
    expect(await (await call("/api/admin/notes.csv", { as: who.admin })).text()).toContain("We will not fix this.");
  });

  it("are in no report shared by link and on no public page", async () => {
    const { link } = (await (await call(`/api/sites/${siteA}/shared`, { as: who.editor, method: "POST", body: { report: "others" } })).json()) as { link: string };
    const token = link.split("/").at(-1)!;
    for (const path of [`/shared/${token}`, `/api/shared/${token}`, "/summary", "/api/public/summary"]) expect(await (await call(path)).text(), path).not.toContain("will not fix");
  });
});

// After the tests that count notes and ledger entries: its scan, its page and its permanent notes stay.
describe("content on another service, passed by hand", () => {
  it("needs its author's address and a note, may be taken back, and keeps every note", async () => {
    const tell = (as: Parameters<typeof call>[1] extends { as?: infer W } | undefined ? W : never, body: unknown) => call(`/api/sites/${siteA}/elsewhere`, { as, method: "POST", body });
    // Passed by hand: only with the author's address and a note, and the note stays when the pass is taken back.
    // Listed only where a page that was scanned leads to it.
    const url = "https://a.example.org/leads-elsewhere";
    const scan = startScan(db, siteA, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never, pagesFound: 1, state: "scanning" });
    storePage(db, siteA, scan, { url, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    const page = (db.prepare("select id from pages where site_id = ? and url = ?").get(siteA, url) as { id: number }).id;
    recordElsewhere(db, siteA, page, ["https://storymaps.arcgis.com/stories/8607e513363e49f5b02a6e7d8a82432a"]);
    const read = async (as: Who) => ((await (await call(`/api/sites/${siteA}/others`, { as })).json()) as { elsewhere: { id: number; url: string; verified: { said: string; by: string } | null }[] }).elsewhere[0]!;
    const { id, url: content } = await read(who.viewer);
    const word = { id, say: "verified", said: "Its author wrote that it meets WCAG 2.1 A and AA." };
    expect((await tell(who.viewer, word)).status).toBe(403);
    expect((await tell(who.editor, { id, say: "verified" })).status).toBe(400);
    expect((await tell(who.editor, { ...word, said: " " })).status).toBe(400);
    expect((await read(who.viewer)).verified).toBeNull();
    expect((await tell(who.editor, word)).status).toBe(200);
    expect((await tell(who.editor, { ...word, said: "Checked again after the spring update." })).status).toBe(200);
    expect((await read(who.viewer)).verified).toMatchObject({ said: "Checked again after the spring update." });
    for (const path of ["record", "approvals"]) expect(await (await call(`/api/sites/${siteA}/${path}`, { as: who.viewer })).text(), path).toContain("Checked again after the spring update.");
    expect((await tell(who.editor, { id, say: "not-verified" })).status).toBe(200);
    expect((await read(who.viewer)).verified).toBeNull();
    const notes = ((await (await call(`/api/sites/${siteA}/notes?about=${encodeURIComponent(`supplier:${content}`)}`, { as: who.viewer })).json()) as { notes: { person: string; body: string }[] }).notes;
    expect(notes[0]!.body).toContain("Its author wrote that it meets");
    expect(notes).toHaveLength(2);
    expect(notes[1]!.body).toContain("Checked again after the spring update.");
    expect((await call(`/api/sites/${siteA}/content-picture?content=${id}`, { as: who.viewer })).status).toBe(404);
    expect((await call(`/api/sites/${siteA}/content-picture?content=${id}`)).status).toBe(401);
  });
});

describe("a report shared by link", () => {
  const make = async (site: number, report: string, as?: Who) => call(`/api/sites/${site}/shared`, { ...(as ? { as } : {}), method: "POST", body: { report } });
  const tokenOf = (link: string) => new URL(link).pathname.split("/")[2]!;
  let link = "";

  it("is made by someone who may change the site, and by nobody else", async () => {
    expect((await make(siteA, "images")).status).toBe(401);
    expect((await make(siteA, "images", who.viewer)).status).toBe(403);
    expect((await make(siteB, "images", who.editor)).status).toBe(404);
    expect((await make(siteA, "issues", who.admin)).status).toBe(400);
    const res = await make(siteA, "images", who.editor);
    expect(res.status).toBe(200);
    link = ((await res.json()) as { link: string }).link;
    expect(link).toMatch(/\/shared\/[A-Za-z0-9_-]{43}$/);
    const listed = await (await call(`/api/sites/${siteA}/shared`, { as: who.editor })).text();
    expect(listed).toContain("images");
    expect(listed).not.toContain(tokenOf(link));
    expect((await call(`/api/sites/${siteA}/shared`, { as: who.viewer })).status).toBe(403);
  });

  it("opens with no sign-in, asks not to be indexed, and carries these fields and no others", async () => {
    const token = tokenOf(link);
    const page = await call(`/shared/${token}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("noindex");
    expect(html).not.toContain("editor@example.org");
    const body = (await (await call(`/api/shared/${token}`)).json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["expiresAt", "images", "others", "pages", "report", "scannedAt", "site"]);
    expect(Object.keys(body.site as object).sort()).toEqual(["address", "name"]);
    expect(body.others).toBeNull();
    const other = tokenOf(((await (await make(siteA, "others", who.admin)).json()) as { link: string }).link);
    expect(await (await call(`/api/shared/${other}`)).json()).toMatchObject({ report: "others", images: null });
  });

  it("closes when its site is put behind a password, and none is made while it stands there", async () => {
    const token = tokenOf(((await (await make(siteA, "others", who.admin)).json()) as { link: string }).link);
    expect((await call(`/api/shared/${token}`)).status).toBe(200);
    accounts.prepare("insert into settings (key, value) values (?, ?)").run(`site-password:${siteA}`, JSON.stringify({ password: "not a real one", origin: "https://closed.invalid" }));
    try {
      for (const path of [`/api/shared/${token}`, `/api/shared/${token}/picture/1`]) expect((await call(path)).status, path).toBe(404);
      const refused = await make(siteA, "others", who.admin);
      expect(refused.status).toBe(400);
      expect(await refused.text()).toContain("behind a password");
    } finally {
      accounts.prepare("delete from settings where key = ?").run(`site-password:${siteA}`);
    }
  });

  it("opens nothing else, and only pictures of pages in the report", async () => {
    const token = tokenOf(link);
    expect((await call(`/api/shared/${token}/picture/1`)).status).toBe(404);
    expect((await call(`/api/shared/${token}`, { method: "POST", body: {} })).status).toBe(401);
    expect((await call(`/api/shared/${"x".repeat(43)}`)).status).toBe(404);
    expect((await call(`/shared/${"x".repeat(43)}`)).status).toBe(404);
    for (const path of ["/api/shared", "/api/shared/short", `/api/shared/${token}/else`, `/api/sites/${siteA}/images`, `/api/sites/${siteA}/shared`, "/api/pages/1/shot"]) expect((await call(path)).status, path).toBe(401);
  });

  it("is put together for a few readers at a time, and a flood of them is turned away", async () => {
    const [page, answer] = [`/shared/${tokenOf(link)}`, `/api/shared/${tokenOf(link)}`];
    for (const path of [page, answer]) {
      // All in one breath, on one connection.
      const said = await new Promise<string>((resolve, reject) => {
        const { hostname, port, host } = new URL(origin);
        const socket = connect(Number(port), hostname, () => socket.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\n\r\n`.repeat(59) + `GET ${path} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
        let text = "";
        socket.setEncoding("latin1").on("data", (part) => (text += part)).on("end", () => resolve(text)).on("error", reject);
      });
      const answers = said.match(/HTTP\/1\.1 \d+/g)!.map((line) => line.slice(-3));
      expect(answers, path).toHaveLength(60);
      expect(new Set(answers), path).toEqual(new Set(["200", "429"]));
      expect((await call(path)).status, path).toBe(200);
    }
  });

  it("still opens after readers have hung up in the middle", async () => {
    const [page, answer] = [`/shared/${tokenOf(link)}`, `/api/shared/${tokenOf(link)}`];
    const { hostname, port, host } = new URL(origin);
    for (const path of [page, answer]) {
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve, reject) => {
          const socket = connect(Number(port), hostname, () => socket.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\n\r\n`.repeat(20)));
          socket.once("data", () => socket.destroy()).on("close", () => resolve()).on("error", reject);
        });
      }
      const seen = await Promise.race([call(path).then((r) => r.status), new Promise((resolve) => setTimeout(() => resolve("no answer"), 5000))]);
      expect(seen, path).toBe(200);
    }
  });

  it("closes as soon as it is turned off, by someone who may change that site", async () => {
    const { links } = (await (await call(`/api/sites/${siteA}/shared`, { as: who.admin })).json()) as { links: { id: number; report: string }[] };
    const id = links.find((l) => l.report === "images")!.id;
    expect((await call(`/api/sites/${siteA}/shared/${id}`, { as: who.viewer, method: "DELETE" })).status).toBe(403);
    expect((await call(`/api/sites/${siteB}/shared/${id}`, { as: who.admin, method: "DELETE" })).status).toBe(404);
    expect((await call(`/api/sites/${siteA}/shared/${id}`, { as: who.editor, method: "DELETE" })).status).toBe(200);
    expect((await call(`/api/shared/${tokenOf(link)}`)).status).toBe(404);
    expect(JSON.stringify(auth.auditLog(accounts))).not.toContain(tokenOf(link));
  });
});

describe("sessions", () => {
  it("a disabled account's session stops working at once", async () => {
    const users = ((await (await call("/api/admin/users", { as: who.admin })).json()) as { users: { id: number; email: string }[] }).users;
    const viewer = users.find((u) => u.email === "viewer@example.org")!;
    // A live status stream that is already open ends too.
    const stream = await call("/api/status/stream", { as: who.viewer });
    expect(stream.status).toBe(200);
    expect((await call(`/api/admin/users/${viewer.id}`, { as: who.admin, method: "POST", body: { disabled: true } })).status).toBe(200);
    expect((await call("/api/sites", { as: who.viewer })).status).toBe(401);
    const reader = stream.body!.getReader();
    const ended = await Promise.race([
      (async () => {
        for (;;) if ((await reader.read()).done) return true;
      })(),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 8000)),
    ]);
    if (!ended) await reader.cancel();
    expect(ended).toBe(true);
  });

  it("an admin cannot disable or demote the last admin", async () => {
    const users = ((await (await call("/api/admin/users", { as: who.admin })).json()) as { me: number }).me;
    expect((await call(`/api/admin/users/${users}`, { as: who.admin, method: "POST", body: { disabled: true } })).status).toBe(400);
    expect((await call(`/api/admin/users/${users}`, { as: who.admin, method: "POST", body: { role: "viewer" } })).status).toBe(400);
  });

  it("changing the password needs the current one, and signs the other sessions out", async () => {
    const second = await signIn("editor@example.org", PASSWORD.editor);
    expect((await call("/api/auth/account", { as: who.editor, method: "POST", body: { currentPassword: "wrong wrong wrong", newPassword: "saddle orbit pumpkin 58 ferry", code: "123456" } })).status).toBe(400);
    expect((await call("/api/auth/account", { as: who.editor, method: "POST", body: { currentPassword: PASSWORD.editor, newPassword: "saddle orbit pumpkin 58 ferry", code: phone(holderOf(who.editor)) } })).status).toBe(200);
    expect((await call("/api/auth/me", { as: who.editor })).status).toBe(200);
    expect((await call("/api/auth/me", { as: second })).status).toBe(401);
  });

  it("signing out ends the session", async () => {
    expect((await call("/api/auth/logout", { as: who.editor, method: "POST", body: {} })).status).toBe(200);
    expect((await call("/api/auth/me", { as: who.editor })).status).toBe(401);
  });

  it("a session is not a way to guess the password: five wrong tries end every session", async () => {
    const one = await signIn("editor@example.org", "saddle orbit pumpkin 58 ferry");
    const two = await signIn("editor@example.org", "saddle orbit pumpkin 58 ferry");
    const guess = (n: number) => call("/api/auth/account", { as: one, method: "POST", body: { currentPassword: `not it ${n}`, newPassword: "walnut trolley 93 glacier moth", code: "123456" } });
    for (let n = 1; n <= 4; n++) expect((await guess(n)).status).toBe(400);
    expect((await guess(5)).status).toBe(401);
    expect((await call("/api/auth/me", { as: one })).status).toBe(401);
    expect((await call("/api/auth/me", { as: two })).status).toBe(401);
    // The password did not change.
    await signIn("editor@example.org", "saddle orbit pumpkin 58 ferry");
    const entries = ((await (await call("/api/admin/audit", { as: who.admin })).json()) as { rows: { action: string }[] }).rows.map((r) => r.action);
    expect(entries.filter((a) => a === "account.password-check-failed").length).toBeGreaterThanOrEqual(5);
  });

  it("wrong tries sent all at once are counted as surely as one after another", async () => {
    const extra = await signIn("admin@example.org", PASSWORD.admin);
    const answers = await Promise.all(Array.from({ length: 9 }, (_, n) => call("/api/auth/account", { as: extra, method: "POST", body: { currentPassword: `guess ${n}`, newPassword: "walnut trolley 93 glacier moth", code: "123456" } }).then((r) => r.status)));
    expect(answers.filter((status) => status === 400).length).toBeLessThanOrEqual(4);
    // The rest are refused: signed out (401), or arriving after the session ended (403).
    expect(answers.filter((status) => ![400, 401, 403].includes(status))).toEqual([]);
    expect((await call("/api/auth/me", { as: extra })).status).toBe(401);
    // The right password is no use either until the tries have run out with time.
    const again = await signIn("admin@example.org", PASSWORD.admin);
    expect((await call("/api/auth/account", { as: again, method: "POST", body: { currentPassword: PASSWORD.admin, newPassword: "walnut trolley 93 glacier moth", code: phone(holderOf(again)) } })).status).toBe(401);
  });
});

describe("decisions by a script", () => {
  it("are refused past the limit, and nothing more is written to the ledger", async () => {
    const site = createSite(db, { name: "Marked", baseUrl: "https://marked.example.org/" }).id;
    const scan = startScan(db, site, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "3" } as never, pagesFound: 1, state: "scanning" });
    storePage(db, site, scan, { url: "https://marked.example.org/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [{ check: "image-alt", criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint: "f", nodePath: "/img[1]", snippet: "<img>", outcome: "failed", label: "axe-only" }], score: { criteria: [{ criterion: "1.1.1", outcome: "failed" }], passed: 0, failed: 1, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    const issue = (db.prepare("select id from issues where site_id = ?").get(site) as { id: number }).id;
    const entries = () => (db.prepare("select count(*) as n from scan_ledger where site_id = ?").get(site) as { n: number }).n;
    const before = entries();
    const admin = await signIn("admin@example.org", PASSWORD.admin);
    const statuses: number[] = [];
    for (let i = 0; i < config.instance.decisionsPerMinute + 10; i++) statuses.push((await call(`/api/issues/${issue}/mark`, { as: admin, method: "POST", body: i % 2 ? { state: "open" } : { state: "false-positive", reason: "The picture is decoration." } })).status);
    expect(statuses[0]).toBe(200);
    expect(statuses.at(-1)).toBe(429);
    expect(entries() - before).toBeLessThanOrEqual(config.instance.decisionsPerMinute);
  });

  it("sent slowly keep nobody else waiting", async () => {
    const admin = await signIn("admin@example.org", PASSWORD.admin);
    const { request } = await import("node:http");
    const issue = (db.prepare("select min(id) as id from issues").get() as { id: number }).id;
    expect(issue).toEqual(expect.any(Number));
    const slow = request(`${origin}/api/issues/${issue}/mark`, { method: "POST", headers: { cookie: admin.cookie, "x-csrf-token": admin.csrf, origin, "content-type": "application/json", "content-length": "500" } });
    slow.on("error", () => {});
    slow.write("{");
    await new Promise((done) => setTimeout(done, 300));
    const answer = await Promise.race([call("/api/admin/ledger", { as: admin }).then((r) => r.status), new Promise((done) => setTimeout(() => done("still waiting"), 3000))]);
    slow.destroy();
    expect(answer).toBe(200);
  });
});

describe("two-step sign-in", () => {
  const PASS = "copper willow sextant 64 plume";
  const from = { "x-forwarded-for": "198.51.100.64" };
  const enter = (body: Record<string, unknown>) => call("/api/auth/login", { method: "POST", body: { email: "tess@example.org", password: PASS, ...body }, headers: from });
  const own = (as: Who, body: Record<string, unknown>) => call("/api/auth/two-step", { as, method: "POST", body });
  const step = 30_000;
  /** Codes work once: each of these is of a step of its own, within the one that is accepted early. */
  const nextCode = (secret: string, last: { at: number }) => {
    last.at = Math.max(last.at + step, Date.now());
    return auth.codeAt(secret, new Date(last.at));
  };
  let tess: Who;
  let id = 0;
  let codes: string[] = [];
  const last = { at: 0 };
  let secret = "";

  it("is set up with the password and a first code, and signs the other sessions out", async () => {
    id = (await auth.createUser(accounts, { email: "tess@example.org", name: "Tess Vale", role: "viewer", password: PASS, siteIds: [siteA] })).id;
    tess = await signInAlone("tess@example.org", PASS);
    const second = await signInAlone("tess@example.org", PASS);
    expect((await call("/api/auth/two-step")).status).toBe(401);
    expect(await (await call("/api/auth/two-step", { as: tess })).json()).toEqual({ on: false, since: null, codesLeft: 0 });
    expect((await own(tess, { do: "begin", password: "not it" })).status).toBe(400);
    const begun = (await (await own(tess, { do: "begin", password: PASS })).json()) as { key: string; picture: string };
    secret = begun.key.replaceAll(" ", "");
    expect(Buffer.from(begun.picture.split(",")[1]!, "base64").toString()).toMatch(/^<svg /);
    // Not on yet, so nobody who stops here is locked out.
    expect(await (await enter({})).json()).toEqual({ ok: true });
    expect((await own(tess, { do: "confirm", code: "12345" })).status).toBe(400);
    const on = await own(tess, { do: "confirm", code: nextCode(secret, last) });
    expect(on.status).toBe(200);
    const said = (await on.json()) as { codes: string[]; csrf: string };
    codes = said.codes;
    expect(codes).toHaveLength(10);
    // Every session opened with the password alone is over, the one it was done in as well: a copy of its cookie must not become good for everything.
    const copied = tess;
    tess = { cookie: on.headers.getSetCookie()[0]!.split(";")[0]!, csrf: said.csrf };
    expect(tess.cookie).not.toBe(copied.cookie);
    expect((await call("/api/sites", { as: tess })).status).toBe(200);
    for (const old of [copied, second]) expect((await call("/api/auth/me", { as: old })).status).toBe(401);
    // The secret is never given again.
    expect(JSON.stringify(await (await call("/api/auth/two-step", { as: tess })).json())).not.toContain(secret);
    // Begun again it is for another phone, and that needs a code of the one there is.
    expect((await own(tess, { do: "begin", password: PASS })).status).toBe(400);
    expect((await own(tess, { do: "begin", password: PASS, code: "no-such-code" })).status).toBe(400);
  });

  it("the password alone gives no session, and a code or a backup code does", async () => {
    const half = await enter({});
    expect(half.status).toBe(200);
    expect(await half.json()).toEqual({ ok: false, codeNeeded: true });
    expect(half.headers.getSetCookie()).toEqual([]);
    const wrong = await enter({ code: "not-a-code" });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.getSetCookie()).toEqual([]);
    // Someone without the password is not told that a code would be asked for.
    expect(((await (await enter({ password: "not it", code: codes[1] })).json()) as { message: string }).message).toMatch(/do not match an account/);
    const right = await enter({ code: nextCode(secret, last) });
    expect(right.headers.getSetCookie()).toHaveLength(1);
    expect((await enter({ code: codes[0] })).headers.getSetCookie()).toHaveLength(1);
    expect((await enter({ code: codes[0] })).status).toBe(401);
  });

  it("is moved to another phone by its owner, turned off by nobody, and taken off by a superadmin for somebody who lost theirs", async () => {
    expect((await own(tess, { do: "codes", password: PASS, code: "" })).status).toBe(400);
    expect((await own(tess, { do: "codes", password: PASS, code: codes[0] })).status).toBe(400); // used already
    // There is no turning it off, with everything that would once have done it.
    expect((await own(tess, { do: "off", password: PASS, code: codes[1] })).status).toBe(400);
    expect(auth.twoStepState(accounts, id).on).toBe(true);
    // Another phone: the old one goes on working until the new one has shown a code.
    const begun = (await (await own(tess, { do: "begin", password: PASS, code: codes[4] })).json()) as { key: string };
    const newSecret = begun.key.replaceAll(" ", "");
    expect((await enter({ code: auth.codeAt(newSecret, new Date()) })).status).toBe(401);
    expect((await enter({ code: codes[5] })).headers.getSetCookie()).toHaveLength(1);
    const moved = await own(tess, { do: "confirm", code: auth.codeAt(newSecret, new Date()) });
    expect(moved.status).toBe(200);
    const said = (await moved.json()) as { codes: string[]; csrf: string };
    const old = tess;
    tess = { cookie: moved.headers.getSetCookie()[0]!.split(";")[0]!, csrf: said.csrf };
    expect((await call("/api/auth/me", { as: old })).status).toBe(401);
    expect((await enter({ code: codes[6] })).status).toBe(401); // the old backup codes went with the old phone
    codes = said.codes;
    const fresh = ((await (await own(tess, { do: "codes", password: PASS, code: codes[2] })).json()) as { codes: string[] }).codes;
    expect((await own(tess, { do: "codes", password: PASS, code: codes[3] })).status).toBe(400); // the old set is over
    const admin = await another("rae");
    const me = ((await (await call("/api/auth/me", { as: admin })).json()) as { user: { id: number } }).user.id;
    expect((await call(`/api/admin/users/${id}`, { as: await signIn("rae@example.org", "copper willow sextant 64 plume"), method: "POST", body: { twoStepOff: true } })).status).toBe(403); // their other session has not said who it is
    expect((await call(`/api/admin/users/${id}`, { as: tess, method: "POST", body: { twoStepOff: true } })).status).toBe(403);
    expect((await call(`/api/admin/users/${me}`, { as: admin, method: "POST", body: { twoStepOff: true } })).status).toBe(400);
    expect((await call(`/api/admin/users/${id}`, { as: admin, method: "POST", body: { twoStepOff: true } })).status).toBe(200);
    expect((await call("/api/auth/me", { as: tess })).status).toBe(401);
    expect(await (await enter({})).json()).toEqual({ ok: true });
    // Which is their own account page, and nothing else.
    expect((await call("/api/sites", { as: await signInAlone("tess@example.org", PASS) })).status).toBe(403);
    const log = JSON.stringify(auth.auditLog(accounts, { limit: 200 }));
    for (const action of ["two-step.on", "two-step.another-phone", "two-step.new-backup-codes", "user.two-step-off", "account.code-check-failed"]) expect(log).toContain(action);
    for (const kept of [secret, newSecret, ...codes, ...fresh]) expect(log).not.toContain(kept);
  });

  it("a session is not a way to guess the code, not even by someone who knows the password", async () => {
    // The person is new, so that no wrong try is left over.
    const eve = (await auth.createUser(accounts, { email: "vic@example.org", name: "Vic Lane", role: "viewer", password: PASS, siteIds: [siteA] })).id;
    const one = await signIn("vic@example.org", PASS);
    const answers: number[] = [];
    for (let n = 0; n < 5; n++) {
      answers.push((await own(one, { do: "codes", password: PASS, code: "no-such-code" })).status);
      // The right password alone, in between: refused for the new one, and it clears nothing.
      if (n < 4) expect((await call("/api/auth/account", { as: one, method: "POST", body: { currentPassword: PASS, newPassword: "short" } })).status).toBe(400);
    }
    expect(answers).toEqual([400, 400, 400, 400, 401]);
    expect((await call("/api/auth/me", { as: one })).status).toBe(401);
    expect(auth.twoStepState(accounts, eve).on).toBe(true);
  });

  it("nor is it a way to guess the first code of a set-up somebody left open", async () => {
    await auth.createUser(accounts, { email: "wes@example.org", name: "Wes Hill", role: "viewer", password: PASS, siteIds: [siteA] });
    const wes = await signInAlone("wes@example.org", PASS);
    expect((await own(wes, { do: "begin", password: PASS })).status).toBe(200);
    const answers: number[] = [];
    for (let n = 0; n < 5; n++) answers.push((await own(wes, { do: "confirm", code: "no-such" })).status);
    expect(answers).toEqual([400, 400, 400, 400, 401]);
    expect((await call("/api/auth/me", { as: wes })).status).toBe(401);
  });
});

describe("two-step sign-in that is required", () => {
  const PASS = "copper willow sextant 64 plume";
  // Every screen and every address of the API there is, read from the files, so that a new one is asked as well.
  const files = (at: string, base = at): string[] => readdirSync(at, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(at, e.name), base) : [join(at, e.name).slice(base.length)]));
  const real = (path: string) => path.replace(/^\/(invite|reset)\/\[token\]/, "/$1/nope").replace("[token]", "A".repeat(43)).replace("[kind]", "issues").replace("export/[name]", "export/issues.csv").replace(/\[(id|file|page|link)\]/g, "1").replace("[site]", "a");
  const screens = [...files(join(web, "app/pages")).map((f) => f.replace(/\.vue$/, "").replace(/\/index$/, "") || "/"), "/sites/[id]/issues/[id]", "/sites/[id]/pages/[id]", "/sites/[id]/scans/[id]"];
  const api = [...new Set(files(join(web, "server/api")).map((f) => `/api${f.replace(/\.ts$/, "").replace(/\.(get|post|put|delete|patch)$/, "").replace(/\/index$/, "")}`))];
  /** What opens for this one: the pattern of each address that does not refuse. Signing out is left out, or it would be the last thing asked. */
  const opens = async (as?: Who): Promise<string[]> => {
    const open = new Set<string>();
    const ask = [...screens.flatMap((p) => [[p, "GET"], [p, "HEAD"]]), ...api.filter((p) => p !== "/api/auth/logout").flatMap((p) => ["GET", "HEAD", "POST", "PUT", "DELETE"].map((m) => [p, m]))] as [string, string][];
    for (let i = 0; i < ask.length; i += 8) {
      await Promise.all(
        ask.slice(i, i + 8).map(async ([pattern, method]) => {
          const res = await call(real(pattern), { ...(as ? { as } : {}), method, stay: true, ...(["GET", "HEAD"].includes(method) ? {} : { body: {} }) });
          const to = res.headers.get("location") ?? "";
          // Let in is everything but: sent away, told to sign in, told to set it up first. A 404 of the app's own is let in as well.
          const sent = res.status === 302 && (to.startsWith("/login") || to === "/account" || to === "/summary");
          if (!sent && res.status !== 401 && !(res.status === 403 && res.statusText.startsWith("Set up two-step"))) open.add(pattern);
          await res.body?.cancel();
        }),
      );
    }
    return [...open].sort();
  };
  const SHARED = ["/api/shared/[token]", "/api/shared/[token]/picture/[page]", "/shared/[token]"];

  it("lets nobody in with a password alone, in any role: only their own account page opens, of every address there is", async () => {
    expect(screens.length).toBeGreaterThan(40);
    expect(api.length).toBeGreaterThan(80);
    const own = ["/account", "/api/auth/account", "/api/auth/confirm", "/api/auth/me", "/api/auth/two-step", "/api/public/status", ...SHARED].sort();
    for (const role of ["superadmin", "admin", "editor", "viewer"] as const) {
      await auth.createUser(accounts, { email: `lee-${role}@example.org`, name: "Lee Marsh", role, password: PASS, siteIds: [siteA] });
      const lee = await signInAlone(`lee-${role}@example.org`, PASS);
      expect(await opens(lee), role).toEqual(own);
      const page = await (await call("/account", { as: lee })).text();
      expect(page).not.toMatch(/Site A|Site B/);
      // And with the second step, in the session that takes its place, the sites are there.
      expect((await call("/api/sites", { as: await setUp(await signInAlone(`lee-${role}@example.org`, PASS), PASS) })).status, role).toBe(200);
    }
  }, 120_000);

  it("lets a visitor in to the sign-in pages and to a report somebody shared, of every address there is", async () => {
    const visitor = ["/login", "/setup", "/invite/[token]", "/reset/[token]", "/forgot", "/api/auth/forgot", "/api/auth/login", "/api/auth/setup", "/api/auth/invitation", "/api/auth/reset", ...SHARED].sort();
    // Too many of these would be sign-ins from one network: the limit itself answers 429, which is not in.
    expect(await opens()).toEqual(visitor);
    const publicPages = ["/summary", "/summary/[site]", "/trust", "/proof", "/verification", "/technical", "/built", "/status", ...api.filter((p) => p.startsWith("/api/public/"))];
    auth.setPublicSettings(accounts, { enabled: true, owner: "Harbor County", siteIds: [] });
    try {
      expect(await opens()).toEqual([...visitor, ...publicPages].sort());
    } finally {
      auth.setPublicSettings(accounts, { enabled: false });
    }
  }, 120_000);

  it("ends the time there is to set it up: the password alone then opens nothing, and says what to do", async () => {
    const lee = await auth.createUser(accounts, { email: "lee@example.org", name: "Lee Marsh", role: "editor", password: PASS, siteIds: [siteA] });
    const open = await signInAlone("lee@example.org", PASS);
    accounts.prepare("update users set two_step_by = ? where id = ?").run(new Date(Date.now() - 1000).toISOString(), lee.id);
    expect((await call("/api/auth/two-step", { as: open, method: "POST", body: { do: "begin", password: PASS } })).status).toBe(403); // no session, so no token of one
    expect((await call("/api/auth/me", { as: open })).status).toBe(401);
    const refused = await call("/api/auth/login", { method: "POST", body: { email: "lee@example.org", password: PASS } });
    expect(refused.status).toBe(401);
    expect(refused.headers.getSetCookie()).toEqual([]);
    expect(await refused.text()).toMatch(/The time to set up two-step sign-in for this account is over.*File a ticket with Example Desk/);
  });

  it("cannot be made optional: what once decided it is gone", async () => {
    const boss = await another("noa");
    for (const required of ["nobody", "admins"]) expect((await call("/api/admin/two-step", { as: boss, method: "PUT", body: { required } })).status).toBe(404);
    accounts.prepare("insert or replace into settings (key, value) values ('two-step-required', 'nobody')").run();
    expect((await call("/api/sites", { as: await signInAlone("lee-viewer@example.org", PASS).catch(() => ({ cookie: "", csrf: "" })) })).status).toBe(401);
    accounts.prepare("delete from settings where key = 'two-step-required'").run();
  });
});

describe("a request that is sent slowly", () => {
  it("has the rights its sender has when it is whole, not those of when it began", async () => {
    const bad = await another("bad");
    const id = accounts.prepare("select id from users where email = 'bad@example.org'").get() as { id: number };
    const { request } = await import("node:http");
    const body = JSON.stringify({ disabled: false, role: "superadmin" });
    const answer = new Promise<number>((done, failed) => {
      const slow = request(`${origin}/api/admin/users/${id.id}`, { method: "POST", headers: { cookie: bad.cookie, "x-csrf-token": bad.csrf, origin, "content-type": "application/json", "content-length": String(body.length) } }, (res) => (res.resume(), done(res.statusCode!)));
      slow.on("error", failed);
      slow.write(body.slice(0, 1));
      setTimeout(() => {
        auth.updateUser(accounts, id.id, { role: "viewer", disabled: true });
        slow.end(body.slice(1));
      }, 500);
    });
    expect(await answer).toBe(401);
    expect(auth.getUser(accounts, id.id)).toMatchObject({ role: "viewer", disabled_at: expect.any(String) });
  });
});

describe("the password of somebody with two-step sign-in", () => {
  it("is changed, and other people's accounts are, with a code as well", async () => {
    const PASS = "copper willow sextant 64 plume";
    const ivy = await another("ivy");
    const codes = auth.newBackupCodes(accounts, idOf("ivy@example.org"));
    expect(await again(ivy, PASS, null)).toBe(400);
    expect(await again(ivy, PASS, codes[0])).toBe(200);
    const change = (code?: string) => call("/api/auth/account", { as: ivy, method: "POST", body: { currentPassword: PASS, newPassword: "walnut trolley 93 glacier moth", code } });
    expect((await change()).status).toBe(400);
    expect((await change(codes[0])).status).toBe(400);
    expect((await change(codes[1])).status).toBe(200);
  });
});

describe("a forgotten password", () => {
  it("is changed with a link from a superadmin, which works once and signs nobody in", async () => {
    const NEXT = "juniper cobalt ladder 27 wharf";
    const id = (await auth.createUser(accounts, { email: "uma@example.org", name: "Uma Reed", role: "editor", password: "copper willow sextant 64 plume", siteIds: [siteA] })).id;
    const uma = await signIn("uma@example.org", "copper willow sextant 64 plume");
    const admin = await another("sol");
    const me = ((await (await call("/api/auth/me", { as: admin })).json()) as { user: { id: number } }).user.id;
    expect((await call(`/api/admin/users/${id}/reset`, { as: await signIn("sol@example.org", "copper willow sextant 64 plume"), method: "POST", body: {} })).status).toBe(403);
    expect((await call(`/api/admin/users/${id}/reset`, { method: "POST", body: {} })).status).toBe(401);
    expect((await call(`/api/admin/users/${me}/reset`, { as: uma, method: "POST", body: {} })).status).toBe(403);
    expect((await call(`/api/admin/users/${me}/reset`, { as: admin, method: "POST", body: {} })).status).toBe(400); // one's own: Your account
    const { link } = (await (await call(`/api/admin/users/${id}/reset`, { as: admin, method: "POST", body: {} })).json()) as { link: string };
    const token = link.split("/reset/")[1]!;
    expect(link.startsWith(`${origin}/reset/`)).toBe(true);
    expect((await call(`/reset/${token}`)).status).toBe(200);
    expect(await (await call(`/api/auth/reset?token=${token}`)).json()).toEqual({ valid: true, email: "uma@example.org" });
    expect(await (await call("/api/auth/reset?token=wrong")).json()).toEqual({ valid: false });
    expect((await call("/api/auth/reset", { method: "POST", body: { token, password: "short" } })).status).toBe(400);
    const changed = await call("/api/auth/reset", { method: "POST", body: { token, password: NEXT } });
    expect(await changed.json()).toEqual({ ok: true });
    expect(changed.headers.getSetCookie().every((cookie) => /^__Host-a11yblick_session=;.*Path=\/;.*Secure/i.test(cookie))).toBe(true);
    expect((await call("/api/auth/me", { as: uma })).status).toBe(401);
    expect((await call("/api/auth/reset", { method: "POST", body: { token, password: "walnut trolley 93 glacier moth" } })).status).toBe(400);
    await signIn("uma@example.org", NEXT);
    const log = JSON.stringify(auth.auditLog(accounts, { limit: 100 }));
    expect(log).toContain("user.password-link");
    expect(log).not.toContain(token);
  });
});

describe("a sign-in from a network the account has not used", () => {
  it("is emailed to its owner once, without a link, and written in the audit log", async () => {
    const other = mkdtempSync(join(tmpdir(), "a11yblick-mail-"));
    const box = join(other, "mail");
    writeFileSync(box, "");
    const password = "violet-harbor-lamp-93";
    const own = auth.openAuthDb(join(other, "accounts.db"));
    await auth.createUser(own, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password });
    const at = Number(new URL(origin).port) + 2;
    const second = spawn(process.execPath, ["--import", new URL("../../../corpus/lib/mail-kept.mjs", import.meta.url).href, join(web, ".output/server/index.mjs")], {
      cwd: web,
      env: { PATH: process.env.PATH ?? "", A11YBLICK_APP_DIR: web, A11YBLICK_DB: join(other, "a11yblick.db"), A11YBLICK_ACCOUNTS_DB: join(other, "accounts.db"), A11YBLICK_BACKUPS: join(other, "backups"), NITRO_HOST: "localhost", NITRO_PORT: String(at), A11YBLICK_RESEND_KEY: "not-a-key", A11YBLICK_MAIL_FROM: "a11yblick <noreply@example.org>", A11YBLICK_HELP_NAME: "Example Desk", TEST_MAIL: box },
      stdio: "ignore",
    });
    const mails = () => readFileSync(box, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string[]; subject: string; text: string }).filter((m) => m.subject.includes("new network"));
    const signIn = async (ip: string, word = password) => (await fetch(`http://localhost:${at}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: `http://localhost:${at}`, "x-a11yblick": "1", "x-forwarded-for": ip, "user-agent": "evil words" }, body: JSON.stringify({ email: "ada@example.org", password: word }) })).status;
    try {
      let up = false;
      for (let i = 0; i < 200 && !up; i++) if (!(up = await fetch(`http://localhost:${at}/health`).then((r) => r.ok, () => false))) await new Promise((done) => setTimeout(done, 100));
      expect(await signIn("198.51.100.9", "not the password")).toBe(401);
      for (const ip of ["198.51.100.7", "198.51.100.7", "198.51.100.8"]) expect(await signIn(ip)).toBe(200);
      for (let i = 0; i < 50 && mails().length < 2; i++) await new Promise((done) => setTimeout(done, 100));
      expect(mails().map((m) => [m.to, m.text.match(/198\.51\.100\.\d+/)?.[0]])).toEqual([[["ada@example.org"], "198.51.100.7"], [["ada@example.org"], "198.51.100.8"]]);
      for (const m of mails()) expect(m.text).not.toMatch(/https?:|evil/);
      const noted = own.prepare("select ip, detail from audit_log where action = 'sign-in.new-network' order by id").all() as { ip: string; detail: string }[];
      expect(noted.map((n) => [n.ip, JSON.parse(n.detail)])).toEqual([["198.51.100.7", { emailed: true }], ["198.51.100.8", { emailed: true }]]);
      // A session copied to another network: no sign-in, so what is done with it has to be told by itself.
      const user = own.prepare("select id from users").get() as { id: number };
      const { secret } = auth.beginTwoStep(own, user.id);
      const codes = auth.confirmTwoStep(own, user.id, auth.codeAt(secret, new Date()))!;
      const copied = auth.createSession(own, user.id, { ip: "198.51.100.7" });
      const post = (path: string, body: unknown) => fetch(`http://localhost:${at}${path}`, { method: "POST", headers: { "content-type": "application/json", origin: `http://localhost:${at}`, "x-a11yblick": "1", "x-csrf-token": copied.csrf, cookie: `__Host-a11yblick_session=${copied.token}`, "x-forwarded-for": "203.0.113.66" }, body: JSON.stringify(body) }).then((r) => r.status);
      expect(await post("/api/auth/two-step", { do: "codes", password, code: codes[0] })).toBe(200);
      const [spare] = auth.newBackupCodes(own, user.id);
      expect(await post("/api/auth/account", { currentPassword: password, code: spare, newPassword: "another lantern 77 gravel meadow" })).toBe(200);
      const all = () => readFileSync(box, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { subject: string; text: string }).filter((m) => m.text.includes("203.0.113.66")).map((m) => m.subject);
      for (let i = 0; i < 50 && all().length < 2; i++) await new Promise((done) => setTimeout(done, 100));
      expect(all()).toEqual(["New backup codes were made for your a11yblick account", "The password of your a11yblick account was changed"]);
      // An invitation, and a link for a new password, say until when they work and where to go after that.
      const [last] = auth.newBackupCodes(own, user.id);
      expect(await post("/api/auth/confirm", { password: "another lantern 77 gravel meadow", code: last })).toBe(200);
      expect(await post("/api/admin/invitations", { email: "nia@example.org", role: "viewer" })).toBe(200);
      const nia = await auth.createUser(own, { email: "uma@example.org", name: "Uma", role: "viewer", password });
      expect(await post(`/api/admin/users/${nia.id}/reset`, {})).toBe(200);
      const sent = (to: string) => readFileSync(box, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string[]; text: string }).find((m) => m.to.includes(to))!.text;
      for (const to of ["nia@example.org", "uma@example.org"]) {
        expect(sent(to)).toMatch(/It works once, until [A-Z][a-z]+day, [A-Z][a-z]+ \d+, \d{4} at \d+:\d\d [AP]M [A-Z]/);
        expect(sent(to)).toMatch(/After that, or if the link does not work, (file a ticket with .+ and ask for a new|ask Ada Quill for a new)/);
      }
      // "Forgot your password?": the same answer for an account and for none; a link to the account's own address only.
      const forgot = async (email: string) => {
        const answer = await fetch(`http://localhost:${at}/api/auth/forgot`, { method: "POST", headers: { "content-type": "application/json", origin: `http://localhost:${at}`, "x-a11yblick": "1" }, body: JSON.stringify({ email }) });
        return [answer.status, await answer.text()];
      };
      expect(await forgot("ada@example.org")).toEqual(await forgot("nobody@example.org"));
      const links = () => readFileSync(box, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string[]; subject: string }).filter((m) => m.subject === "Choose a new password for a11yblick" && !m.to.includes("uma@example.org"));
      for (let i = 0; i < 60 && links().length < 1; i++) await new Promise((done) => setTimeout(done, 100));
      await new Promise((done) => setTimeout(done, 300));
      expect(links().map((m) => m.to)).toEqual([["ada@example.org"]]);
      // The owner sees that it was asked for, in the session they had all along; no network address is kept with it.
      const seen = await fetch(`http://localhost:${at}/api/auth/password-requests`, { headers: { cookie: `__Host-a11yblick_session=${copied.token}` } });
      expect(await seen.json()).toMatchObject({ possible: true, asks: [{ times: 1, emails: 1 }] });
      expect((own.prepare("select ip, detail from audit_log where action = 'account.password-link-asked'").all() as object[]).map((row) => ({ ...row }))).toEqual([{ ip: null, detail: JSON.stringify({ emailed: true }) }]);
    } finally {
      const gone = new Promise((done) => second.once("exit", done));
      if (second.exitCode === null && second.signalCode === null) {
        second.kill();
        await gone;
      }
      own.close();
      rmSync(other, { recursive: true, force: true });
    }
  }, 40_000);
});

describe("a person's title", () => {
  const holds = async (role: "viewer") => {
    const email = `titled-${Math.random().toString(36).slice(2)}@example.org`;
    const user = await auth.createUser(accounts, { email, name: "Jane Doe", role, password: PASSWORD.viewer });
    auth.updateUser(accounts, user.id, { title: "Superadmin" });
    return signIn(email, PASSWORD.viewer);
  };
  it("is shown on the invitation and the account in place of the level, and opens nothing", async () => {
    const chief = accounts.prepare("select id from users where role = 'admin' and superadmin = 1 limit 1").get() as { id: number };
    const { token } = auth.invite(accounts, { email: "jane.title@example.org", role: "viewer", createdBy: chief.id, title: "Chief Information Officer" });
    expect(await (await fetch(`${origin}/api/auth/invitation?token=${token}`)).json()).toMatchObject({ role: "viewer", title: "Chief Information Officer" });
    const page = await (await fetch(`${origin}/invite/${token}`)).text();
    expect(page).toContain("Chief Information Officer");
    expect(page).toContain("every site, to read and to download");
    expect(page).not.toMatch(/<strong>Auditor/);
    // The same link, once it has expired: when, and where to ask, but not whose it was.
    accounts.prepare("update invitations set expires_at = '2026-12-01T10:00:00.000Z' where email = 'jane.title@example.org'").run();
    expect(await (await fetch(`${origin}/api/auth/invitation?token=${token}`)).json()).toEqual({ valid: false, why: "expired", until: "2026-12-01T10:00:00.000Z" });
    const over = await (await fetch(`${origin}/invite/${token}`)).text();
    expect(over).toContain("This invitation has expired");
    expect(over.replace(/<[^>]+>/g, "")).toContain("file a ticket with Example Desk and ask for a new invitation");
    expect(over).toContain("Please do not contact the web developer directly.");
    expect(over).not.toContain("jane.title@example.org");
        // The level is what counts, whatever the title says; and a refusal says where to ask.
    const reader = await holds("viewer");
    const refused = await call(`/api/sites/${siteA}/scan`, { as: reader, method: "POST", body: { type: "full" } });
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("file a ticket with Example Desk. Please do not contact the web developer directly.");
    expect((await call("/api/admin/users", { as: reader })).status).toBe(403);
  });
  it("and every screen that withholds something from an auditor says where to ask for it", async () => {
    const reader = await holds("viewer");
    for (const path of ["/", `/sites/${siteA}`, ...["check", "notes", "others", "pages", "issues", "images", "settings", "review"].map((name) => `/sites/${siteA}/${name}`)]) {
      const html = (await (await call(path, { as: reader })).text()).replace(/<!--.*?-->/g, "");
      expect(html, path).toContain("file a ticket with Example Desk and ask for");
      expect(html, path).toContain("Please do not contact the web developer directly.");
    }
  });
});
