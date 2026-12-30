import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { audit, createUser, login, openAuthDb } from "../src/auth.ts";

// Whether a sign-in came from a network its account has not used lately: its owner is then sent an email (design §10.2).
const GOOD = "violet-harbor-lamp-93";
const quick = { delay: false };
const make = async () => {
  const db = openAuthDb(":memory:");
  const user = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "editor", password: GOOD });
  const from = async (ip: string, now = new Date(), password = GOOD) => {
    const r = await login(db, { email: "ada@example.org", password, ip }, now, quick);
    return r.ok ? r.newNetwork : r.reason;
  };
  return { db, user, from };
};

describe("a sign-in from a network the account has not used", () => {
  it("is new the first time and known the next", async () => {
    const { from } = await make();
    expect(await from("192.0.2.1")).toBe(true);
    expect(await from("192.0.2.1")).toBe(false);
    expect(await from("192.0.2.10")).toBe(true);
  });
  it("counts the addresses of one IPv6 network as one", async () => {
    const { from } = await make();
    expect(await from("2001:db8:1:2::1")).toBe(true);
    expect(await from("2001:db8:1:2:aaaa::9")).toBe(false);
    expect(await from("2001:db8:1:3::1")).toBe(true);
  });
  it("is not made known by a sign-in that failed", async () => {
    const { from } = await make();
    expect(await from("192.0.2.7", new Date(), "not the password at all")).toBe("invalid");
    expect(await from("192.0.2.7")).toBe(true);
  });
  it("is not made known by somebody else's sign-in", async () => {
    const { db, from } = await make();
    await createUser(db, { email: "bo@example.org", name: "Bo Reed", role: "editor", password: GOOD });
    expect((await login(db, { email: "bo@example.org", password: GOOD, ip: "192.0.2.1" }, new Date(), quick)).ok).toBe(true);
    expect(await from("192.0.2.1")).toBe(true);
  });
  it("is known where two-step sign-in was set up", async () => {
    const { db, user, from } = await make();
    audit(db, { userId: user.id, actor: user.email, action: "two-step.on", ip: "192.0.2.30" });
    expect(await from("192.0.2.30")).toBe(false);
  });
  it("is new again when it has not been used for long", async () => {
    const { db, from } = await make();
    await from("192.0.2.1");
    const usedDaysAgo = (n: number) => db.prepare("update audit_log set at = ? where action = 'sign-in'").run(new Date(Date.now() - n * 86_400_000).toISOString());
    usedDaysAgo(config.accounts.signIn.networkKnownDays - 1);
    expect(await from("192.0.2.1")).toBe(false);
    usedDaysAgo(config.accounts.signIn.networkKnownDays + 1);
    expect(await from("192.0.2.1")).toBe(true);
  });
});
