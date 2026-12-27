import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import config from "../../../a11yblick.config.ts";
import type { Db } from "./open.ts";
import { transaction } from "./open.ts";
import { csvFile } from "./views.ts";
import type { Csv } from "./views.ts";

// Notes (design §10.7): the running record of who was told about a problem
// and what they answered. In the accounts database, because the worker must
// not be able to read or write what people said. Written once and kept for
// good: the database refuses to change or delete one, and each carries the
// hash of the one before.

export const NOTE_MAX: number = config.accounts.noteMaxChars;
const PERSON_MAX = 200;
const { notesPerHour, notesPerDay } = config.accounts;
export const NOTE_OUTCOMES = ["told", "will-fix", "cannot-fix", "will-not-fix", "other"] as const;
export type NoteOutcome = (typeof NOTE_OUTCOMES)[number];
export const NOTE_OUTCOME_WORDS: Record<NoteOutcome, string> = {
  told: "They were told about it",
  "will-fix": "They say they will fix it",
  "cannot-fix": "They say they cannot fix it",
  "will-not-fix": "They say they will not fix it",
  other: "Something else",
};
export type NoteAbout = "site" | "page" | "issue" | "review" | "supplier";

export interface NoteSite {
  id: number;
  name: string;
  address: string;
  /** notes from before this are another site's, which had the same number */
  createdAt: string;
}

export interface NewNote {
  site: NoteSite;
  by: { name: string; email: string };
  /** `id` says which one by what it is, never by its number, which another may be given after a restore */
  about: { kind: NoteAbout; id: string; what: string; check: string | null; pageUrl: string | null; foundAt: string | null };
  outcome: NoteOutcome;
  person: string;
  body: string;
}

export interface Note {
  seq: number;
  at: string;
  byName: string;
  byEmail: string;
  siteId: number;
  siteName: string;
  siteAddress: string;
  aboutKind: NoteAbout;
  aboutId: string;
  about: string;
  checkId: string | null;
  pageUrl: string | null;
  foundAt: string | null;
  outcome: NoteOutcome;
  person: string;
  body: string;
  prevHash: string;
  hash: string;
}

const COLUMNS: [keyof Note, string][] = [
  ["seq", "seq"], ["at", "at"], ["byName", "by_name"], ["byEmail", "by_email"], ["siteId", "site_id"], ["siteName", "site_name"], ["siteAddress", "site_address"], ["aboutKind", "about_kind"], ["aboutId", "about_id"],
  ["about", "about"], ["checkId", "check_id"], ["pageUrl", "page_url"], ["foundAt", "found_at"], ["outcome", "outcome"], ["person", "person"], ["body", "body"], ["prevHash", "prev_hash"], ["hash", "hash"],
];
const SELECT = `select ${COLUMNS.map(([name, column]) => `${column} as "${name}"`).join(", ")} from notes`;
const START = "0".repeat(64);

/** Covers the whole row but the hash itself, as a JSON array, so that no two rows can be written as the same text. */
const hashOf = (note: Omit<Note, "hash">): string => createHash("sha256").update(JSON.stringify(COLUMNS.filter(([name]) => name !== "hash").map(([name]) => note[name as keyof typeof note]))).digest("hex");

const put = (db: Db, note: Note) => db.prepare(`insert into notes (${COLUMNS.map(([, column]) => column).join(", ")}) values (${COLUMNS.map(() => "?").join(", ")})`).run(...COLUMNS.map(([name]) => note[name]));
const last = (db: Db) => db.prepare(`${SELECT} order by seq desc limit 1`).get() as Note | undefined;
const plain = (rows: unknown[]) => (rows as Note[]).map((r) => ({ ...r }));

/**
 * Text as the database gives it back, so that the hash of what was written is
 * the hash of what is read: half of a character pair would come back as
 * another character, and a zero byte can end the text. Control characters go
 * too, but for tabs and line breaks: they show nothing, and a terminal obeys them. So do the marks that turn the
 * direction of text: with them a sentence can be read otherwise than it is kept.
 */
const clean = (text: string): string => text.toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "");

export function addNote(db: Db, input: NewNote, now: Date = new Date()): Note {
  if (!NOTE_OUTCOMES.includes(input.outcome)) throw new Error("Choose what happened.");
  const body = clean(input.body);
  if (!body.trim()) throw new Error("Write the note first.");
  if (body.length > NOTE_MAX) throw new Error(`This note is too long: ${body.length} characters, where ${NOTE_MAX} fit. Add it as two notes.`);
  const { site, by, about } = input;
  return transaction(db, () => {
    // Notes are never deleted, so a script must not be able to fill the disk with them.
    const since = (ms: number) => (db.prepare("select count(*) as n from notes where by_email = ? and at > ?").get(by.email, new Date(now.getTime() - ms).toISOString()) as { n: number }).n;
    if (since(3_600_000) >= notesPerHour) throw new Error(`Your account has added ${notesPerHour} notes in the last hour, the most it can. This one is not recorded: keep the text and add it later.`);
    if (since(86_400_000) >= notesPerDay) throw new Error(`Your account has added ${notesPerDay} notes in the last 24 hours, the most it can. This one is not recorded: keep the text and add it later.`);
    const before = last(db);
    const note = { seq: (before?.seq ?? 0) + 1, at: now.toISOString(), byName: by.name, byEmail: by.email, siteId: site.id, siteName: site.name, siteAddress: site.address, aboutKind: about.kind, aboutId: about.id, about: about.what, checkId: about.check, pageUrl: about.pageUrl, foundAt: about.foundAt, outcome: input.outcome, person: input.person.trim().slice(0, PERSON_MAX), body, prevHash: before?.hash ?? START };
    const tidy = Object.fromEntries(Object.entries(note).map(([name, value]) => [name, typeof value === "string" ? clean(value) : value])) as typeof note;
    const whole = { ...tidy, hash: hashOf(tidy) };
    put(db, whole);
    // Read back before it is kept for good: a note that did not come back as written is not kept.
    const { hash, ...kept } = last(db)!;
    if (hash !== whole.hash || hashOf(kept) !== hash) throw new Error("The note could not be stored exactly as written, so it was not recorded.");
    return whole;
  });
}

/** Every note there is, of deleted sites too, oldest first. */
export const allNotes = (db: Db): Note[] => plain(db.prepare(`${SELECT} order by seq`).all());

export const siteNotes = (db: Db, site: NoteSite): Note[] => plain(db.prepare(`${SELECT} where site_id = ? and at >= ? order by seq`).all(site.id, site.createdAt));

/** How many notes carry the site's number or its address and are not among `siteNotes`: from before the site was added, or from when it had another number. */
export const notesNotShown = (db: Db, site: NoteSite): number =>
  (db.prepare("select count(*) as n from notes where (site_id = ? or site_address = ?) and not (site_id = ? and at >= ?)").get(site.id, site.address, site.id, site.createdAt) as { n: number }).n;

/**
 * The notes about one thing, oldest first; for a page, those about anything
 * on that page alone too. A page is known by its address. A note on an issue
 * from before 1.0.42 carries the issue's number: it counts only where the
 * check and the day it was first found are the same too.
 */
export function notesOn(db: Db, site: NoteSite, about: { kind: NoteAbout; id: string; number?: string; check?: string | null; pageUrl?: string | null; foundAt?: string | null }): Note[] {
  const page = about.kind === "page" ? (about.pageUrl ?? null) : null;
  return plain(
    db
      .prepare(`${SELECT} where site_id = ? and at >= ? and ((about_kind = ? and about_id = ?) or page_url = ? or (about_kind = 'issue' and about_kind = ? and about_id = ? and check_id = ? and found_at = ?)) order by seq`)
      .all(site.id, site.createdAt, about.kind, about.id, page, about.kind, about.number ?? null, about.check ?? null, about.foundAt ?? null),
  );
}

/** How many notes each thing on a site has, by "kind:id". */
export function noteCounts(db: Db, site: NoteSite): Record<string, number> {
  const rows = db.prepare("select about_kind || ':' || about_id as key, count(*) as n from notes where site_id = ? and at >= ? group by 1").all(site.id, site.createdAt) as { key: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.n]));
}

export interface NotesCheck {
  ok: boolean;
  notes: number;
  /** each note that is not as it was written, or that follows a gap */
  wrong: number[];
  /** notes the audit log says were added, and that are not here as they were then: the newest, taken off the end, show only so */
  missing: number[];
  /** whether what makes the database refuse a change is in place, word for word */
  guarded: boolean;
}

const GUARDS = ["notes_no_change", "notes_no_delete", "notes_no_replace"];
const made = () => {
  const sql = readFileSync(new URL("../migrations-auth/0007_notes.sql", import.meta.url), "utf8");
  return GUARDS.map((name) => new RegExp(`^create trigger ${name} .*?(?=;$)`, "m").exec(sql)?.[0]);
};
let guards: ReturnType<typeof made> | null = null;

/** Whether every note is as it was written, and none is missing. */
export function verifyNotes(db: Db): NotesCheck {
  let before: Note | null = null;
  let notes = 0;
  const wrong: number[] = [];
  for (const row of db.prepare(`${SELECT} order by seq`).iterate() as Iterable<Note>) {
    notes++;
    const { hash, ...rest } = row;
    if (row.seq !== (before?.seq ?? 0) + 1 || row.prevHash !== (before?.hash ?? START) || hashOf(rest) !== hash) wrong.push(row.seq);
    before = { ...row };
  }
  const missing = (
    db
      .prepare("select distinct json_extract(a.detail, '$.note') as seq from audit_log a where a.action = 'note.added' and not exists (select 1 from notes n where n.seq = json_extract(a.detail, '$.note') and n.hash = json_extract(a.detail, '$.hash')) order by 1")
      .all() as { seq: number }[]
  ).map((r) => r.seq);
  guards ??= made();
  const held = new Map((db.prepare("select name, sql from sqlite_master where type = 'trigger' and tbl_name = 'notes'").all() as { name: string; sql: string }[]).map((t) => [t.name, t.sql]));
  const guarded = guards.every((sql, i) => sql !== undefined && held.get(GUARDS[i]!)?.toLowerCase() === sql.toLowerCase());
  return { ok: wrong.length === 0 && missing.length === 0 && guarded, notes, wrong, missing, guarded };
}

/**
 * Put the notes written since a backup back after it was restored: they are
 * kept for good, and a restore must not lose one. Returns how many. Refused
 * when they do not follow on from what the backup holds.
 */
export function carryNotes(from: Note[], to: Db): number {
  const head = last(to);
  // The same notes as far as both go: two records that went apart cannot be made one.
  const held = new Map((to.prepare("select seq, hash from notes").all() as { seq: number; hash: string }[]).map((n) => [n.seq, n.hash]));
  if (from.some((n) => held.has(n.seq) && held.get(n.seq) !== n.hash)) throw new Error("the notes do not follow on from those in the backup");
  const rest = from.filter((n) => n.seq > (head?.seq ?? 0));
  if (rest.length === 0) return 0;
  if (rest[0]!.prevHash !== (head?.hash ?? START)) throw new Error("the notes do not follow on from those in the backup");
  transaction(to, () => rest.forEach((n) => put(to, n)));
  return rest.length;
}

/** What the audit log says of notes added: number, hash, who and when. */
export type NoteEntry = { at: string; user_id: number | null; actor: string; action: string; target: string | null; detail: string; ip: string | null };
const ENTRIES = "select at, user_id, actor, action, target, detail, ip from audit_log where action = 'note.added' order by id";
export const noteEntries = (db: Db): NoteEntry[] => (db.prepare(ENTRIES).all() as NoteEntry[]).map((e) => ({ ...e }));

/** Put those entries back after a restore, word for word, but for the ones the backup has. */
export function carryNoteEntries(from: NoteEntry[], to: Db): void {
  const known = new Set(from.length ? noteEntries(to).map((e) => `${e.at} ${e.detail}`) : []);
  const add = from.length ? to.prepare("insert into audit_log (at, user_id, actor, action, target, detail, ip) values (?, (select id from users where id = ? and email = ?), ?, ?, ?, ?, ?)") : null;
  for (const e of from) if (!known.has(`${e.at} ${e.detail}`)) add!.run(e.at, e.user_id, e.actor, e.actor, e.action, e.target, e.detail, e.ip);
}

export function exportNotes(notes: Note[], name: string, now: Date = new Date()): Csv {
  return csvFile(name, "notes", ["note", "written down (UTC)", "by", "address of the writer", "site", "site address", "about", "page URL", "first found (UTC)", "what happened", "person", "note text", "hash"], notes.map((n) => [n.seq, n.at, n.byName, n.byEmail, n.siteName, n.siteAddress, n.about, n.pageUrl ?? "", n.foundAt ?? "", NOTE_OUTCOME_WORDS[n.outcome], n.person, n.body, n.hash]), now);
}
