import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { NOTE_MAX, NOTE_OUTCOME_WORDS, addNote, allNotes, audit, carryNotes, exportNotes, forgetSite, noteCounts, notesNotShown, notesOn, openAuthDb, siteNotes, verifyNotes } from "../src/auth.ts";
import type { NewNote } from "../src/auth.ts";

// Notes are permanent (design §10.7): who was told, and what they said.
const at = new Date("2027-01-05T15:00:00Z");
const later = (minutes: number) => new Date(at.getTime() + minutes * 60_000);
const site = { id: 4, name: "One", address: "https://one.test/", createdAt: "2026-12-01T00:00:00.000Z" };
const by = { name: "Ada", email: "ada@example.org" };
const about = { kind: "page" as const, id: "7", what: "https://one.test/a", check: null, pageUrl: "https://one.test/a", foundAt: null };
const issue = { kind: "issue" as const, id: "12", what: "Form field without a label", check: "form-label", pageUrl: null, foundAt: "2026-12-20T08:00:00.000Z" };
const note = (over: Partial<NewNote> = {}): NewNote => ({ site, by, about, outcome: "told", person: "Dana", body: "I wrote to Dana.", ...over });
const fresh = () => openAuthDb(":memory:");

describe("notes", () => {
  it("are described in the same words on screen as in the table", async () => {
    const { NOTE_OUTCOMES } = await import("../../../apps/web/app/utils/notes.ts");
    expect(NOTE_OUTCOMES).toEqual(NOTE_OUTCOME_WORDS);
  });

  it("are added one after another, each with its own time, word for word", () => {
    const db = fresh();
    const pasted = "From: dana@example.org\n\n  We can't fix this.  <b>No budget</b>\n— D.";
    addNote(db, note(), at);
    addNote(db, note({ outcome: "cannot-fix", body: pasted }), later(5));
    addNote(db, note({ about: issue, outcome: "will-not-fix", body: "No." }), later(9));
    const page = notesOn(db, site, { kind: "page", id: "7" });
    expect(page.map((n) => [n.seq, n.at, n.outcome, n.body])).toEqual([
      [1, "2027-01-05T15:00:00.000Z", "told", "I wrote to Dana."],
      [2, "2027-01-05T15:05:00.000Z", "cannot-fix", pasted],
    ]);
    expect(page[0]).toMatchObject({ byName: "Ada", byEmail: "ada@example.org", person: "Dana", siteName: "One", pageUrl: "https://one.test/a" });
    // A page's own list also holds what is noted about one thing on that page alone.
    addNote(db, note({ about: { ...issue, id: "13", pageUrl: "https://one.test/a" }, body: "On that page" }), later(10));
    expect(notesOn(db, site, { kind: "page", id: "7", pageUrl: "https://one.test/a" }).map((n) => n.seq)).toEqual([1, 2, 4]);
    expect(noteCounts(db, site)).toEqual({ "page:7": 2, "issue:12": 1, "issue:13": 1 });
    expect(siteNotes(db, site).map((n) => n.seq)).toEqual([1, 2, 3, 4]);
  });

  it("cannot be changed, replaced or deleted, not even by the program", () => {
    const db = fresh();
    addNote(db, note(), at);
    expect(() => db.exec("update notes set body = 'x'")).toThrow(/never changed/);
    expect(() => db.exec("delete from notes")).toThrow(/never deleted/);
    expect(() => db.exec("insert or replace into notes select * from notes")).toThrow(/never changed/);
    expect(verifyNotes(db)).toMatchObject({ ok: true, notes: 1, wrong: [] });
  });

  it("hold as written whatever was pasted: half a character, a zero byte or a terminal's commands do not make one look changed", () => {
    const db = fresh();
    addNote(db, note({ body: "a\ud83d b\u0000c \u001b]0;x\u0007d\u009b2J\tand\r\nmore 😀", person: `${"x".repeat(199)}😀`, by: { name: "A\udc00", email: by.email }, site: { ...site, name: "One\u0000" } }), at);
    expect(verifyNotes(db)).toMatchObject({ ok: true, notes: 1, wrong: [] });
    const [kept] = allNotes(db);
    expect(kept!.body).toBe("a\ufffd bc ]0;xd2J\tand\r\nmore 😀");
    expect(kept!.siteName).toBe("One");
    expect(() => addNote(db, note({ body: "\u0000\u001b" }), at)).toThrow(/Write the note/);
  });

  it("show it when someone gets around that", () => {
    const db = fresh();
    for (let i = 0; i < 3; i++) addNote(db, note({ body: `Note ${i}` }), later(i));
    db.exec("drop trigger notes_no_change; update notes set body = 'They agreed.' where seq = 2");
    expect(verifyNotes(db)).toMatchObject({ ok: false, notes: 3, wrong: [2] });
    // Each one that was changed is named, not only the first.
    db.exec("update notes set person = 'Nobody' where seq = 3");
    expect(verifyNotes(db)).toMatchObject({ ok: false, notes: 3, wrong: [2, 3] });
    db.exec("drop trigger notes_no_delete; delete from notes where seq = 2");
    expect(verifyNotes(db)).toMatchObject({ ok: false });
  });

  it("are missed when the newest, or all of them, are taken out, and so is what protects them", () => {
    const db = fresh();
    for (let i = 0; i < 3; i++) {
      const kept = addNote(db, note({ body: `Note ${i}` }), later(i));
      audit(db, { actor: by.email, action: "note.added", detail: { note: kept.seq, hash: kept.hash } });
    }
    expect(verifyNotes(db)).toEqual({ ok: true, notes: 3, wrong: [], missing: [], guarded: true });
    db.exec("drop trigger notes_no_delete");
    expect(verifyNotes(db)).toMatchObject({ ok: false, missing: [], guarded: false });
    db.exec("delete from notes where seq = 3; create trigger notes_no_delete before delete on notes begin select 1; end");
    expect(verifyNotes(db)).toMatchObject({ ok: false, notes: 2, wrong: [], missing: [3], guarded: false });
    db.exec("delete from notes");
    expect(verifyNotes(db)).toMatchObject({ ok: false, notes: 0, missing: [1, 2, 3] });
  });

  it("leave out the unseen characters that make text read in another order than it is kept in", () => {
    expect(addNote(fresh(), note({ body: "They will \u202Eton\u202C \u2067fix\u2069 it. \u05e9\u05dc\u05d5\u05dd" }), at).body).toBe("They will ton fix it. \u05e9\u05dc\u05d5\u05dd");
  });

  it("cannot be poured in by a script: an account has a limit for an hour and for a day", () => {
    const db = fresh();
    const { notesPerHour, notesPerDay } = config.accounts;
    for (let i = 0; i < notesPerHour; i++) addNote(db, note(), at);
    expect(() => addNote(db, note(), later(30))).toThrow(/last hour/);
    addNote(db, note({ by: { name: "Bo", email: "bo@example.org" } }), later(30));
    let made = notesPerHour;
    for (let hour = 1; made < notesPerDay; hour++) for (let i = 0; i < notesPerHour && made < notesPerDay; i++, made++) addNote(db, note(), later(hour * 61));
    expect(() => addNote(db, note(), later(20 * 60))).toThrow(/last 24 hours/);
    expect(verifyNotes(db).ok).toBe(true);
    addNote(db, note(), later(3 * 24 * 60));
  });

  it("say how many carry a site's number or address and are not among those shown", () => {
    const db = fresh();
    addNote(db, note(), at);
    addNote(db, note({ site: { ...site, id: 9 } }), later(1));
    expect(notesNotShown(db, site)).toBe(1);
    // A start put in the future, by whoever can write the scan database, hides them; it does not go unsaid.
    expect(siteNotes(db, { ...site, createdAt: "2099-01-01T00:00:00.000Z" })).toEqual([]);
    expect(notesNotShown(db, { ...site, createdAt: "2099-01-01T00:00:00.000Z" })).toBe(2);
  });

  it("outlive their site, and are not shown on another that is given its number", () => {
    const db = fresh();
    addNote(db, note(), at);
    forgetSite(db, 4);
    expect(allNotes(db)).toHaveLength(1);
    const next = { ...site, name: "Two", createdAt: "2027-02-01T00:00:00.000Z" };
    expect(siteNotes(db, next)).toEqual([]);
    expect(notesOn(db, next, { kind: "page", id: "7", pageUrl: "https://one.test/a" })).toEqual([]);
    expect(noteCounts(db, next)).toEqual({});
  });

  it("need words, a known outcome, and no more than there is room for", () => {
    const db = fresh();
    expect(() => addNote(db, note({ body: "  \n " }), at)).toThrow(/Write the note/);
    expect(() => addNote(db, note({ outcome: "maybe" as never }), at)).toThrow(/what happened/);
    expect(() => addNote(db, note({ body: "x".repeat(NOTE_MAX + 1) }), at)).toThrow(/too long/);
    expect(allNotes(db)).toEqual([]);
  });

  it("are carried over a restore from an older backup", () => {
    const live = fresh();
    const restored = fresh();
    for (const db of [live, restored]) addNote(db, note(), at);
    addNote(live, note({ body: "Since the backup" }), later(1));
    expect(carryNotes(allNotes(live), restored)).toBe(1);
    expect(allNotes(restored)).toEqual(allNotes(live));
    expect(verifyNotes(restored)).toMatchObject({ ok: true, notes: 2, wrong: [] });
    expect(carryNotes(allNotes(live), restored)).toBe(0);
    const other = fresh();
    addNote(other, note({ body: "Something else" }), at);
    expect(() => carryNotes(allNotes(live), other)).toThrow(/do not follow/);
    expect(allNotes(other)).toHaveLength(1);
    // Two histories that went apart: as long, longer or shorter, none is passed over in silence.
    for (let i = 0; i < 3; i++) addNote(other, note({ body: `Another ${i}` }), later(i));
    expect(() => carryNotes(allNotes(live), other)).toThrow(/do not follow/);
    expect(() => carryNotes(allNotes(other), live)).toThrow(/do not follow/);
  });

  it("come out as a table, every one of them", () => {
    const db = fresh();
    addNote(db, note({ body: "=1+1", person: "" }), at);
    const lines = [...exportNotes(allNotes(db), "one", at).lines];
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("what happened");
    expect(lines[1]).toContain("'=1+1");
  });
});
