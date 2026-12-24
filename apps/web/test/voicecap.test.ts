import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as lib from "@a11yblick/db";
import { fetchReadings as fetchAll, ownReport, readElsewhere, voicecapOn } from "../server/utils/voicecap.ts";

const base = "https://voicecap.example.org/";
const report = { schemaVersion: 1, kind: "voicecap-report", siteAddress: "https://dvfr.example.org/", screenReader: "NVDA", generated: { at: "2026-11-11" }, pages: [{ path: "/", status: "transcribed", captured: { read: 3 }, firstLines: ["link"], flags: [], transcriptsFrom: { run: "2026-11-04_0654" } }] };
const list = (page = "dvfr/r.html", shared = "one") => ({ format: 1, sites: [{ address: "https://dvfr.example.org/", current: { shared, page } }] });

function server(answers: Record<string, unknown>) {
  const asked: { url: string; auth: string | null; redirect: unknown }[] = [];
  const fetcher = (async (url: URL | string, init: RequestInit = {}) => {
    asked.push({ url: String(url), auth: new Headers(init.headers).get("authorization"), redirect: init.redirect });
    const answer = answers[String(url)];
    return answer === undefined ? new Response("no", { status: 404 }) : new Response(typeof answer === "string" ? answer : JSON.stringify(answer));
  }) as typeof fetch;
  return { asked, fetcher };
}
const env = { A11YBLICK_VOICECAP_URL: base } as NodeJS.ProcessEnv;

/** As the app does it, but in this process and with these answers. */
const fetchReadings = (o: { db: () => lib.Db; lib: typeof lib; env: NodeJS.ProcessEnv; fetch: typeof fetch; maxBytes?: number }) =>
  fetchAll({ db: o.db, lib: o.lib, read: (held) => lib.voicecapReports({ env: o.env, held, fetch: o.fetch, ...(o.maxBytes === undefined ? {} : { maxBytes: o.maxBytes }) }) });

describe("the Voicecap reports", () => {
  it("is off until an address is set, and that address must be https", () => {
    expect(voicecapOn({} as NodeJS.ProcessEnv)).toBe(false);
    expect(voicecapOn({ A11YBLICK_VOICECAP_URL: "http://voicecap.example.org/" } as NodeJS.ProcessEnv)).toBe(false);
    expect(voicecapOn(env)).toBe(true);
  });

  it("fetches each report once, and again only when the list says it changed", async () => {
    const db = lib.openDb(":memory:");
    const s = server({ [`${base}sites.json`]: list(), [`${base}dvfr/r.json`]: report });
    expect(await fetchReadings({ db: () => db, lib, env, fetch: s.fetcher })).toEqual({ kept: 1, unchanged: 0, failed: [] });
    expect(await fetchReadings({ db: () => db, lib, env, fetch: s.fetcher })).toEqual({ kept: 0, unchanged: 1, failed: [] });
    expect(s.asked.map((a) => a.url)).toEqual([`${base}sites.json`, `${base}dvfr/r.json`, `${base}sites.json`]);
    expect(s.asked.every((a) => a.redirect === "error" && a.auth === null)).toBe(true);
  });

  it("sends the token when there is one", async () => {
    const s = server({ [`${base}sites.json`]: { format: 1, sites: [] } });
    await fetchReadings({ db: () => lib.openDb(":memory:"), lib, env: { ...env, A11YBLICK_VOICECAP_TOKEN: "not-a-real-token" }, fetch: s.fetcher });
    expect(s.asked[0]!.auth).toBe("Bearer not-a-real-token");
  });

  it("keeps the last reading when a report cannot be had, and never leaves Voicecap's own address", async () => {
    const db = lib.openDb(":memory:");
    await fetchReadings({ db: () => db, lib, env, fetch: server({ [`${base}sites.json`]: list(), [`${base}dvfr/r.json`]: report }).fetcher });
    const gone = await fetchReadings({ db: () => db, lib, env, fetch: server({ [`${base}sites.json`]: list("dvfr/r.html", "two") }).fetcher });
    expect(gone.failed).toHaveLength(1);
    const away = server({ [`${base}sites.json`]: list("https://elsewhere.example/r.html", "three") });
    expect((await fetchReadings({ db: () => db, lib, env, fetch: away.fetcher })).failed).toHaveLength(1);
    expect(away.asked).toHaveLength(1);
    expect(lib.readingsKept(db)).toEqual([{ address: "https://dvfr.example.org/", shared: "one" }]);
  });

  it("asks whether the database is still ours before each thing it does with it", async () => {
    const db = lib.openDb(":memory:");
    let looks = 0;
    // Something foreign is put in it while the report is on its way.
    const gate = () => {
      if (++looks > 1) throw new Error("the scan database holds something a11yblick did not make");
      return db;
    };
    const s = server({ [`${base}sites.json`]: list(), [`${base}dvfr/r.json`]: report });
    await expect(fetchReadings({ db: gate, lib, env, fetch: s.fetcher })).rejects.toThrow(/did not make/);
    expect(lib.readingsKept(db)).toEqual([]);
  });

  it("links only to a report on Voicecap's own address, whatever the database says", () => {
    expect(ownReport(`${base}dvfr/r.html`, env)).toBe(`${base}dvfr/r.html`);
    for (const bad of ["javascript:alert(1)", "https://elsewhere.example/r.html", "http://voicecap.example.org/r.html", "https://voicecap.example.org@elsewhere.example/", "https://me:you@voicecap.example.org/r.html", "nothing"]) expect(ownReport(bad, env), bad).toBeNull();
    expect(ownReport(`${base}dvfr/r.html`, {} as NodeJS.ProcessEnv)).toBeNull();
  });

  it("stops reading an answer that is too large", async () => {
    const s = server({ [`${base}sites.json`]: "x".repeat(2000) });
    await expect(fetchReadings({ db: () => lib.openDb(":memory:"), lib, env, fetch: s.fetcher, maxBytes: 1000 })).rejects.toThrow(/too large/);
  });
});

describe("the process that reads them", () => {
  it("keeps what it can, and running out of memory costs the app nothing but the reading", async () => {
    const dir = mkdtempSync(join(tmpdir(), "a11yblick-voicecap-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
    // Within the limit on size, and many times as large once it is read.
    const bomb = `{"schemaVersion":1,"kind":"voicecap-report","siteAddress":"https://dvfr.example.org/","pages":[${"{},".repeat(5_000_000)}{}]}`;
    let big = false;
    const web = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, (req, res) => void res.end(req.url === "/sites.json" ? JSON.stringify(list("dvfr/r.html", big ? "two" : "one")) : big ? bomb : JSON.stringify(report)));
    await new Promise<void>((done) => web.listen(0, "127.0.0.1", done));
    const here = { PATH: process.env.PATH, NODE_EXTRA_CA_CERTS: join(dir, "cert.pem"), A11YBLICK_VOICECAP_URL: `https://localhost:${(web.address() as { port: number }).port}/` } as NodeJS.ProcessEnv;
    const library = createRequire(import.meta.url).resolve("@a11yblick/db");
    const db = lib.openDb(":memory:");
    const read = () => fetchAll({ db: () => db, lib, read: (held) => readElsewhere(library, held, here) });
    try {
      expect(await read()).toEqual({ kept: 1, unchanged: 0, failed: [] });
      expect(await read()).toEqual({ kept: 0, unchanged: 1, failed: [] });
      big = true;
      await expect(read()).rejects.toThrow(/reading/);
      expect(lib.readingsKept(db)).toEqual([{ address: "https://dvfr.example.org/", shared: "one" }]);
    } finally {
      web.closeAllConnections();
      web.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
