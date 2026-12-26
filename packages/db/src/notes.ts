import { createHash } from "node:crypto";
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
 * too, but for tabs and line breaks: they show nothing, and a terminal obeys them.
 */
const clean = (text: string): string => text.toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");

export function addNote(db: Db, input: NewNote, now: Date = new Date()): Note {
  if (!NOTE_OUTCOMES.includes(input.outcome)) throw new Error("Choose what happened.");
  const body = clean(input.body);
  if (!body.trim()) throw new Error("Write the note first.");
  if (body.length > NOTE_MAX) throw new Error(`This note is too long: ${body.length} characters, where ${NOTE_MAX} fit. Add it as two notes.`);
  const { site, by, about } = input;
  return transaction(db, () => {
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

/** The notes about one thing, oldest first; for a page, those about anything on that page alone too. */
export function notesOn(db: Db, site: NoteSite, about: { kind: NoteAbout; id: string; pageUrl?: string | null }): Note[] {
  const page = about.kind === "page" ? (about.pageUrl ?? null) : null;
  return plain(db.prepare(`${SELECT} where site_id = ? and at >= ? and ((about_kind = ? and about_id = ?) or page_url = ?) order by seq`).all(site.id, site.createdAt, about.kind, about.id, page));
}

/** How many notes each thing on a site has, by "kind:id". */
export function noteCounts(db: Db, site: NoteSite): Record<string, number> {
  const rows = db.prepare("select about_kind || ':' || about_id as key, count(*) as n from notes where site_id = ? and at >= ? group by 1").all(site.id, site.createdAt) as { key: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.n]));
}

/** Whether every note is as it was written, and none is missing between two others; `wrong` names each that is not, or that follows a gap. */
export function verifyNotes(db: Db): { ok: boolean; notes: number; wrong: number[] } {
  let before: Note | null = null;
  let notes = 0;
  const wrong: number[] = [];
  for (const row of db.prepare(`${SELECT} order by seq`).iterate() as Iterable<Note>) {
    notes++;
    const { hash, ...rest } = row;
    if (row.seq !== (before?.seq ?? 0) + 1 || row.prevHash !== (before?.hash ?? START) || hashOf(rest) !== hash) wrong.push(row.seq);
    before = { ...row };
  }
  return { ok: wrong.length === 0, notes, wrong };
}

/**
 * Put the notes written since a backup back after it was restored: they are
 * kept for good, and a restore must not lose one. Returns how many. Refused
 * when they do not follow on from what the backup holds.
 */
export function carryNotes(from: Note[], to: Db): number {
  const head = last(to);
  const rest = from.filter((n) => n.seq > (head?.seq ?? 0));
  if (rest.length === 0) return 0;
  if (rest[0]!.prevHash !== (head?.hash ?? START)) throw new Error("the notes do not follow on from those in the backup");
  transaction(to, () => rest.forEach((n) => put(to, n)));
  return rest.length;
}

export function exportNotes(notes: Note[], name: string, now: Date = new Date()): Csv {
  return csvFile(name, "notes", ["note", "written down (UTC)", "by", "address of the writer", "site", "site address", "about", "page URL", "first found (UTC)", "what happened", "person", "note text", "hash"], notes.map((n) => [n.seq, n.at, n.byName, n.byEmail, n.siteName, n.siteAddress, n.about, n.pageUrl ?? "", n.foundAt ?? "", NOTE_OUTCOME_WORDS[n.outcome], n.person, n.body, n.hash]), now);
}
