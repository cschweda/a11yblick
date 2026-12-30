import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { acceptInvitation, audit, codeAt, beginTwoStep, confirmTwoStep, createUser, endTwoStep, invite, login, newBackupCodes, openAuthDb, setPassword, ownerMailDone, ownerMailDue, pruneOwnerMail, tellOwner } from "../src/auth.ts";

// The messages an account's owner is owed (design §10.2). They are kept until
// the mail service has taken them: found missing by the addendum to the thirteenth audit.
const PW = "violet-harbor-lamp-93";
const quick = { delay: false };
const M = 60_000;
const { waitMinutes, aDay, typedAfterMinutes } = config.accounts.ownerMail;
const make = async (two = false) => {
  const db = openAuthDb(":memory:");
  const user = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "editor", password: PW });
  const t0 = new Date();
  let codes: string[] = [];
  if (two) codes = confirmTwoStep(db, user.id, codeAt(beginTwoStep(db, user.id, t0).secret, t0), t0)!;
  const from = (ip: string, now = t0, code?: string) => login(db, { email: "ada@example.org", password: PW, ip, ...(code ? { code } : {}) }, now, quick);
  const later = (minutes: number) => new Date(t0.getTime() + minutes * M);
  const noted = () => (db.prepare("select action, detail from audit_log where action in ('sign-in.new-network', 'account.owner-told') order by id").all() as { action: string; detail: string }[]).map((r) => [r.action, JSON.parse(r.detail)]);
  return { db, user, codes, from, t0, later, noted };
};

describe("a message to an account's owner", () => {
  it("is tried again until it is taken, and is sent once", async () => {
    const { db, from, later, noted, t0 } = await make();
    await from("192.0.2.1");
    const [first] = ownerMailDue(db, t0);
    expect(first).toMatchObject({ kind: "sign-in", to: "ada@example.org", ip: "192.0.2.1" });
    // While it is being sent, nobody else sends it.
    expect(ownerMailDue(db, t0)).toEqual([]);
    ownerMailDone(db, first!.id, false, t0);
    expect(noted()).toEqual([]);
    expect(ownerMailDue(db, later(waitMinutes[0] - 0.5))).toEqual([]);
    const [again] = ownerMailDue(db, later(waitMinutes[0]));
    expect(again!.id).toBe(first!.id);
    ownerMailDone(db, again!.id, true, later(waitMinutes[0]));
    expect(noted()).toEqual([["sign-in.new-network", { emailed: true }]]);
    expect(ownerMailDue(db, later(5000))).toEqual([]);
  });
  it("is given up after the last try, and the audit log says so", async () => {
    const { db, from, later, noted } = await make();
    await from("192.0.2.1");
    let minutes = 0;
    let tries = 0;
    for (const wait of [...waitMinutes, 100_000]) {
      const [due] = ownerMailDue(db, later(minutes));
      expect(due).toBeDefined();
      tries++;
      ownerMailDone(db, due!.id, false, later(minutes));
      minutes += wait;
    }
    expect(tries).toBe(waitMinutes.length + 1);
    expect(ownerMailDue(db, later(minutes))).toEqual([]);
    expect(noted()).toEqual([["sign-in.new-network", { emailed: false }]]);
  });
  it("outlives a stop of the app in the middle of sending", async () => {
    const { db, from, later, t0 } = await make();
    await from("192.0.2.1");
    expect(ownerMailDue(db, t0)).toHaveLength(1); // and then nothing more is heard of it
    expect(ownerMailDue(db, later(waitMinutes[0]))).toHaveLength(1);
  });
  it("is one of so many a day, and the last says that it is the last", async () => {
    const { db, user, t0, later, noted } = await make();
    for (let i = 0; i < aDay + 5; i++) tellOwner(db, user.id, "sign-in", `192.0.2.${i}`, t0);
    const due = ownerMailDue(db, t0);
    expect(due).toHaveLength(aDay);
    expect(due.map((m) => m.last)).toEqual([...Array(aDay - 1).fill(false), true]);
    // The audit log has those beyond it as well.
    expect(noted()).toHaveLength(5);
    expect(noted()[0]).toEqual(["sign-in.new-network", { emailed: false, why: "the most messages for one day were sent" }]);
    // Another kind has a number of its own: a flood of one cannot silence another.
    tellOwner(db, user.id, "phone", "192.0.2.9", t0);
    expect(ownerMailDue(db, t0).map((m) => m.kind)).toEqual(["phone"]);
    tellOwner(db, user.id, "sign-in", "192.0.2.99", later(24 * 60 + 1));
    expect(ownerMailDue(db, later(24 * 60 + 1)).filter((m) => m.ip === "192.0.2.99")).toHaveLength(1);
  });
  it("is not kept for ever", async () => {
    const { db, from, later } = await make();
    await from("192.0.2.1");
    pruneOwnerMail(db, later(60 * 24 * 40));
    expect(db.prepare("select count(*) as n from owner_mail").get()).toEqual({ n: 0 });
  });
});

describe("a network becomes known", () => {
  it("by a sign-in, and not by setting up a phone in a session copied from somewhere else", async () => {
    const { db, user, from } = await make();
    audit(db, { userId: user.id, actor: user.email, action: "two-step.another-phone", ip: "192.0.2.66" });
    audit(db, { userId: user.id, actor: user.email, action: "two-step.on", ip: "192.0.2.66" });
    expect(await from("192.0.2.66")).toMatchObject({ ok: true, newNetwork: true });
  });
  it("by accepting the invitation there", async () => {
    const { db, user, from } = await make();
    audit(db, { userId: user.id, actor: user.email, action: "invitation.accepted", ip: "192.0.2.5" });
    expect(await from("192.0.2.5")).toMatchObject({ ok: true, newNetwork: false });
  });
});

describe("a right password without a right code, from a network the account has not used", () => {
  it("is told to the owner when no sign-in follows", async () => {
    const { db, from, t0, later } = await make(true);
    expect(await from("192.0.2.7")).toMatchObject({ ok: false, reason: "code-needed" });
    expect(ownerMailDue(db, t0)).toEqual([]);
    expect(ownerMailDue(db, later(typedAfterMinutes)).map((m) => [m.kind, m.ip])).toEqual([["password-typed", "192.0.2.7"]]);
  });
  it("is told when a wrong code came at once, once for a network, and so many times a day", async () => {
    const { db, from, later } = await make(true);
    expect(await from("192.0.2.1", undefined, "000000")).toMatchObject({ reason: "wrong-code" });
    await from("192.0.2.1");
    expect(ownerMailDue(db, later(typedAfterMinutes))).toHaveLength(1);
    for (const ip of ["192.0.2.2", "192.0.2.3", "192.0.2.4", "192.0.2.5"]) await from(ip);
    expect(ownerMailDue(db, later(typedAfterMinutes)).map((m) => m.last)).toEqual([false, true]);
  });
  it("is not told when the sign-in was finished", async () => {
    const { db, from, later, codes } = await make(true);
    await from("192.0.2.7");
    expect(await from("192.0.2.7", undefined, codes[0])).toMatchObject({ ok: true, newNetwork: true });
    expect(ownerMailDue(db, later(typedAfterMinutes)).map((m) => m.kind)).toEqual(["sign-in"]);
  });
  it("is still told when the owner signs in somewhere else meanwhile", async () => {
    const { db, from, later, codes } = await make(true);
    await from("192.0.2.66");
    await from("192.0.2.7", undefined, codes[0]);
    expect(ownerMailDue(db, later(typedAfterMinutes)).map((m) => [m.kind, m.ip]).toSorted()).toEqual([["password-typed", "192.0.2.66"], ["sign-in", "192.0.2.7"]]);
  });
  it("says nothing of a wrong password, or of a network the account uses", async () => {
    const { db, from, later, codes } = await make(true);
    await from("192.0.2.7", undefined, codes[0]);
    await from("192.0.2.7");
    await login(db, { email: "ada@example.org", password: "not the password", ip: "192.0.2.50" }, undefined, quick);
    expect(ownerMailDue(db, later(typedAfterMinutes)).map((m) => m.kind)).toEqual(["sign-in"]);
  });
});

describe("what is done to an account", () => {
  const kinds = (db: ReturnType<typeof openAuthDb>) => (db.prepare("select kind from owner_mail order by id").all() as { kind: string }[]).map((r) => r.kind);
  const phone = (db: ReturnType<typeof openAuthDb>, id: number, ip: string, anotherPhone = false) => confirmTwoStep(db, id, codeAt(beginTwoStep(db, id, new Date(), { anotherPhone }).secret, new Date()), new Date(), ip);
  it("is told, but for the very first phone where the account is in use", async () => {
    const { db, user, from } = await make();
    await from("192.0.2.1");
    expect(phone(db, user.id, "192.0.2.1")).not.toBeNull();
    audit(db, { userId: user.id, actor: user.email, action: "two-step.on", ip: "192.0.2.1" });
    expect(kinds(db)).toEqual(["sign-in"]);
    phone(db, user.id, "192.0.2.1", true);
    newBackupCodes(db, user.id, "192.0.2.1");
    await setPassword(db, user.id, "another lantern 77 gravel meadow", { ip: "192.0.2.1" });
    expect(kinds(db)).toEqual(["sign-in", "phone", "codes", "password"]);
    // Turned off by a superadmin: whoever sets one up next need not be the owner, even in the same office.
    endTwoStep(db, user.id);
    phone(db, user.id, "192.0.2.1");
    expect(kinds(db).at(-1)).toBe("phone");
    expect(kinds(db)).toHaveLength(5);
  });
  it("is not done when its message cannot be written down", async () => {
    const { db, user, codes } = await make(true);
    db.exec("create trigger refuse before insert on owner_mail begin select raise(abort, 'full'); end");
    const before = db.prepare("select password_hash from users").get();
    await expect(setPassword(db, user.id, "another lantern 77 gravel meadow", { ip: "192.0.2.1" })).rejects.toThrow("full");
    expect(db.prepare("select password_hash from users").get()).toEqual(before);
    expect(() => newBackupCodes(db, user.id, "192.0.2.1")).toThrow("full");
    expect(() => phone(db, user.id, "192.0.2.1", true)).toThrow("full");
    db.exec("drop trigger refuse");
    expect(await login(db, { email: user.email, password: PW, code: codes[0]!, ip: "192.0.2.1" }, undefined, quick)).toMatchObject({ ok: true });
  });
  it("is told to the invited address when the account is made", async () => {
    const { db } = await make();
    const boss = await createUser(db, { email: "bo@example.org", name: "Bo Reed", role: "superadmin", password: PW });
    const { token } = invite(db, { email: "nia@example.org", role: "viewer", createdBy: boss.id });
    await acceptInvitation(db, token, { name: "Nia Rowe", password: "copper willow sextant 64 plume" }, new Date(), "192.0.2.80");
    expect(ownerMailDue(db)).toMatchObject([{ kind: "account", to: "nia@example.org", ip: "192.0.2.80" }]);
  });
});

describe("a network", () => {
  it("is new again after the password was changed: whoever used the old one is not known by it", async () => {
    const { db, user, from } = await make();
    await from("192.0.2.66");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await setPassword(db, user.id, "another lantern 77 gravel meadow");
    expect(await login(db, { email: user.email, password: "another lantern 77 gravel meadow", ip: "192.0.2.66" }, undefined, quick)).toMatchObject({ newNetwork: true });
  });
});

describe("a message that is tried again", () => {
  it("has the same key each time, and no two messages share one", async () => {
    const { db, from, t0, later } = await make();
    await from("192.0.2.1");
    await from("192.0.2.2");
    const first = ownerMailDue(db, t0).map((m) => m.key);
    expect(new Set(first).size).toBe(2);
    expect(ownerMailDue(db, later(waitMinutes[0])).map((m) => m.key)).toEqual(first);
  });
  it("is not sent when it is older than a day", async () => {
    const { db, from, later } = await make();
    await from("192.0.2.1");
    expect(ownerMailDue(db, later(24 * 60 + 1))).toEqual([]);
    expect(waitMinutes.reduce((a, b) => a + b, 0)).toBeLessThan(24 * 60);
  });
});
