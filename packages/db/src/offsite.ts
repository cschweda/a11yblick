import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import type { DecipherGCM } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { join } from "node:path";
import { Transform, Writable } from "node:stream";
import type { TransformCallback } from "node:stream";
import { pipeline } from "node:stream/promises";
import config from "../../../a11yblick.config.ts";
import { nightlyDue, nightlyFiles, nightlyFolder, takeNightly } from "./nightly.ts";

// The weekly copy in a second place (design §13.3). The nightly backups are on
// the server they protect; this sends the newest of them to a storage bucket
// elsewhere (DigitalOcean Spaces, by its S3 interface). Its rules:
//
//   - nothing leaves unencrypted: AES-256-GCM, with a key the storage service
//     never has. Whoever reads the bucket learns when a backup was made and
//     how large it is;
//   - a copy counts once it has been read back from there, opened with the key
//     and found to be the file that was sent;
//   - nothing older is removed before that, nothing under thirty days old at
//     all, and only files of its own naming;
//   - an old backup is not sent as if it were new: when the nightly ones have
//     stopped, this fails and says so;
//   - the keys are the web app's (AGENTS rule 8). No message holds one.

const { weekday, hour, minute, weeks: WEEKS, months: MONTHS, neverRemoveUnderDays, staleDays, retryMinutes, silentSeconds } = config.retention.offsite;
const { staleHours } = config.retention.nightly;
const DAY_MS = 86_400_000;
const LAST = "last-offsite.json";
const FAILURE = "last-offsite-failure.json";
const SEALED = /^a11yblick-(accounts-)?(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.db\.gz\.enc$/;

export interface OffsitePlace { url: URL; region: string; key: string; secret: string; encryption: Buffer }
export interface OffsiteCopy { file: string; accountsFile: string | null; at: Date; bytes: number }
export interface OffsiteSent { finishedAt: string; file: string; accountsFile: string | null; bytes: number; kept: number; oldestAt: string; removed: string[] }
export interface OffsiteReport {
  /** `late`: the newest is older than `staleDays`. `failing`: the last try failed, and the newest is not late yet. */
  state: "ok" | "failing" | "late" | "none";
  last: OffsiteSent | null;
  failure: { at: string; reason: string } | null;
  nextAt: string;
  schedule: { weekday: number; hour: number; minute: number; weeks: number; months: number; staleDays: number; retryMinutes: number };
}

// ---------------------------------------------------------------- the place

export const OFFSITE_SETTINGS = ["A11YBLICK_OFFSITE_URL", "A11YBLICK_OFFSITE_KEY", "A11YBLICK_OFFSITE_SECRET", "A11YBLICK_OFFSITE_ENCRYPTION"] as const;

/** Where the copies go; null when it is not set up. Half set up is an error, and never "off". */
export function offsitePlace(env: Record<string, string | undefined>): OffsitePlace | null {
  const [address, key, secret, encryption] = OFFSITE_SETTINGS.map((name) => env[name]?.trim() ?? "") as [string, string, string, string];
  const missing = OFFSITE_SETTINGS.filter((name) => !env[name]?.trim());
  if (missing.length === OFFSITE_SETTINGS.length) return null;
  if (missing.length) throw new Error(`the off-site copies are only half set up: ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} empty`);
  if (!/^[0-9a-f]{64}$/i.test(encryption)) throw new Error("A11YBLICK_OFFSITE_ENCRYPTION has to be 64 characters, 0 to 9 and a to f");
  const url = URL.canParse(address) ? new URL(address) : null;
  const region = url && /^[a-z0-9][a-z0-9-]*\.([a-z]{3}\d)\.digitaloceanspaces\.com$/.exec(url.host)?.[1];
  const here = url?.protocol === "http:" && url.hostname === "127.0.0.1"; // the tests' own
  if (!url || url.pathname !== "/" || url.search || url.username || !(here || (region && url.protocol === "https:"))) throw new Error("A11YBLICK_OFFSITE_URL has to be the bucket's own address, as in https://my-bucket.nyc3.digitaloceanspaces.com");
  return { url, region: region ?? "us-east-1", key, secret, encryption: Buffer.from(encryption, "hex") };
}

// ---------------------------------------------------------------- encryption

// A sealed file: 8 bytes that say what it is, 8 that say which key (of its
// hash, not of the key), 12 of chance, the contents, and 16 by which any
// change is found. The first 28 and the file's name are covered as well, so a
// copy cannot be passed off as another.
const MARK = Buffer.from("A11YBK01");
const HEAD = 28;
const TAG = 16;
const keyId = (key: Buffer) => createHash("sha256").update("a11yblick offsite key").update(key).digest().subarray(0, 8);

async function seal(from: string, to: string, name: string, key: Buffer): Promise<{ sent: string; plain: string }> {
  const sent = createHash("sha256");
  const plain = createHash("sha256");
  const iv = randomBytes(12);
  const head = Buffer.concat([MARK, keyId(key), iv]);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.concat([head, Buffer.from(name)]));
  sent.update(head);
  const out = createWriteStream(to, { mode: 0o600 });
  out.write(head);
  await pipeline(
    createReadStream(from),
    new Transform({ transform: (chunk: Buffer, _e, done) => (plain.update(chunk), done(null, chunk)) }),
    cipher,
    new Transform({
      transform: (chunk: Buffer, _e, done) => (sent.update(chunk), done(null, chunk)),
      flush(done) {
        const tag = cipher.getAuthTag();
        sent.update(tag);
        done(null, tag);
      },
    }),
    out,
  );
  return { sent: sent.digest("hex"), plain: plain.digest("hex") };
}

class Unseal extends Transform {
  private held = Buffer.alloc(0);
  private decipher: DecipherGCM | null = null;
  private readonly name: string;
  private readonly key: Buffer;
  constructor(name: string, key: Buffer) {
    super();
    this.name = name;
    this.key = key;
  }
  override _transform(chunk: Buffer, _e: BufferEncoding, done: TransformCallback): void {
    try {
      this.held = Buffer.concat([this.held, chunk]);
      if (!this.decipher) {
        if (this.held.length < HEAD) return done();
        const head = this.held.subarray(0, HEAD);
        if (!head.subarray(0, 8).equals(MARK)) throw new Error("it is not one of a11yblick's copies");
        if (!head.subarray(8, 16).equals(keyId(this.key))) throw new Error("it was made with another encryption key");
        this.decipher = createDecipheriv("aes-256-gcm", this.key, head.subarray(16), { authTagLength: TAG });
        this.decipher.setAAD(Buffer.concat([head, Buffer.from(this.name)]));
        this.held = this.held.subarray(HEAD);
      }
      const ready = this.held.length - TAG;
      if (ready <= 0) return done();
      const out = this.decipher.update(this.held.subarray(0, ready));
      this.held = Buffer.from(this.held.subarray(ready));
      done(null, out);
    } catch (error) {
      done(error as Error);
    }
  }
  override _flush(done: TransformCallback): void {
    try {
      if (!this.decipher || this.held.length !== TAG) throw new Error("it is cut short");
      this.decipher.setAuthTag(this.held);
      done(null, this.decipher.final());
    } catch (error) {
      done(error instanceof Error && error.message === "it is cut short" ? error : new Error("it was changed or damaged"));
    }
  }
}

// ---------------------------------------------------------------- the storage service

const sha256 = (data: string) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();
const EMPTY = sha256("");

/** The Authorization header (AWS Signature Version 4, which Spaces takes). */
export function signature(r: { method: string; path: string; query: string; host: string; hash: string; stamp: string; region: string; key: string; secret: string }): string {
  const day = r.stamp.slice(0, 8);
  const scope = `${day}/${r.region}/s3/aws4_request`;
  const signed = "host;x-amz-content-sha256;x-amz-date";
  const canonical = [r.method, r.path, r.query, `host:${r.host}`, `x-amz-content-sha256:${r.hash}`, `x-amz-date:${r.stamp}`, "", signed, r.hash].join("\n");
  const signing = [day, r.region, "s3", "aws4_request"].reduce<string | Buffer>((key, part) => hmac(key, part), `AWS4${r.secret}`);
  return `AWS4-HMAC-SHA256 Credential=${r.key}/${scope}, SignedHeaders=${signed}, Signature=${hmac(signing, ["AWS4-HMAC-SHA256", r.stamp, scope, sha256(canonical)].join("\n")).toString("hex")}`;
}

async function wordsOf(res: IncomingMessage, most: number): Promise<string> {
  let said = "";
  for await (const chunk of res.setEncoding("utf8")) {
    said += chunk;
    if (said.length > most) throw new Error("the storage service's answer is too long");
  }
  return said;
}

/** One request. The answer is a success; anything else is thrown, in words that hold no key. */
async function ask(place: OffsitePlace, method: "GET" | "PUT" | "DELETE", name: string, options: { query?: Record<string, string>; file?: string; hash?: string } = {}): Promise<IncomingMessage> {
  const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const query = Object.entries(options.query ?? {}).map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join("&");
  const path = `/${name}`;
  const hash = options.hash ?? EMPTY;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const headers: Record<string, string | number> = {
    host: place.url.host,
    "x-amz-content-sha256": hash,
    "x-amz-date": stamp,
    authorization: signature({ method, path, query, host: place.url.host, hash, stamp, region: place.region, key: place.key, secret: place.secret }),
    "content-length": options.file ? statSync(options.file).size : 0,
  };
  const res = await new Promise<IncomingMessage>((resolve, reject) => {
    const failed = (error: Error) => reject(new Error(`the storage service could not be reached: ${(error as NodeJS.ErrnoException).code ?? error.message}`));
    const req = (place.url.protocol === "https:" ? httpsRequest : httpRequest)(new URL(`${path}${query ? `?${query}` : ""}`, place.url), { method, headers, timeout: silentSeconds * 1000 }, resolve);
    req.on("timeout", () => req.destroy(new Error(`it said nothing for ${silentSeconds} seconds`)));
    req.on("error", failed);
    if (options.file) pipeline(createReadStream(options.file), req).catch(failed);
    else req.end();
  });
  // Redirects are not followed: what is sent goes to the address that was set, or nowhere.
  if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) return res;
  const code = /<Code>([A-Za-z]{1,60})<\/Code>/.exec(await wordsOf(res, 65_536).catch(() => ""))?.[1];
  throw new Error(`the storage service refused: ${code ? `${code} ` : ""}(${res.statusCode})`);
}

async function done(res: IncomingMessage): Promise<void> {
  await pipeline(res, new Writable({ write: (_c, _e, next) => next() }));
}

interface Stored { name: string; accounts: boolean; at: Date; bytes: number }

/** Every file there that a11yblick named; others are not looked at. */
async function stored(place: OffsitePlace): Promise<Stored[]> {
  const out: Stored[] = [];
  let from: string | null = null;
  for (let page = 0; page < 20; page++) {
    const said = await wordsOf(await ask(place, "GET", "", { query: { "list-type": "2", prefix: "a11yblick-", ...(from ? { "continuation-token": from } : {}) } }), 4_000_000);
    if (!said.includes("<ListBucketResult")) throw new Error("the storage service's list cannot be read");
    for (const [, entry] of said.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const name = /<Key>([^<]*)<\/Key>/.exec(entry!)?.[1] ?? "";
      const m = SEALED.exec(name);
      if (m) out.push({ name, accounts: !!m[1], at: new Date(`${m[2]}-${m[3]}-${m[4]}T${m[5]}:${m[6]}:${m[7]}Z`), bytes: Number(/<Size>(\d+)<\/Size>/.exec(entry!)?.[1] ?? 0) });
    }
    from = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(said)?.[1]?.replaceAll("&amp;", "&") ?? null;
    if (!from) return out;
  }
  throw new Error("the storage service's list does not end");
}

function copiesIn(files: Stored[]): OffsiteCopy[] {
  const accounts = new Map(files.filter((f) => f.accounts).map((f) => [Number(f.at), f]));
  return files
    .filter((f) => !f.accounts)
    .map((f) => {
      const pair = accounts.get(Number(f.at));
      return { file: f.name.slice(0, -4), accountsFile: pair ? pair.name.slice(0, -4) : null, at: f.at, bytes: f.bytes + (pair?.bytes ?? 0) };
    })
    .sort((a, b) => Number(b.at) - Number(a.at));
}

/** The copies in the second place, newest first. */
export const listOffsite = async (place: OffsitePlace): Promise<OffsiteCopy[]> => copiesIn(await stored(place));

// ---------------------------------------------------------------- what is kept

/**
 * Which copies may go: all but the newest of each of the last twelve weeks
 * that have one, the first of each of the last twelve months that have one,
 * and whatever is younger than thirty days. Weeks and months are counted by
 * the copies there are, so when copies stop, those that are there stay.
 */
export function copiesToRemove(copies: Date[], now: Date): Date[] {
  const newest = [...copies].sort((a, b) => Number(b) - Number(a));
  const weeks = new Map<number, Date>();
  const months = new Map<string, Date>();
  for (const at of newest) {
    const week = Math.floor((Number(at) / DAY_MS + 4) / 7); // the first day of 1970 was a Thursday; weeks begin on Sunday
    if (!weeks.has(week)) weeks.set(week, at);
    months.set(at.toISOString().slice(0, 7), at); // the last one put here is the month's first
  }
  const keep = new Set([...[...weeks.values()].slice(0, WEEKS), ...[...months.values()].slice(0, MONTHS)].map(Number));
  return newest.filter((at) => !keep.has(Number(at)) && Number(now) - Number(at) > neverRemoveUnderDays * DAY_MS);
}

// ---------------------------------------------------------------- sending

/**
 * Take a backup now and send it: for the button and the command. It is not one
 * of the nightly ones and is kept apart from them, one at a time, so that
 * asking often cannot push out the nights that are kept.
 */
export async function copyNow(options: { db: string; accounts?: string | undefined; backups: string; place: OffsitePlace }): Promise<OffsiteSent> {
  const asked = join(options.backups, "asked");
  await takeNightly({ db: options.db, accounts: options.accounts, to: asked, keep: 1 });
  return sendOffsite({ folder: asked, notes: nightlyFolder(options.backups), place: options.place });
}

/** Send the newest backup in a folder, read it back, and let go of what is no longer kept there. `notes`: where it is written down, unless in the same folder. */
export async function sendOffsite(options: { folder: string; notes?: string; place: OffsitePlace; now?: Date }): Promise<OffsiteSent> {
  const { folder, place } = options;
  const notes = options.notes ?? folder;
  const now = options.now ?? new Date();
  const [newest] = nightlyFiles(folder);
  if (!newest) throw new Error("there is no nightly backup to send");
  if (Number(now) - Number(newest.at) > staleHours * 3_600_000) throw new Error(`the newest nightly backup is from ${newest.at.toISOString()}, more than ${staleHours} hours ago: nothing was sent`);
  let bytes = 0;
  // The accounts first: a scan copy with its name is one that is whole.
  for (const file of [newest.accountsFile, newest.file]) {
    if (!file) continue;
    const name = `${file}.enc`;
    const sealed = join(folder, `${name}.${randomBytes(4).toString("hex")}.partial`); // a nightly run removes one left by a run that was killed
    try {
      const { sent, plain } = await seal(join(folder, file), sealed, name, place.encryption);
      bytes += statSync(sealed).size;
      await done(await ask(place, "PUT", name, { file: sealed, hash: sent }));
      const back = createHash("sha256");
      try {
        await pipeline(await ask(place, "GET", name), new Unseal(name, place.encryption), new Writable({ write: (chunk: Buffer, _e, next) => (back.update(chunk), next()) }));
      } catch (error) {
        throw new Error(`the copy was sent, but what is there cannot be opened: ${(error as Error).message}`);
      }
      if (back.digest("hex") !== plain) throw new Error("the copy was sent, but what is there is not what was sent");
    } finally {
      rmSync(sealed, { force: true });
    }
  }
  // Both are there and open. Only now does anything older go.
  const files = await stored(place);
  const copies = copiesIn(files);
  if (!copies.some((c) => c.file === newest.file)) throw new Error("the copy was sent, but the storage service does not list it");
  const going = new Set(copiesToRemove(copies.map((c) => c.at), now).map(Number));
  const whole = new Set(copies.map((c) => Number(c.at)));
  const removed: string[] = [];
  for (const f of files) {
    // Accounts without their scan data are what a run cut short left behind.
    const orphan = !whole.has(Number(f.at)) && Number(now) - Number(f.at) > neverRemoveUnderDays * DAY_MS;
    if (!going.has(Number(f.at)) && !orphan) continue;
    await done(await ask(place, "DELETE", f.name));
    if (!f.accounts) removed.push(f.name);
  }
  const kept = copies.filter((c) => !going.has(Number(c.at)));
  const sent: OffsiteSent = { finishedAt: now.toISOString(), file: newest.file, accountsFile: newest.accountsFile, bytes, kept: kept.length, oldestAt: kept.at(-1)!.at.toISOString(), removed };
  writeNote(notes, LAST, sent);
  rmSync(join(notes, FAILURE), { force: true });
  return sent;
}

// ---------------------------------------------------------------- bringing one back

/** Fetch a copy, the newest unless one is named, and leave it in `to` as the nightly backup it was. */
export async function fetchOffsite(options: { place: OffsitePlace; to: string; file?: string | undefined }): Promise<{ file: string; accountsFile: string | null }> {
  const { place, to } = options;
  const copies = await listOffsite(place);
  const copy = options.file ? copies.find((c) => c.file === options.file) : copies[0];
  if (!copy) throw new Error(options.file ? `there is no copy of that name: ${options.file}` : "there is no copy there");
  const both = [copy.accountsFile, copy.file].filter((x): x is string => !!x);
  for (const file of both) if (existsSync(join(to, file))) throw new Error(`${join(to, file)} is there already: nothing was fetched`);
  mkdirSync(to, { recursive: true, mode: 0o700 });
  const partial = (file: string) => join(to, `${file}.partial`);
  try {
    for (const file of both) {
      try {
        await pipeline(await ask(place, "GET", `${file}.enc`), new Unseal(`${file}.enc`, place.encryption), createWriteStream(partial(file), { mode: 0o600 }));
      } catch (error) {
        throw new Error(`${file}.enc cannot be opened: ${(error as Error).message}`);
      }
    }
    // Named only when both are whole, the accounts first.
    for (const file of both) renameSync(partial(file), join(to, file));
  } finally {
    for (const file of both) rmSync(partial(file), { force: true });
  }
  return { file: join(to, copy.file), accountsFile: copy.accountsFile ? join(to, copy.accountsFile) : null };
}

// ---------------------------------------------------------------- how it stands

function writeNote(folder: string, name: string, note: object): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, name);
  rmSync(`${file}.tmp`, { force: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(note, null, 2) + "\n", { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

function readNote<T>(folder: string, name: string, time: keyof T): T | null {
  try {
    const note = JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
    return Number.isNaN(new Date(note[time] as string).getTime()) ? null : note;
  } catch {
    return null;
  }
}

/** Keep why the last try failed, for the status page and for when to try again. */
export const noteOffsiteFailure = (folder: string, reason: string, at: Date = new Date()): void => writeNote(folder, FAILURE, { at: at.toISOString(), reason });

/** The last time, up to `now`, that the clock stood at the weekly hour. */
function lastSlot(now: Date): Date {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  at.setDate(at.getDate() - ((at.getDay() - weekday + 7) % 7));
  if (at > now) at.setDate(at.getDate() - 7);
  return at;
}

/** Whether one should be sent now: none since the last weekly hour, that night's own backup is done, and no failure just now. */
export function offsiteDue(folder: string, now: Date = new Date()): boolean {
  const last = readNote<OffsiteSent>(folder, LAST, "finishedAt");
  if (last && new Date(last.finishedAt) >= lastSlot(now)) return false;
  if (nightlyDue(folder, now)) return false;
  const failure = readNote<{ at: string; reason: string }>(folder, FAILURE, "at");
  return !failure || Number(now) - Number(new Date(failure.at)) >= retryMinutes * 60_000;
}

/** How the copies in the second place stand, by what was noted here: the storage service is not asked. */
export function offsiteReport(folder: string, now: Date = new Date()): OffsiteReport {
  const last = readNote<OffsiteSent>(folder, LAST, "finishedAt");
  const failure = readNote<{ at: string; reason: string }>(folder, FAILURE, "at");
  let next = lastSlot(now);
  if (last && new Date(last.finishedAt) >= next) next.setDate(next.getDate() + 7);
  else next = new Date(Math.max(Number(now), failure ? Number(new Date(failure.at)) + retryMinutes * 60_000 : 0));
  const late = last !== null && Number(now) - Number(new Date(last.finishedAt)) > staleDays * DAY_MS;
  return { state: late ? "late" : failure ? "failing" : last ? "ok" : "none", last, failure, nextAt: next.toISOString(), schedule: { weekday, hour, minute, weeks: WEEKS, months: MONTHS, staleDays, retryMinutes } };
}
