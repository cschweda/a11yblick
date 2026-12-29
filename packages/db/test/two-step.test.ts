import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { acceptInvitation, auditLog, beginTwoStep, codeAt, confirmTwoStep, createSession, createUser, endTwoStep, getUser, invite, LOGIN, login, mustSetUpTwoStep, newBackupCodes, notices, openAuthDb, resetLink, resetPassword, ROLES, sessionAlive, sessionFor, setPassword, setupOver, twoStepState, updateUser, useCode } from "../src/auth.ts";
import { loadMigrations, openDb } from "../src/open.ts";

// A code from an authenticator app after the password (design §10.2).
const GOOD = "violet-harbor-lamp-93";
const NOW = new Date("2026-12-27T18:00:00.000Z");
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
const quick = { delay: false };
const from = (password: string, code?: string) => ({ email: "ada@example.org", password, ip: "192.0.2.1", ...(code === undefined ? {} : { code }) });
const failures = (db: ReturnType<typeof openAuthDb>) => (db.prepare("select failures from login_state where email = 'ada@example.org'").get() as { failures: number } | undefined)?.failures ?? 0;

async function withTwoStep() {
  const db = openAuthDb(":memory:");
  const user = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: GOOD });
  const { secret } = beginTwoStep(db, user.id, NOW);
  const codes = confirmTwoStep(db, user.id, codeAt(secret, NOW), NOW)!;
  return { db, user, secret, codes };
}

describe("the code of an authenticator app", () => {
  it("is the one the standard says (RFC 6238, appendix B)", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]] as const) expect(codeAt(secret, new Date(seconds * 1000))).toBe(code);
  });
  it("comes from a secret of its own for each person", async () => {
    const db = openAuthDb(":memory:");
    const user = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "viewer", password: GOOD });
    const one = beginTwoStep(db, user.id, NOW).secret;
    expect(one).toMatch(/^[A-Z2-7]{32}$/);
    expect(beginTwoStep(db, user.id, NOW).secret).not.toBe(one);
  });
});

describe("setting it up", () => {
  it("counts only once a code was typed in: until then the password alone signs in", async () => {
    const db = openAuthDb(":memory:");
    const user = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: GOOD });
    const { secret } = beginTwoStep(db, user.id, NOW);
    expect(getUser(db, user.id)!.two_step).toBe(0);
    expect((await login(db, from(GOOD), NOW, quick)).ok).toBe(true);
    expect(confirmTwoStep(db, user.id, "000000" === codeAt(secret, NOW) ? "111111" : "000000", NOW)).toBeNull();
    expect(getUser(db, user.id)!.two_step).toBe(0);
    const codes = confirmTwoStep(db, user.id, codeAt(secret, NOW), NOW)!;
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(getUser(db, user.id)!.two_step).toBe(1);
    expect(twoStepState(db, user.id)).toEqual({ on: true, since: NOW.toISOString(), codesLeft: 10 });
    // Not to be begun again over one that is on: that would be a way round it.
    expect(() => beginTwoStep(db, user.id, NOW)).toThrow(/already on/);
  });
  it("has to be finished within a quarter of an hour", async () => {
    const db = openAuthDb(":memory:");
    const user = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: GOOD });
    const { secret } = beginTwoStep(db, user.id, NOW);
    expect(confirmTwoStep(db, user.id, codeAt(secret, later(16 * 60)), later(16 * 60))).toBeNull();
    expect(confirmTwoStep(db, user.id, codeAt(secret, later(14 * 60)), later(14 * 60))).toHaveLength(10);
  });
  it("keeps the backup codes as hashes", async () => {
    const { db, codes } = await withTwoStep();
    const kept = JSON.stringify(db.prepare("select * from backup_codes").all());
    for (const code of codes) expect(kept).not.toContain(code.replaceAll("-", ""));
  });
});

describe("signing in with it", () => {
  it("asks for the code after a right password, and opens no session without it", async () => {
    const { db, secret } = await withTwoStep();
    expect(await login(db, from(GOOD), later(60), quick)).toEqual({ ok: false, reason: "code-needed" });
    expect(db.prepare("select count(*) as n from sessions").get()).toEqual({ n: 0 });
    expect((await login(db, from(GOOD, codeAt(secret, later(60))), later(60), quick)).ok).toBe(true);
    expect(failures(db)).toBe(0);
  });
  it("says nothing of it to someone without the password", async () => {
    const { db, secret } = await withTwoStep();
    expect(await login(db, from("not the password"), later(60), quick)).toEqual({ ok: false, reason: "invalid" });
    expect(await login(db, from("not the password", codeAt(secret, later(60))), later(60), quick)).toEqual({ ok: false, reason: "invalid" });
    // And the code was not used up by them.
    expect((await login(db, from(GOOD, codeAt(secret, later(60))), later(60), quick)).ok).toBe(true);
  });
  it("takes a code that is one step early or late, and none further off", async () => {
    const { db, secret } = await withTwoStep();
    expect(useCode(db, 1, codeAt(secret, later(300 - 60)), later(300))).toBeNull();
    expect(useCode(db, 1, codeAt(secret, later(300 + 60)), later(300))).toBeNull();
    expect(useCode(db, 1, codeAt(secret, later(300 - 30)), later(300))).toBe("app");
    expect(useCode(db, 1, codeAt(secret, later(300 + 30)), later(300))).toBe("app");
  });
  it("takes no code twice", async () => {
    const { db, secret } = await withTwoStep();
    const code = codeAt(secret, later(60));
    expect((await login(db, from(GOOD, code), later(60), quick)).ok).toBe(true);
    expect(await login(db, from(GOOD, code), later(62), quick)).toEqual({ ok: false, reason: "wrong-code" });
  });
  it("lets one of two sign-ins with the same code in, when they come together", async () => {
    const { db, secret } = await withTwoStep();
    const code = codeAt(secret, later(60));
    const both = await Promise.all([login(db, from(GOOD, code), later(60), quick), login(db, from(GOOD, code), later(60), quick)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });
  it("takes a backup code once, however it is typed", async () => {
    const { db, user, codes } = await withTwoStep();
    expect((await login(db, from(GOOD, ` ${codes[0]!.toUpperCase().replaceAll("-", " ")} `), later(60), quick)).ok).toBe(true);
    expect(await login(db, from(GOOD, codes[0]!), later(61), quick)).toEqual({ ok: false, reason: "wrong-code" });
    expect(twoStepState(db, user.id).codesLeft).toBe(9);
    expect(auditLog(db).some((row) => row.action === "sign-in" && row.detail.includes("backup code"))).toBe(true);
  });
  it("locks after wrong codes as after wrong passwords, and asking for the code clears nothing", async () => {
    const { db, secret } = await withTwoStep();
    const wrong = codeAt(secret, later(600)) === "123456" ? "654321" : "123456";
    for (let n = 1; n < LOGIN.lockAfter; n++) {
      expect(await login(db, from(GOOD, wrong), later(60 + n), quick)).toEqual({ ok: false, reason: "wrong-code" });
      expect(await login(db, from(GOOD), later(60 + n), quick)).toEqual({ ok: false, reason: "code-needed" });
      expect(failures(db)).toBe(n);
    }
    await login(db, from(GOOD, wrong), later(70), quick);
    expect(await login(db, from(GOOD, codeAt(secret, later(90))), later(90), quick)).toMatchObject({ ok: false, reason: "locked" });
  });
  it("does not lock out the person who only typed the password, after a lock has run out", async () => {
    const { db, secret } = await withTwoStep();
    for (let n = 0; n < LOGIN.lockAfter; n++) await login(db, from("not the password"), later(60 + n), quick);
    const after = later(60 + LOGIN.lockMinutes * 60 + 30);
    expect(await login(db, from(GOOD), after, quick)).toEqual({ ok: false, reason: "code-needed" });
    expect((await login(db, from(GOOD, codeAt(secret, after)), after, quick)).ok).toBe(true);
  });
  it("does not count the password step against the network", async () => {
    const { db } = await withTwoStep();
    for (let n = 0; n < LOGIN.perIp + 2; n++) expect(await login(db, from(GOOD), later(60 + n), quick)).toEqual({ ok: false, reason: "code-needed" });
  });
  it("asks one network for the code of one account only so often: each time costs the server a whole check of the password", async () => {
    const { db, secret } = await withTwoStep();
    const mine = config.accounts.signIn.codeAsksMost;
    for (let n = 0; n < mine; n++) expect(await login(db, from(GOOD), later(60 + n), quick)).toEqual({ ok: false, reason: "code-needed" });
    expect(await login(db, from(GOOD), later(60 + mine), quick)).toMatchObject({ ok: false, reason: "rate-limited" });
    // Its owner, somewhere else, is not kept out by it, and nobody is locked.
    expect((await login(db, { ...from(GOOD, codeAt(secret, later(61 + mine))), ip: "198.51.100.7" }, later(61 + mine), quick)).ok).toBe(true);
    // An address that only begins with the same digits is another one; a customer's many IPv6 networks are one.
    expect(await login(db, { ...from(GOOD), ip: "192.0.2.10" }, later(61 + mine), quick)).toEqual({ ok: false, reason: "code-needed" });
    for (let n = 0; n < mine; n++) await login(db, { ...from(GOOD), ip: `2001:db8:1:${n.toString(16)}::5` }, later(62 + mine), quick);
    expect(await login(db, { ...from(GOOD), ip: "2001:db8:1:ffff::5" }, later(62 + mine), quick)).toMatchObject({ ok: false, reason: "rate-limited" });
    const after = later(62 + mine + LOGIN.windowMinutes * 60);
    expect(await login(db, from(GOOD), after, quick)).toEqual({ ok: false, reason: "code-needed" });
  });
});

describe("new codes, and taking it off somebody", () => {
  it("new backup codes end the old ones", async () => {
    const { db, user, codes } = await withTwoStep();
    const fresh = newBackupCodes(db, user.id);
    expect(useCode(db, user.id, codes[0]!, later(60))).toBeNull();
    expect(useCode(db, user.id, fresh[0]!, later(60))).toBe("backup");
  });
  it("takes the secret and the codes away, and the password alone signs in, to set it up again", async () => {
    const { db, user } = await withTwoStep();
    expect(endTwoStep(db, user.id)).toBe(true);
    expect(endTwoStep(db, user.id)).toBe(false);
    expect(db.prepare("select (select count(*) from two_step) + (select count(*) from backup_codes) as n").get()).toEqual({ n: 0 });
    expect((await login(db, from(GOOD), later(60), quick)).ok).toBe(true);
  });
  it("turned off while a sign-in was being checked, no code is asked for", async () => {
    const { db, user } = await withTwoStep();
    const signing = login(db, from(GOOD), later(60), quick);
    endTwoStep(db, user.id);
    expect((await signing).ok).toBe(true);
  });
  it("a right password without a code is written down, once in a while: its owner may not know that it is known", async () => {
    const { db, secret } = await withTwoStep();
    const asked = () => auditLog(db).filter((row) => row.action === "sign-in.code-asked");
    for (let n = 0; n < 3; n++) expect((await login(db, from(GOOD), later(60 + n), quick)).ok).toBe(false);
    expect(asked()).toHaveLength(1);
    expect(asked()[0]).toMatchObject({ actor: "ada@example.org", ip: "192.0.2.1" });
    await login(db, { ...from(GOOD), ip: "192.0.2.9" }, later(70), quick);
    expect(asked()).toHaveLength(2);
    await login(db, from("not it"), later(80), quick);
    expect(asked()).toHaveLength(2);
    // One IPv6 customer has more addresses than the log has room: its network counts once.
    for (const last of ["1", "2", "3"]) await login(db, { ...from(GOOD), ip: `2001:db8:1:2::${last}` }, later(81), quick);
    expect(asked()).toHaveLength(3);
    expect(secret).toBeTruthy();
  });
});

describe("who must use it", () => {
  it("is everyone, in every role, until they have set it up, and no setting changes that", async () => {
    const db = openAuthDb(":memory:");
    for (const role of ROLES) {
      const { id } = await createUser(db, { email: `${role}@example.org`, name: role, role, password: GOOD });
      expect(mustSetUpTwoStep(getUser(db, id)!), role).toBe(true);
      confirmTwoStep(db, id, codeAt(beginTwoStep(db, id).secret, new Date()));
      expect(mustSetUpTwoStep(getUser(db, id)!), role).toBe(false);
      endTwoStep(db, id);
      expect(mustSetUpTwoStep(getUser(db, id)!), role).toBe(true);
    }
    // What an earlier version kept there is gone, and writing it again does nothing.
    db.prepare("insert into settings (key, value) values ('two-step-required', 'nobody')").run();
    expect(mustSetUpTwoStep(getUser(db, 1)!)).toBe(true);
  });
  it("an update takes the old setting away, and gives the accounts there are three days", async () => {
    const all = loadMigrations(new URL("../migrations-auth/", import.meta.url).pathname);
    const old = openDb(":memory:", { migrations: all.filter((m) => !/two_step_for_all/.test(m.name)) });
    old.prepare("insert into settings (key, value) values ('two-step-required', 'nobody')").run();
    old.prepare("insert into users (email, name, role, password_hash, password_changed_at, created_at) values ('a@example.org', 'A', 'viewer', 'x', '2026-01-01', '2026-01-01')").run();
    old.exec(all.find((m) => /two_step_for_all/.test(m.name))!.sql);
    expect(old.prepare("select count(*) as n from settings").get()).toEqual({ n: 0 });
    const { by } = old.prepare("select two_step_by as by from users").get() as { by: string };
    expect(by).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/); // compared as text with the times the app writes
    expect(Math.abs(Date.parse(by) - Date.now() - 72 * 3_600_000)).toBeLessThan(60_000);
  });
});

describe("the time there is to set it up", () => {
  const { setupHours } = config.accounts.twoStep;
  const hours = (n: number) => new Date(Date.now() + n * 3_600_000);
  const person = async () => {
    const db = openAuthDb(":memory:");
    return { db, user: await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "viewer", password: GOOD }) };
  };
  it("ends: the password alone then opens nothing, not even the page to set it up", async () => {
    const { db, user } = await person();
    expect((await login(db, from(GOOD), hours(setupHours - 1), quick)).ok).toBe(true);
    const late = hours(setupHours + 1);
    expect(await login(db, from(GOOD), late, quick)).toEqual({ ok: false, reason: "setup-over" });
    // Said only to whoever knows the password.
    expect(await login(db, from("not the password"), late, quick)).toEqual({ ok: false, reason: "invalid" });
    expect(auditLog(db).some((row) => row.action === "sign-in.failed" && row.detail.includes("the time to set up two-step sign-in is over"))).toBe(true);
    // Nor does a session that was opened in time outlast it.
    const open = createSession(db, user.id, {}, hours(setupHours - 1));
    const session = sessionFor(db, open.token, hours(setupHours - 0.5))!;
    expect(session.user.id).toBe(user.id);
    expect(sessionAlive(db, session, late)).toBeNull();
    expect(sessionFor(db, open.token, late)).toBeNull();
  });
  it("does not end for whoever has set it up", async () => {
    const { db, user } = await person();
    const { secret } = beginTwoStep(db, user.id);
    confirmTwoStep(db, user.id, codeAt(secret, new Date()));
    const year = hours(365 * 24);
    expect(setupOver(getUser(db, user.id)!, year)).toBe(false);
    expect((await login(db, from(GOOD, codeAt(secret, year)), year, quick)).ok).toBe(true);
  });
  it("begins again with a superadmin's link, and when it is taken off somebody who lost the phone", async () => {
    const { db, user } = await person();
    const boss = await createUser(db, { email: "boss@example.org", name: "Bo", role: "superadmin", password: GOOD });
    const late = hours(setupHours + 24);
    const NEXT = "copper willow sextant 64 plume";
    await resetPassword(db, resetLink(db, { userId: user.id, by: boss.id }, late).token, NEXT, late);
    expect((await login(db, from(NEXT), late, quick)).ok).toBe(true);
    confirmTwoStep(db, user.id, codeAt(beginTwoStep(db, user.id, late).secret, late), late);
    const year = hours(365 * 24);
    endTwoStep(db, user.id, year);
    expect((await login(db, from(NEXT), year, quick)).ok).toBe(true);
    // Its owner changing the password gives no more time: that would need no more than the password.
    const before = getUser(db, user.id)!.two_step_by;
    await setPassword(db, user.id, GOOD);
    expect(getUser(db, user.id)!.two_step_by).toBe(before);
  });
  it("begins on the day an invitation is accepted, not the day it was made", async () => {
    const { db } = await person();
    const boss = await createUser(db, { email: "boss@example.org", name: "Bo", role: "superadmin", password: GOOD });
    const { token } = invite(db, { email: "cy@example.org", role: "viewer", createdBy: boss.id });
    const day6 = hours(6 * 24);
    const cy = await acceptInvitation(db, token, { name: "Cy Marsh", password: "copper willow sextant 64 plume" }, day6);
    expect(Date.parse(cy.two_step_by!)).toBe(day6.getTime() + setupHours * 3_600_000);
  });
});

describe("another phone", () => {
  it("takes the place of the old one only when it has shown a code, and never leaves the account without", async () => {
    const { db, user, secret, codes } = await withTwoStep();
    const fresh = beginTwoStep(db, user.id, later(60), { anotherPhone: true }).secret;
    expect(getUser(db, user.id)!.two_step).toBe(1);
    // Until then the old one signs in, and the new one does not.
    expect(await login(db, from(GOOD, codeAt(fresh, later(60))), later(60), quick)).toEqual({ ok: false, reason: "wrong-code" });
    expect((await login(db, from(GOOD, codeAt(secret, later(61))), later(61), quick)).ok).toBe(true);
    expect(confirmTwoStep(db, user.id, codeAt(secret, later(120)), later(120))).toBeNull(); // the old phone's code does not confirm the new one
    const newCodes = confirmTwoStep(db, user.id, codeAt(fresh, later(120)), later(120))!;
    expect(newCodes).toHaveLength(10);
    expect(useCode(db, user.id, codeAt(secret, later(180)), later(180))).toBeNull();
    expect(useCode(db, user.id, codes[0]!, later(180))).toBeNull();
    expect(useCode(db, user.id, codeAt(fresh, later(120)), later(121))).toBeNull(); // used to confirm it
    expect(useCode(db, user.id, codeAt(fresh, later(180)), later(180))).toBe("app");
    expect(confirmTwoStep(db, user.id, codeAt(fresh, later(240)), later(240))).toBeNull(); // nothing is waiting any more
  });
  it("has to be finished within a quarter of an hour, and needs one to be there", async () => {
    const { db, user } = await withTwoStep();
    const fresh = beginTwoStep(db, user.id, later(0), { anotherPhone: true }).secret;
    expect(confirmTwoStep(db, user.id, codeAt(fresh, later(16 * 60)), later(16 * 60))).toBeNull();
    const other = await createUser(db, { email: "bo@example.org", name: "Bo Finch", role: "viewer", password: GOOD });
    expect(() => beginTwoStep(db, other.id, NOW, { anotherPhone: true })).toThrow(/not on/);
  });
});

describe("somebody who knows the password and never stops guessing codes", () => {
  const { wrongCodesMost, wrongCodesDays } = config.accounts.twoStep;
  /** One wrong code, whatever locks there are. */
  const guess = async (db: ReturnType<typeof openAuthDb>, at: Date) => {
    db.prepare("delete from login_state").run();
    db.prepare("delete from login_attempts").run();
    return login(db, from(GOOD, "no-such-code"), at, quick);
  };
  it("is stopped for good: the password no longer works, and superadmins are told", async () => {
    const { db, user, secret } = await withTwoStep();
    const session = createSession(db, user.id, {}, later(60));
    for (let n = 1; n < wrongCodesMost; n++) await guess(db, later(60 + n));
    expect((await login(db, from(GOOD, codeAt(secret, later(600))), later(600), quick)).ok).toBe(true); // one short of it, the owner still signs in
    expect(await guess(db, later(601))).toEqual({ ok: false, reason: "wrong-code" });
    db.prepare("delete from login_state").run();
    expect(await login(db, from(GOOD, codeAt(secret, later(700))), later(700), quick)).toEqual({ ok: false, reason: "invalid" });
    expect(notices(db)[0]!.message).toMatch(/ada@example\.org no longer works: 100 wrong codes/);
    expect(auditLog(db).some((row) => row.action === "account.password-ended")).toBe(true);
    // The owner, who is signed in, stays so; and a link gives them a password that works.
    expect(sessionFor(db, session.token, later(701))).not.toBeNull();
    const boss = await createUser(db, { email: "boss@example.org", name: "Bo", role: "superadmin", password: GOOD });
    const NEXT = "copper willow sextant 64 plume";
    await resetPassword(db, resetLink(db, { userId: user.id, by: boss.id }).token, NEXT);
    expect((await login(db, from(NEXT, codeAt(secret, later(800))), later(800), quick)).ok).toBe(true);
    expect(db.prepare("select count(*) as n from wrong_codes").get()).toEqual({ n: 0 });
  }, 60_000);
  it("is not somebody who mistypes now and then, nor somebody without the password", async () => {
    const { db, user } = await withTwoStep();
    const { id } = user;
    // Five a month, for three months: old ones are forgotten.
    for (let month = 0; month < 3; month++) for (let n = 0; n < 5; n++) await guess(db, later((month * (wrongCodesDays + 1) * 24 + n) * 3600));
    expect((db.prepare("select count(*) as n from wrong_codes where user_id = ?").get(id) as { n: number }).n).toBe(5);
    await login(db, from("not the password", "no-such-code"), later(100 * 86_400), quick);
    expect((db.prepare("select count(*) as n from wrong_codes where user_id = ?").get(id) as { n: number }).n).toBe(5);
  });
});
