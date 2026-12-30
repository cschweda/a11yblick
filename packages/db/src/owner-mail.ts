import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import config from "../../../a11yblick.config.ts";
import { audit, networkOf } from "./auth.ts";

// The messages an account's owner is owed (design §10.2). This file keeps
// them; the web app sends them, and nothing here waits for that. One that the
// mail service does not take is tried again for most of a day.

const RULES = config.accounts.ownerMail;
const DAY = 86_400_000;
const iso = (at: Date) => at.toISOString();

/** `password-typed`: the right password without a right code, from a network the account has not used. */
export type OwnerMailKind = "sign-in" | "account" | "phone" | "password" | "codes" | "password-typed";
export interface OwnerMailDue {
  id: number;
  kind: OwnerMailKind;
  to: string;
  ip: string | null;
  at: string;
  timeZone: string | null;
  /** no more of this kind for now */
  last: boolean;
  /** the same at every try, and no other message's: the mail service then sends it once, even when its first answer was lost */
  key: string;
}

const note = (db: DatabaseSync, about: { userId: number; actor: string; kind: OwnerMailKind; ip: string | null }, detail: Record<string, unknown>) =>
  audit(db, { userId: about.userId, actor: about.actor, action: about.kind === "sign-in" ? "sign-in.new-network" : "account.owner-told", target: `user:${about.userId}`, detail: about.kind === "sign-in" ? detail : { about: about.kind, ...detail }, ip: about.ip });

/** Owe the owner a message. Each kind has its own number for a day, so that many of one cannot silence another. */
export function tellOwner(db: DatabaseSync, userId: number, kind: OwnerMailKind, ip: string | null, now: Date = new Date()): void {
  const today = db.prepare("select ip from owner_mail where user_id = ? and kind = ? and at > ?").all(userId, kind, iso(new Date(now.getTime() - DAY))) as { ip: string | null }[];
  const typed = kind === "password-typed";
  // The audit log has each try of these already. Once for a network is enough, and it may come to nothing (`signedInAfterAll`).
  if (typed && today.some((row) => networkOf(row.ip ?? "") === networkOf(ip ?? ""))) return;
  const most = typed ? RULES.typedADay : RULES.aDay;
  if (today.length >= most) {
    const actor = (db.prepare("select email from users where id = ?").get(userId) as { email: string } | undefined)?.email;
    if (!typed && actor) note(db, { userId, actor, kind, ip }, { emailed: false, why: "the most messages for one day were sent" });
    return;
  }
  const next = new Date(now.getTime() + (typed ? RULES.typedAfterMinutes * 60_000 : 0));
  db.prepare("insert into owner_mail (user_id, kind, ip, at, next_at, last) values (?, ?, ?, ?, ?, ?)").run(userId, kind, ip, iso(now), iso(next), today.length === most - 1 ? 1 : 0);
}

/** A sign-in was finished from this network: that the password was typed there needs no message. */
export function signedInAfterAll(db: DatabaseSync, userId: number, network: string): void {
  for (const row of db.prepare("select id, ip from owner_mail where user_id = ? and kind = 'password-typed' and done_at is null and tries = 0").all(userId) as { id: number; ip: string | null }[])
    if (networkOf(row.ip ?? "") === network) db.prepare("delete from owner_mail where id = ?").run(row.id);
}

/** What is to be sent now, and nothing older than a day: not what waited while no email was set up, nor what a restored backup still had. Each is put off before it is handed out: a stop of the app in the middle of sending loses none, and nobody else sends it meanwhile. */
export function ownerMailDue(db: DatabaseSync, now: Date = new Date()): OwnerMailDue[] {
  const rows = db
    .prepare("select m.id, m.kind, u.email as address, m.ip, m.at, u.time_zone, m.last, m.tries from owner_mail m join users u on u.id = m.user_id where m.done_at is null and m.next_at <= ? and m.at > ? order by m.next_at, m.id limit 20")
    .all(iso(now), iso(new Date(now.getTime() - DAY))) as { id: number; kind: OwnerMailKind; address: string; ip: string | null; at: string; time_zone: string | null; last: 0 | 1; tries: number }[];
  for (const row of rows) {
    const wait = RULES.waitMinutes[Math.min(row.tries, RULES.waitMinutes.length - 1)]!;
    db.prepare("update owner_mail set tries = tries + 1, next_at = ? where id = ?").run(iso(new Date(now.getTime() + wait * 60_000)), row.id);
  }
  return rows.map((row) => ({ id: row.id, kind: row.kind, to: row.address, ip: row.ip, at: row.at, timeZone: row.time_zone, last: row.last === 1, key: `owner-mail/${createHash("sha256").update(JSON.stringify([row.id, row.at, row.kind, row.address])).digest("hex")}` }));
}

/** What became of it. The audit log has one entry: that it was sent, or that it was given up after the last try. */
export function ownerMailDone(db: DatabaseSync, id: number, sent: boolean, now: Date = new Date()): void {
  const row = db.prepare("select m.user_id as userId, u.email as actor, m.kind, m.ip, m.tries from owner_mail m join users u on u.id = m.user_id where m.id = ? and m.done_at is null").get(id) as { userId: number; actor: string; kind: OwnerMailKind; ip: string | null; tries: number } | undefined;
  if (!row || (!sent && row.tries <= RULES.waitMinutes.length)) return;
  db.prepare("update owner_mail set done_at = ? where id = ?").run(iso(now), id);
  note(db, row, { emailed: sent });
}

/** Where no email is set up nothing takes them away otherwise. The audit log keeps what happened. */
export function pruneOwnerMail(db: DatabaseSync, now: Date = new Date()): void {
  db.prepare("delete from owner_mail where at < ?").run(iso(new Date(now.getTime() - RULES.keepDays * DAY)));
}
