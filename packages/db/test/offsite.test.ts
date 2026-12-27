import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auth, createSite, openDb, takeNightly } from "../src/index.ts";
import { copiesToRemove, copyNow, fetchOffsite, listOffsite, noteOffsiteFailure, offsiteDue, offsitePlace, offsiteReport, sendOffsite, signature } from "../src/offsite.ts";

// The weekly copy in a second place (design §13.3): what leaves the server,
// that it can be brought back, what is kept there, and what is said of it.

const KEY = "ab".repeat(32);
let dir: string;
let folder: string;
let server: Server;
let bucket: Map<string, Buffer>;
let asked: { method: string; path: string }[];
let answer: ((method: string, path: string) => number | null) | null;
let env: Record<string, string>;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "a11yblick-offsite-"));
  folder = join(dir, "nightly");
  bucket = new Map();
  asked = [];
  answer = null;
  // A bucket in memory. It holds what it is given and refuses what is not signed, or is not what its hash says.
  server = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    const body: Buffer[] = [];
    req.on("data", (d: Buffer) => body.push(d));
    req.on("end", () => {
      const data = Buffer.concat(body);
      const name = url.pathname.slice(1);
      asked.push({ method: req.method!, path: req.url! });
      const refused = answer?.(req.method!, url.pathname);
      if (refused) return void res.writeHead(refused).end("<Error><Code>AccessDenied</Code><Key>s3cret</Key></Error>");
      if (!/^AWS4-HMAC-SHA256 Credential=ID\//.test(req.headers.authorization ?? "") || req.headers["x-amz-content-sha256"] !== createHash("sha256").update(data).digest("hex")) return void res.writeHead(403).end("<Error><Code>SignatureDoesNotMatch</Code></Error>");
      if (req.method === "PUT") bucket.set(name, data);
      else if (req.method === "DELETE") bucket.delete(name);
      else if (!name) return void res.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${[...bucket].map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`).join("")}</ListBucketResult>`);
      else return void (bucket.has(name) ? res.end(bucket.get(name)) : res.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>"));
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  env = { A11YBLICK_OFFSITE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, A11YBLICK_OFFSITE_KEY: "ID", A11YBLICK_OFFSITE_SECRET: "s3cret", A11YBLICK_OFFSITE_ENCRYPTION: KEY };
  const scans = openDb(join(dir, "a.db"));
  createSite(scans, { name: "Site A", baseUrl: "https://a.example.org/" });
  scans.close();
  const people = auth.openAuthDb(join(dir, "accounts.db"));
  await auth.createUser(people, { email: "ada@example.org", name: "Ada", role: "superadmin", password: "orchard kettle violin 41 meadow" });
  people.close();
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});
const place = () => offsitePlace(env)!;
const nightly = (now = new Date()) => takeNightly({ db: join(dir, "a.db"), accounts: join(dir, "accounts.db"), to: folder, now });
const names = () => [...bucket.keys()].sort();

describe("where the copies go", () => {
  it("is nowhere until it is set up, and a setting half made is an error and not off", () => {
    expect(offsitePlace({})).toBeNull();
    expect(offsitePlace({ A11YBLICK_OFFSITE_URL: "", A11YBLICK_OFFSITE_KEY: "" })).toBeNull();
    expect(() => offsitePlace({ ...env, A11YBLICK_OFFSITE_ENCRYPTION: "" })).toThrow(/A11YBLICK_OFFSITE_ENCRYPTION/);
    expect(() => offsitePlace({ ...env, A11YBLICK_OFFSITE_ENCRYPTION: "short" })).toThrow(/64/);
  });
  it("is reached over https, at the bucket's own address", () => {
    for (const url of ["http://b.nyc3.digitaloceanspaces.com", "https://b.nyc3.cdn.digitaloceanspaces.com", "https://nyc3.digitaloceanspaces.com", "https://example.org", "https://b.nyc3.digitaloceanspaces.com/folder", "nonsense"]) expect(() => offsitePlace({ ...env, A11YBLICK_OFFSITE_URL: url }), url).toThrow(/address/);
    expect(offsitePlace({ ...env, A11YBLICK_OFFSITE_URL: "https://b.nyc3.digitaloceanspaces.com" })!.region).toBe("nyc3");
  });
  it("is asked with a signature that comes out as in Amazon's published example", () => {
    const empty = createHash("sha256").digest("hex");
    expect(signature({ method: "GET", path: "/", query: "max-keys=2&prefix=J", host: "examplebucket.s3.amazonaws.com", hash: empty, stamp: "20130524T000000Z", region: "us-east-1", key: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" })).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
    );
  });
});

describe("sending a copy", () => {
  it("sends both databases encrypted, reads them back, and leaves nothing behind here", async () => {
    const made = await nightly();
    const sent = await sendOffsite({ folder, place: place() });
    expect(names()).toEqual([`${made.accountsFile}.enc`, `${made.file}.enc`].sort());
    expect(sent).toMatchObject({ file: made.file, accountsFile: made.accountsFile, kept: 1, removed: [] });
    for (const data of bucket.values()) {
      expect(data.includes("ada@example.org")).toBe(false);
      expect(data.includes(Buffer.from([0x1f, 0x8b, 0x08]))).toBe(false); // not a gzip file either
    }
    // Written, then read again from there.
    expect(asked.filter((a) => a.method === "GET" && a.path.includes(".enc"))).toHaveLength(2);
    // The accounts first: a scan copy with its name is one that is whole.
    expect(asked.filter((a) => a.method === "PUT").map((a) => a.path)).toEqual([`/${made.accountsFile}.enc`, `/${made.file}.enc`]);
    expect(readdirSync(folder).filter((n) => /enc|partial/.test(n))).toEqual([]);
    expect(offsiteReport(folder, new Date()).state).toBe("ok");
  });
  it("comes back as the very files that were sent", async () => {
    const made = await nightly();
    await sendOffsite({ folder, place: place() });
    const out = join(dir, "back");
    const got = await fetchOffsite({ place: place(), to: out });
    expect(got.file).toBe(join(out, made.file));
    for (const name of [made.file, made.accountsFile!]) expect(readFileSync(join(out, name)).equals(readFileSync(join(folder, name)))).toBe(true);
  });
  it("never sends the same bytes twice for the same file: each copy is encrypted afresh", async () => {
    const made = await nightly();
    await sendOffsite({ folder, place: place() });
    const first = bucket.get(`${made.file}.enc`)!;
    await sendOffsite({ folder, place: place() });
    expect(bucket.get(`${made.file}.enc`)!.equals(first)).toBe(false);
  });
  it("does not get in the way of another that sends the same backup at the same moment", async () => {
    const made = await nightly();
    await Promise.all([sendOffsite({ folder, place: place() }), sendOffsite({ folder, place: place() })]);
    const out = join(dir, "back");
    await fetchOffsite({ place: place(), to: out });
    expect(readFileSync(join(out, made.file)).equals(readFileSync(join(folder, made.file)))).toBe(true);
  });
  it("fails, and removes nothing, when what is there is not what was sent", async () => {
    bucket.set("a11yblick-20200101T000000Z.db.gz.enc", Buffer.from("old"));
    await nightly();
    const set = bucket.set.bind(bucket);
    bucket.set = (k, v) => (v.length > 100 && (v[v.length - 40]! ^= 1), set(k, v));
    // The bucket's own check of the hash passes; what it keeps is another thing.
    await expect(sendOffsite({ folder, place: place() })).rejects.toThrow(/not what was sent|cannot be opened/);
    expect(names()).toContain("a11yblick-20200101T000000Z.db.gz.enc");
    expect(asked.some((a) => a.method === "DELETE")).toBe(false);
  });
  it("says what the storage answered, and never the secret", async () => {
    await nightly();
    answer = () => 403;
    await expect(sendOffsite({ folder, place: place() })).rejects.toThrow(/AccessDenied \(403\)/);
    await expect(sendOffsite({ folder, place: place() })).rejects.not.toThrow(/s3cret/);
  });
  it("does not send an old backup as if it were this week's", async () => {
    await expect(sendOffsite({ folder, place: place() })).rejects.toThrow(/no nightly backup/);
    await nightly(new Date(Date.now() - 3 * 86_400_000));
    await expect(sendOffsite({ folder, place: place() })).rejects.toThrow(/nothing was sent/);
    expect(bucket.size).toBe(0);
  });
});

describe("a copy that a person asks for", () => {
  it("holds what is there now, and pushes no night's backup out, however often it is asked for", async () => {
    const nights = [];
    for (let i = 3; i > 0; i--) nights.push((await nightly(new Date(Date.now() - i * 86_400_000))).file);
    const before = readdirSync(folder).sort();
    const options = { db: join(dir, "a.db"), accounts: join(dir, "accounts.db"), backups: dir, place: place() };
    const sent = await copyNow(options);
    for (let i = 0; i < 15; i++) await copyNow(options);
    expect(nights).not.toContain(sent.file);
    expect(readdirSync(folder).filter((n) => !n.startsWith("last-offsite")).sort()).toEqual(before);
    // Nor do they pile up on the server.
    expect(readdirSync(join(dir, "asked")).filter((n) => /^a11yblick-\d/.test(n))).toHaveLength(1);
    expect(offsiteReport(folder).last?.file).toMatch(/^a11yblick-/);
  });
});

describe("bringing a copy back", () => {
  it("refuses the wrong key, a changed copy and one under another's name, and writes no file", async () => {
    const made = await nightly();
    await sendOffsite({ folder, place: place() });
    const out = join(dir, "back");
    await expect(fetchOffsite({ place: offsitePlace({ ...env, A11YBLICK_OFFSITE_ENCRYPTION: "cd".repeat(32) })!, to: out })).rejects.toThrow(/another encryption key/);
    const name = `${made.file}.enc`;
    const whole = bucket.get(name)!;
    const changed = Buffer.from(whole);
    changed[60]! ^= 1;
    bucket.set(name, changed);
    await expect(fetchOffsite({ place: place(), to: out })).rejects.toThrow(/cannot be opened/);
    bucket.set(name, whole.subarray(0, 20));
    await expect(fetchOffsite({ place: place(), to: out })).rejects.toThrow(/cannot be opened/);
    bucket.set(name, bucket.get(`${made.accountsFile}.enc`)!);
    await expect(fetchOffsite({ place: place(), to: out })).rejects.toThrow(/cannot be opened/);
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([]);
  });
  it("lists what is there, newest first, takes the one asked for, and never writes over a file", async () => {
    const old = await nightly(new Date(Date.now() - 20 * 3_600_000));
    await sendOffsite({ folder, place: place() });
    const recent = await nightly();
    await sendOffsite({ folder, place: place() });
    bucket.set("holiday.jpg", Buffer.from("x"));
    expect((await listOffsite(place())).map((c) => c.file)).toEqual([recent.file, old.file]);
    const out = join(dir, "back");
    expect((await fetchOffsite({ place: place(), to: out, file: old.file })).file).toBe(join(out, old.file));
    writeFileSync(join(out, recent.file), "mine");
    await expect(fetchOffsite({ place: place(), to: out })).rejects.toThrow(/already/);
    expect(readFileSync(join(out, recent.file), "utf8")).toBe("mine");
    await expect(fetchOffsite({ place: place(), to: out, file: "../x" })).rejects.toThrow(/no copy/);
  });
});

describe("what is kept there", () => {
  const weekly = (n: number, from = new Date("2027-12-26T07:30:00Z")) => Array.from({ length: n }, (_, i) => new Date(from.getTime() - i * 7 * 86_400_000));
  it("is the newest of twelve weeks and the first of twelve months, however long it runs", () => {
    // Two years, one copy a week, with what is removed really gone each time.
    let there: Date[] = [];
    for (const at of weekly(104).reverse()) {
      there.push(at);
      const gone = new Set(copiesToRemove(there, at).map(Number));
      there = there.filter((d) => !gone.has(Number(d)));
    }
    const newest = there.map(Number).sort((a, b) => b - a);
    expect(newest.slice(0, 12)).toEqual(weekly(12).map(Number));
    expect(new Set(there.map((d) => d.toISOString().slice(0, 7))).size).toBe(12);
    expect(there.length).toBeLessThanOrEqual(24);
  });
  it("is everything younger than thirty days, so many in a day push nothing out", () => {
    const now = new Date("2027-12-26T12:00:00Z");
    const today = Array.from({ length: 30 }, (_, i) => new Date(now.getTime() - i * 60_000));
    expect(copiesToRemove([...today, ...weekly(12)], now)).toEqual([]);
  });
  it("is never nothing: copies that stopped years ago stay", () => {
    expect(copiesToRemove(weekly(12, new Date("2020-06-07T07:30:00Z")), new Date("2027-01-01T00:00:00Z"))).toEqual([]);
  });
  it("is only ever thinned of a11yblick's own names", async () => {
    for (let i = 0; i < 60; i++) bucket.set(`a11yblick-${new Date(Date.UTC(2020, 0, 5 + i * 7)).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}.db.gz.enc`, Buffer.from("x"));
    bucket.set("a11yblick-notes.txt", Buffer.from("x"));
    bucket.set("holiday.jpg", Buffer.from("x"));
    await nightly();
    const sent = await sendOffsite({ folder, place: place() });
    expect(sent.removed.length).toBeGreaterThan(20);
    expect(names()).toEqual(expect.arrayContaining(["a11yblick-notes.txt", "holiday.jpg"]));
    expect(sent.kept).toBe(names().filter((n) => /^a11yblick-\d/.test(n)).length);
  });
});

describe("when one is due, and what is said", () => {
  // Sunday, January 10, 2027, in the machine's own time zone.
  const sunday = (h: number, m = 0) => new Date(2027, 0, 10, h, m);
  it("is due at once when none has been sent, then once a week after Sunday's backup", async () => {
    await nightly(sunday(1, 31));
    expect(offsiteDue(folder, sunday(1, 40))).toBe(true);
    await sendOffsite({ folder, place: place(), now: sunday(1, 40) });
    expect(offsiteDue(folder, sunday(2, 0))).toBe(false);
    expect(offsiteDue(folder, sunday(2, 31))).toBe(true);
    await sendOffsite({ folder, place: place(), now: sunday(2, 31) });
    await nightly(new Date(2027, 0, 16, 1, 31));
    expect(offsiteDue(folder, new Date(2027, 0, 16, 23))).toBe(false);
    // The next Sunday: not before that night's own backup has been taken.
    expect(offsiteDue(folder, new Date(2027, 0, 17, 2, 31))).toBe(false);
    await nightly(new Date(2027, 0, 17, 2, 32));
    expect(offsiteDue(folder, new Date(2027, 0, 17, 2, 33))).toBe(true);
  });
  it("is tried again an hour after a failure, and one that works clears it", async () => {
    await nightly(sunday(1, 31));
    noteOffsiteFailure(folder, "no answer", sunday(2, 30));
    expect(offsiteDue(folder, sunday(3, 0))).toBe(false);
    expect(offsiteDue(folder, sunday(3, 31))).toBe(true);
    expect(offsiteReport(folder, sunday(3, 0))).toMatchObject({ state: "failing", last: null, failure: { reason: "no answer" } });
    await sendOffsite({ folder, place: place(), now: sunday(3, 31) });
    expect(offsiteReport(folder, sunday(4, 0))).toMatchObject({ state: "ok", failure: null, nextAt: new Date(2027, 0, 17, 2, 30).toISOString() });
  });
  it("is late eight days after the last that worked, whatever happened since", async () => {
    await nightly(sunday(1, 31));
    await sendOffsite({ folder, place: place(), now: sunday(2, 30) });
    noteOffsiteFailure(folder, "no answer", new Date(2027, 0, 17, 2, 30));
    expect(offsiteReport(folder, new Date(2027, 0, 17, 3)).state).toBe("failing");
    expect(offsiteReport(folder, new Date(2027, 0, 18, 2, 31)).state).toBe("late");
  });
});
