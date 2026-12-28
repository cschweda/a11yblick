import { describe, expect, it } from "vitest";
import { auditLog, beginTwoStep, codeAt, confirmTwoStep, createUser, endTwoStep, getUser, LOGIN, login, mustSetUpTwoStep, newBackupCodes, openAuthDb, setTwoStepRequired, twoStepRequired, twoStepState, updateUser, useCode } from "../src/auth.ts";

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
});

describe("new codes, and turning it off", () => {
  it("new backup codes end the old ones", async () => {
    const { db, user, codes } = await withTwoStep();
    const fresh = newBackupCodes(db, user.id);
    expect(useCode(db, user.id, codes[0]!, later(60))).toBeNull();
    expect(useCode(db, user.id, fresh[0]!, later(60))).toBe("backup");
  });
  it("off takes the secret and the codes away, and the password alone signs in", async () => {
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
  const person = async (db: ReturnType<typeof openAuthDb>, role: "superadmin" | "admin" | "editor" | "viewer") => (await createUser(db, { email: `${role}@example.org`, name: role, role, password: GOOD })).id;
  it("is superadmins and admins, unless a superadmin decides otherwise", async () => {
    const db = openAuthDb(":memory:");
    const ids = { superadmin: await person(db, "superadmin"), admin: await person(db, "admin"), editor: await person(db, "editor"), viewer: await person(db, "viewer") };
    const held = () => Object.entries(ids).filter(([, id]) => mustSetUpTwoStep(db, getUser(db, id)!)).map(([role]) => role);
    expect(twoStepRequired(db)).toBe("admins");
    expect(held()).toEqual(["superadmin", "admin"]);
    expect(setTwoStepRequired(db, "everyone")).toBe(true);
    expect(held()).toEqual(["superadmin", "admin", "editor", "viewer"]);
    expect(setTwoStepRequired(db, "everyone")).toBe(false); // no change, nothing to record
    setTwoStepRequired(db, "nobody");
    expect(held()).toEqual([]);
    expect(() => setTwoStepRequired(db, "some" as never)).toThrow();
  });
  it("is asked of the role somebody has now, and of nobody who has it on", async () => {
    const { db, user } = await withTwoStep();
    expect(mustSetUpTwoStep(db, getUser(db, user.id)!)).toBe(false);
    const id = await person(db, "editor");
    expect(mustSetUpTwoStep(db, getUser(db, id)!)).toBe(false);
    updateUser(db, id, { role: "admin" });
    expect(mustSetUpTwoStep(db, getUser(db, id)!)).toBe(true);
    endTwoStep(db, user.id);
    expect(mustSetUpTwoStep(db, getUser(db, user.id)!)).toBe(true);
  });
  it("is superadmins and admins when what was kept cannot be read", () => {
    const db = openAuthDb(":memory:");
    db.prepare("insert into settings (key, value) values ('two-step-required', 'garbage')").run();
    expect(twoStepRequired(db)).toBe("admins");
  });
});
