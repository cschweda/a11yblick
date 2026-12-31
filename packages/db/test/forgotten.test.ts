import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { askEmailed, askReset, beginTwoStep, codeAt, confirmTwoStep, createSession, createUser, endTwoStep, linkEnd, login, openAuthDb, passwordAsks, resetFor, resetLink, resetPassword, sessionFor, updateUser } from "../src/auth.ts";

const NOW = new Date("2026-12-31T18:00:00Z");
const OLD = "violet-harbor-lamp-93";
const NEW = "copper-window-field-41";
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
async function setUp() {
  const db = openAuthDb(":memory:");
  const ada = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: OLD });
  const bo = await createUser(db, { email: "bo@example.org", name: "Bo Fern", role: "viewer", password: OLD });
  const { secret } = beginTwoStep(db, bo.id, NOW);
  confirmTwoStep(db, bo.id, codeAt(secret, NOW), NOW);
  return { db, ada, bo, secret };
}
const ask = (db: Awaited<ReturnType<typeof setUp>>["db"], email = "bo@example.org", now = NOW) => askReset(db, { email }, now);

describe("a link for a new password, asked for on the sign-in page", () => {
  it("goes to the account's own address, whatever was typed around it, and changes nothing by itself", async () => {
    const { db, bo } = await setUp();
    const session = createSession(db, bo.id, {}, NOW);
    expect(ask(db, "  BO@Example.org ")).toMatchObject({ userId: bo.id, email: "bo@example.org" });
    expect(sessionFor(db, session.token, NOW)?.user.id).toBe(bo.id);
    expect(await login(db, { email: "bo@example.org", password: OLD, ip: "203.0.113.9" }, NOW, { delay: false })).toMatchObject({ reason: "code-needed" });
  });

  it("asked for again and again by somebody else, leaves an owner who does nothing signed in and able to sign in", async () => {
    const { db, bo, secret } = await setUp();
    const session = createSession(db, bo.id, {}, NOW);
    for (let i = 0; i < 200; i++) ask(db, "bo@example.org", later(i / 10));
    const at = later(30);
    expect(sessionFor(db, session.token, at)?.user.id).toBe(bo.id);
    expect(await login(db, { email: "bo@example.org", password: OLD, code: codeAt(secret, at), ip: "203.0.113.9" }, at, { delay: false })).toMatchObject({ ok: true });
  });

  it("is made for nobody else: no account, two addresses in one, no second step, a shut account", async () => {
    const { db, bo } = await setUp();
    for (const email of ["", "nobody@example.org", "ada@example.org", "bo@example.org,eve@example.org", "bo@example.org\r\nBcc: eve@example.org", "bo@example.org' or 1=1 --", "%", "b\u00f6@example.org"]) expect(ask(db, email), email).toBeNull();
    updateUser(db, bo.id, { disabled: true });
    expect(ask(db)).toBeNull();
    expect((db.prepare("select count(*) as n from password_resets").get() as { n: number }).n).toBe(0);
  });

  it("opens nothing without the code from the phone, and works once", async () => {
    const { db, bo, secret } = await setUp();
    const { token } = ask(db)!;
    const session = createSession(db, bo.id, {}, NOW);
    await resetPassword(db, token, NEW, NOW);
    expect(sessionFor(db, session.token, NOW)).toBeNull();
    const at = later(5);
    expect(await login(db, { email: "bo@example.org", password: NEW, ip: "203.0.113.9" }, at, { delay: false })).toMatchObject({ ok: false, reason: "code-needed" });
    expect(await login(db, { email: "bo@example.org", password: NEW, code: codeAt(secret, at), ip: "203.0.113.9" }, at, { delay: false })).toMatchObject({ ok: true });
    await expect(resetPassword(db, token, OLD, NOW)).rejects.toThrow(/not valid/);
  });

  it("stops after its time, and when the account's second step is taken off or the account is shut", async () => {
    const { db, bo } = await setUp();
    const { token } = ask(db)!;
    expect(resetFor(db, token, later(config.accounts.forgotten.linkMinutes - 1))?.id).toBe(bo.id);
    expect(resetFor(db, token, later(config.accounts.forgotten.linkMinutes))).toBeNull();
    expect(linkEnd(db, "reset", token, later(config.accounts.forgotten.linkMinutes))?.why).toBe("expired");
    // A superadmin takes the second step off for a lost phone. The link in the mailbox must not become the only thing needed.
    endTwoStep(db, bo.id, NOW);
    expect(resetFor(db, token, NOW)).toBeNull();
    await expect(resetPassword(db, token, NEW, NOW)).rejects.toThrow(/not valid/);
  });

  it("is made a few times a day, and somebody else's asking ends neither the owner's link nor a superadmin's", async () => {
    const { db, ada, bo } = await setUp();
    const made = resetLink(db, { userId: bo.id, by: ada.id }, NOW).token;
    const links = Array.from({ length: 10 }, (_, i) => ask(db, "bo@example.org", later(i))).filter((l) => l !== null);
    expect(links).toHaveLength(config.accounts.forgotten.aDay);
    for (const token of [made, ...links.map((l) => l.token)]) expect(resetFor(db, token, later(10))?.id).toBe(bo.id);
    // The first one used ends all the others.
    await resetPassword(db, links[0]!.token, NEW, later(10));
    for (const token of [made, ...links.map((l) => l.token)]) expect(resetFor(db, token, later(10))).toBeNull();
    expect(ask(db, "bo@example.org", later(24 * 60 + 5))).not.toBeNull();
  });

  it("gives whoever reads the mailbox no new guesses at the code", async () => {
    const { db, ada, bo } = await setUp();
    const wrong = () => (db.prepare("select count(*) as n from wrong_codes where user_id = ?").get(bo.id) as { n: number }).n;
    await login(db, { email: "bo@example.org", password: OLD, code: "000000", ip: "203.0.113.9" }, NOW, { delay: false });
    const before = wrong();
    expect(before).toBeGreaterThan(0);
    db.prepare("insert into login_state (email, failures, locked_until, last_failure_at) values ('bo@example.org', 9, ?, ?) on conflict (email) do update set locked_until = excluded.locked_until").run(later(15).toISOString(), NOW.toISOString());
    await resetPassword(db, ask(db)!.token, NEW, NOW);
    expect(wrong()).toBe(before);
    // Nor is the lock ended: whoever reads the mailbox would otherwise guess on at once.
    expect(db.prepare("select locked_until from login_state where email = 'bo@example.org'").get()).toMatchObject({ locked_until: later(15).toISOString() });
    // At the limit the password ends, and from then on no link that was asked for works, neither an earlier one nor a new one.
    const earlier = ask(db)!.token;
    let ended = false;
    for (let day = 0; day < 10 && !ended; day++) {
      for (let n = 0; n < config.accounts.twoStep.wrongCodesMost && !ended; n++) {
        db.prepare("delete from login_state").run();
        db.prepare("delete from login_attempts").run();
        await login(db, { email: "bo@example.org", password: NEW, code: "000000", ip: "203.0.113.9" }, NOW, { delay: false });
        ended = (db.prepare("select password_ended_at as at from users where id = ?").get(bo.id) as { at: string | null }).at !== null;
      }
    }
    expect(ended).toBe(true);
    expect(wrong()).toBe(0);
    expect(resetFor(db, earlier, NOW)).toBeNull();
    await expect(resetPassword(db, earlier, OLD, NOW)).rejects.toThrow(/not valid/);
    expect(ask(db, "bo@example.org", later(3 * 24 * 60))).toBeNull();
    // A superadmin's link does: a person vouched for them.
    await resetPassword(db, resetLink(db, { userId: bo.id, by: ada.id }, NOW).token, OLD, NOW);
    expect(wrong()).toBe(0);
    expect(ask(db, "bo@example.org", later(3 * 24 * 60))).not.toBeNull();
  });

  it("is counted for the owner, each time, also when no email is sent, and never for an address without an account", async () => {
    const { db, ada, bo } = await setUp();
    for (let i = 0; i < 7; i++) {
      const link = ask(db, "bo@example.org", later(i));
      expect(link?.last ?? null).toBe(i < 2 ? false : i === 2 ? true : null);
      if (link) askEmailed(db, link.ask);
    }
    ask(db, "nobody@example.org");
    expect(passwordAsks(db, bo.id, later(10))).toMatchObject([{ first_at: later(0).toISOString(), last_at: later(6).toISOString(), times: 7, emails: 3 }]);
    expect(passwordAsks(db, ada.id, later(10))).toEqual([]);
    expect((db.prepare("select count(*) as n from password_asks").get() as { n: number }).n).toBe(1);
    // An account that gets no link is counted too; the next day is a row of its own, newest first.
    ask(db, "ada@example.org");
    expect(passwordAsks(db, ada.id, later(10))).toMatchObject([{ times: 1, emails: 0 }]);
    ask(db, "bo@example.org", later(25 * 60));
    expect(passwordAsks(db, bo.id, later(25 * 60)).map((a) => a.times)).toEqual([1, 7]);
    // Gone after its time.
    ask(db, "bo@example.org", later((config.accounts.forgotten.keptDays + 3) * 24 * 60));
    expect((db.prepare("select count(*) as n from password_asks").get() as { n: number }).n).toBe(1);
  });
});
