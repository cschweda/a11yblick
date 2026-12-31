import { describe, expect, it } from "vitest";
import {
  LOGIN,
  SESSION,
  acceptInvitation,
  auditLog,
  beginSetup,
  canEdit,
  canSee,
  visibleSites,
  completeSetup,
  createUser,
  endAllSessions,
  endSharedReport,
  forgetSite,
  hashPassword,
  invitationFor,
  linkEnd,
  invite,
  login,
  networkOf,
  checksNow,
  openAuthDb,
  passwordProblems,
  publicSettings,
  setPublicSettings,
  unlock,
  reconcileSites,
  sessionFor,
  sharedReportFor,
  sharedReports,
  shareReport,
  setPassword,
  setupState,
  setupTokenValid,
  updateUser,
  verifyPassword,
  beginTwoStep,
  codeAt,
  confirmTwoStep,
} from "../src/auth.ts";

const GOOD = "violet-harbor-lamp-93";
const fresh = () => openAuthDb(":memory:");
const admin = (db: ReturnType<typeof fresh>) => createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: GOOD });
const quick = { delay: false };

describe("passwords", () => {
  it("hashes with Argon2id and verifies", async () => {
    const hash = await hashPassword(GOOD);
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(GOOD, hash)).toBe(true);
    expect(await verifyPassword(GOOD + "x", hash)).toBe(false);
    expect(await verifyPassword(GOOD, "not a hash")).toBe(false);
    expect(await hashPassword(GOOD)).not.toBe(hash);
  });

  it("refuses short, common, patterned and self-named passwords", () => {
    expect(passwordProblems("short")).toHaveLength(1);
    expect(passwordProblems("q1w2e3r4t5y6")[0]).toMatch(/breaches/);
    expect(passwordProblems("Q1W2E3R4T5Y6")[0]).toMatch(/breaches/);
    expect(passwordProblems("abcabcabcabc").join(" ")).toMatch(/pattern/);
    expect(passwordProblems("aaaaaaaaaaaaaa").length).toBeGreaterThan(0);
    expect(passwordProblems("abcdefghijklmnop").join(" ")).toMatch(/run/);
    expect(passwordProblems("adaquill-2026-ok", { email: "adaquill@example.org" }).join(" ")).toMatch(/your name/);
    expect(passwordProblems(GOOD, { email: "ada@example.org", name: "Ada Quill" })).toEqual([]);
  });
});

describe("first-run setup", () => {
  it("makes the first admin once, with the token only", async () => {
    const db = fresh();
    expect(setupState(db)).toBe("pending");
    const token = beginSetup(db)!;
    expect(setupTokenValid(db, "wrong")).toBe(false);
    expect(setupTokenValid(db, token)).toBe(true);
    await expect(completeSetup(db, "wrong", { email: "x@example.org", name: "X", password: GOOD })).rejects.toThrow(/not valid/);
    // A refused password does not burn the link.
    await expect(completeSetup(db, token, { email: "ada@example.org", name: "Ada", password: "short" })).rejects.toThrow(/at least 12/);
    const user = await completeSetup(db, token, { email: "ada@example.org", name: "Ada", password: GOOD });
    expect(user.role).toBe("superadmin");
    expect(setupState(db)).toBe("done");
    expect(setupTokenValid(db, token)).toBe(false);
    await expect(completeSetup(db, token, { email: "eve@example.org", name: "Eve", password: GOOD })).rejects.toThrow();
    expect(beginSetup(db)).toBeNull();
  });

  it("expires after 60 minutes; a new link replaces the old", () => {
    const db = fresh();
    const start = new Date("2026-12-01T10:00:00Z");
    const first = beginSetup(db, start)!;
    expect(setupTokenValid(db, first, new Date("2026-12-01T10:59:00Z"))).toBe(true);
    expect(setupTokenValid(db, first, new Date("2026-12-01T11:00:01Z"))).toBe(false);
    const second = beginSetup(db, start)!;
    expect(setupTokenValid(db, first, start)).toBe(false);
    expect(setupTokenValid(db, second, start)).toBe(true);
  });
});

describe("signing in", () => {
  it("gives a session whose token is stored only as a hash", async () => {
    const db = fresh();
    await admin(db);
    const result = await login(db, { email: "ADA@example.org", password: GOOD, ip: "203.0.113.5" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const stored = db.prepare("select token_hash from sessions").get() as { token_hash: string };
    expect(stored.token_hash).not.toBe(result.token);
    expect(stored.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionFor(db, result.token)!.user.email).toBe("ada@example.org");
    expect(sessionFor(db, "nonsense")).toBeNull();
  });

  it("answers the same for a wrong password and an unknown address", async () => {
    const db = fresh();
    await admin(db);
    expect(await login(db, { email: "ada@example.org", password: "wrong-password-1", ip: "1.1.1.1" }, new Date(), quick)).toEqual({ ok: false, reason: "invalid" });
    expect(await login(db, { email: "nobody@example.org", password: "wrong-password-1", ip: "1.1.1.1" }, new Date(), quick)).toEqual({ ok: false, reason: "invalid" });
  });

  it("locks an account after failures in a row, tells admins, and unlocks in time", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    for (let i = 0; i < LOGIN.lockAfter; i++) await login(db, { email: "ada@example.org", password: "wrong-password-1", ip: `10.0.0.${i}` }, at, quick);
    const locked = await login(db, { email: "ada@example.org", password: GOOD, ip: "10.0.1.1" }, at, quick);
    expect(locked).toMatchObject({ ok: false, reason: "locked" });
    expect((db.prepare("select count(*) as n from notices where kind = 'lockout'").get() as { n: number }).n).toBe(1);
    expect(auditLog(db).map((r) => r.action)).toContain("account.locked");
    const later = new Date(at.getTime() + (LOGIN.lockMinutes + 1) * 60_000);
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "10.0.1.1" }, later, quick)).ok).toBe(true);
  });

  it("never locks for longer than the limit, and an admin can lift a lock", async () => {
    const db = fresh();
    const user = await admin(db);
    let at = new Date("2026-12-01T10:00:00Z");
    // Someone who only knows the address keeps guessing, each time a lock runs out.
    for (let i = 0; i < LOGIN.lockAfter + 12; i++) {
      await login(db, { email: "ada@example.org", password: "wrong-password-1", ip: `10.0.${i}.1` }, at, quick);
      const state = db.prepare("select locked_until from login_state where email = ?").get("ada@example.org") as { locked_until: string | null };
      if (state.locked_until) {
        expect(new Date(state.locked_until).getTime() - at.getTime()).toBeLessThanOrEqual(LOGIN.lockMaxMinutes * 60_000);
        at = new Date(new Date(state.locked_until).getTime() + 1000);
      }
    }
    await login(db, { email: "ada@example.org", password: "wrong-password-1", ip: "10.9.9.9" }, at, quick);
    expect(await login(db, { email: "ada@example.org", password: GOOD, ip: "10.0.1.1" }, at, quick)).toMatchObject({ ok: false, reason: "locked" });
    expect(unlock(db, user.id)).toBe(true);
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "10.0.1.1" }, at, quick)).ok).toBe(true);
    expect(unlock(db, user.id)).toBe(false);
  });

  it("a flood of refused sign-ins does not flood the audit log", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    for (let i = 0; i < LOGIN.perIp + 200; i++) await login(db, { email: `${"x".repeat(200)}${i}@example.org`, password: "wrong-password-1", ip: "198.51.100.7" }, at, quick);
    const rows = auditLog(db, { limit: 1000 }).filter((r) => r.action === "sign-in.rate-limited");
    expect(rows).toHaveLength(1);
    // And the same for attempts made while an account is locked.
    for (let i = 0; i < LOGIN.lockAfter + 50; i++) await login(db, { email: "ada@example.org", password: "wrong-password-1", ip: `10.1.${i}.1` }, at, quick);
    expect(auditLog(db, { limit: 1000 }).filter((r) => r.action === "sign-in.locked")).toHaveLength(1);
  });

  it("limits one address across many accounts", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    for (let i = 0; i < LOGIN.perIp; i++) await login(db, { email: `guess${i}@example.org`, password: "wrong-password-1", ip: "198.51.100.7" }, at, quick);
    expect(await login(db, { email: "ada@example.org", password: GOOD, ip: "198.51.100.7" }, at, quick)).toMatchObject({ ok: false, reason: "rate-limited" });
    // Another address is not affected, and the first is let back in later.
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "198.51.100.8" }, at, quick)).ok).toBe(true);
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "198.51.100.7" }, new Date(at.getTime() + (LOGIN.windowMinutes + 1) * 60_000), quick)).ok).toBe(true);
  });
});

describe("the network an address belongs to", () => {
  it("is the address itself for IPv4, and the /64 for IPv6, however it is written", () => {
    expect(networkOf("198.51.100.7")).toBe("198.51.100.7");
    expect(networkOf("::ffff:198.51.100.7")).toBe("198.51.100.7");
    expect(networkOf("unknown")).toBe("unknown");
    for (const same of ["2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff", "2001:0DB8:0001:0002::", "2001:db8:1:2::9%en0", "2001:db8:1:2::192.0.2.1"]) expect(networkOf(same), same).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:db8:1:3::1")).toBe("2001:db8:1:3::/64");
    expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(networkOf("::1")).toBe("0:0:0:0::/64");
  });

  it("is what the sign-in limit counts", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    for (let i = 0; i < LOGIN.perIp; i++) await login(db, { email: `guess${i}@example.org`, password: "wrong-password-1", ip: `2001:db8:1:2::${i.toString(16)}` }, at, quick);
    expect(await login(db, { email: "ada@example.org", password: GOOD, ip: "2001:db8:1:2:aaaa::1" }, at, quick)).toMatchObject({ ok: false, reason: "rate-limited" });
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "2001:db8:1:3::1" }, at, quick)).ok).toBe(true);
  });
});

describe("many sign-ins at once (security audit 3, finding 4)", () => {
  it("counts a /48, which one customer may hold, as well as each /64 in it", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    for (let i = 0; i < LOGIN.perWideNetwork; i++) await login(db, { email: `guess${i}@example.org`, password: "wrong-password-1", ip: `2001:db8:1:${(i + 1).toString(16)}::1` }, at, quick);
    expect(await login(db, { email: "ada@example.org", password: GOOD, ip: "2001:db8:1:ffff::1" }, at, quick)).toMatchObject({ ok: false, reason: "rate-limited" });
    // The next /48, and one whose text merely starts the same way.
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "2001:db8:2:1::1" }, at, quick)).ok).toBe(true);
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "2001:db8:1a:1::1" }, at, quick)).ok).toBe(true);
  });

  it("checks only so many passwords at once; one turned away is not counted as a failure", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    const flood = await Promise.all(Array.from({ length: LOGIN.checksAtOnce + 20 }, (_, i) => login(db, { email: `guess${i}@example.org`, password: "wrong-password-1", ip: `10.2.${i}.1` }, at, quick)));
    const reasons = flood.map((r) => (r.ok ? "ok" : r.reason));
    expect(reasons.filter((r) => r === "invalid")).toHaveLength(LOGIN.checksAtOnce);
    expect(reasons.filter((r) => r === "busy")).toHaveLength(20);
    expect((db.prepare("select count(*) as n from login_attempts").get() as { n: number }).n).toBe(LOGIN.checksAtOnce);
    expect((await login(db, { email: "ada@example.org", password: GOOD, ip: "10.3.0.1" }, at, quick)).ok).toBe(true);
  });

  it("keeps to that number when sign-ins that were made to wait all come back at once", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    const people = Array.from({ length: LOGIN.checksAtOnce + 28 }, (_, i) => ({ email: `guess${i}@example.org`, password: "wrong-password-1", ip: `10.4.${i}.1` }));
    // One failure each, a few at a time, so that the next answer to every one of them is slowed.
    for (let i = 0; i < people.length; i += 20) await Promise.all(people.slice(i, i + 20).map((p) => login(db, p, at, quick)));
    const slowed = Promise.all(people.map((p) => login(db, p, at)));
    await new Promise((resolve) => setTimeout(resolve, LOGIN.delayStepMs - 100));
    let most = 0;
    const watch = setInterval(() => (most = Math.max(most, checksNow())), 1);
    const reasons = (await slowed).map((r) => (r.ok ? "ok" : r.reason));
    clearInterval(watch);
    // All were let in before the wait, so all are answered; never too many at once.
    expect(reasons).toEqual(people.map(() => "invalid"));
    expect(most).toBe(LOGIN.checksAtOnce);
    expect(checksNow()).toBe(0);
  }, 30_000);
});

describe("the public summary's settings", () => {
  it("are off until set, keep only whole site ids, and say what changed", () => {
    const db = fresh();
    expect(publicSettings(db)).toEqual({ enabled: false, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [], filesUnnamed: [], proofPages: [] });
    expect(setPublicSettings(db, { enabled: true, owner: " Example Agency ", contactName: "Ada", contactEmail: "ada@example.org", siteIds: [3, 1, 3, 0, 2.5] })).toEqual(["enabled", "owner", "contactName", "contactEmail", "site 1 shown", "site 3 shown"]);
    expect(publicSettings(db)).toEqual({ enabled: true, owner: "Example Agency", contactName: "Ada", contactEmail: "ada@example.org", allSites: false, siteIds: [1, 3], filesUnnamed: [], proofPages: [] });
    expect(setPublicSettings(db, { allSites: true })).toEqual(["allSites"]);
    expect(publicSettings(db).allSites).toBe(true);
    setPublicSettings(db, { allSites: false });
    expect(setPublicSettings(db, { siteIds: [3] })).toEqual(["site 1 hidden"]);
    expect(setPublicSettings(db, {})).toEqual([]);
  });

  it("take an address and nothing that would write the reader's message for them", () => {
    const db = fresh();
    for (const bad of ["not an address", "a@b.c?subject=Pay&body=now", "a@b", "a b@example.org", "a@example.org\nbcc:x@example.org"]) expect(() => setPublicSettings(db, { contactEmail: bad }), bad).toThrow(/does not look like an address/);
    expect(setPublicSettings(db, { contactEmail: "first.last+tag@mail.example.org" })).toEqual(["contactEmail"]);
  });

  it("drop a site that has been deleted, so a new site with its number is not public", () => {
    const db = fresh();
    setPublicSettings(db, { enabled: true, siteIds: [4, 5], filesUnnamed: [4, 6] });
    forgetSite(db, 4);
    expect(publicSettings(db).filesUnnamed).toEqual([6]);
    expect(publicSettings(db).siteIds).toEqual([5]);
    expect(reconcileSites(db, [])).toContain(5);
    expect(publicSettings(db).siteIds).toEqual([]);
    expect(publicSettings(db).filesUnnamed).toEqual([]);
  });
});

describe("sessions", () => {
  it("end when idle, at their absolute lifetime, on a password change, and on sign out everywhere", async () => {
    const db = fresh();
    const user = await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    const signIn = async (when = at) => {
      const r = await login(db, { email: user.email, password: GOOD, ip: "1.1.1.1" }, when, quick);
      if (!r.ok) throw new Error("no session");
      return r.token;
    };
    const idle = await signIn();
    expect(sessionFor(db, idle, new Date(at.getTime() + (SESSION.idleMinutes - 1) * 60_000))).not.toBeNull();
    const fresh2 = await signIn();
    expect(sessionFor(db, fresh2, new Date(at.getTime() + (SESSION.idleMinutes + 1) * 60_000))).toBeNull();

    // Kept alive by use, it still ends at the absolute limit.
    const busy = await signIn();
    let now = at;
    while (now.getTime() < at.getTime() + SESSION.absoluteDays * 86_400_000 - 3_600_000) {
      now = new Date(now.getTime() + 4 * 3_600_000);
      if (now.getTime() < at.getTime() + SESSION.absoluteDays * 86_400_000) expect(sessionFor(db, busy, now)).not.toBeNull();
    }
    expect(sessionFor(db, busy, new Date(at.getTime() + SESSION.absoluteDays * 86_400_000 + 1000))).toBeNull();

    const a = await signIn();
    const b = await signIn();
    const keep = sessionFor(db, a, at)!;
    expect(endAllSessions(db, user.id, { except: keep.id })).toBeGreaterThan(0);
    expect(sessionFor(db, a, at)).not.toBeNull();
    expect(sessionFor(db, b, at)).toBeNull();
    await setPassword(db, user.id, "another-good-phrase-41");
    expect(sessionFor(db, a, at)).toBeNull();
  });

  it("end when the user is disabled", async () => {
    const db = fresh();
    await admin(db);
    const bo = await createUser(db, { email: "bo@example.org", name: "Bo", role: "viewer", password: GOOD });
    const r = await login(db, { email: bo.email, password: GOOD, ip: "1.1.1.1" });
    if (!r.ok) throw new Error("no session");
    updateUser(db, bo.id, { disabled: true });
    expect(sessionFor(db, r.token)).toBeNull();
    expect((await login(db, { email: bo.email, password: GOOD, ip: "1.1.1.1" }, new Date(), quick)).ok).toBe(false);
  });
});

describe("roles and site access", () => {
  it("admins see and change every site; editors only theirs; auditors see every site and change none", async () => {
    const db = fresh();
    const ada = await admin(db);
    const ed = await createUser(db, { email: "ed@example.org", name: "Ed", role: "editor", password: GOOD, siteIds: [1] });
    const vi = await createUser(db, { email: "vi@example.org", name: "Vi", role: "viewer", password: GOOD, siteIds: [1] });
    expect([canSee(db, ada, 2), canEdit(db, ada, 2)]).toEqual([true, true]);
    expect([canSee(db, ed, 1), canEdit(db, ed, 1), canSee(db, ed, 2), canEdit(db, ed, 2)]).toEqual([true, true, false, false]);
    expect([canSee(db, vi, 1), canEdit(db, vi, 1), canSee(db, vi, 2), canEdit(db, vi, 2), visibleSites(db, vi)]).toEqual([true, false, true, false, null]);
    expect(visibleSites(db, ed)).toEqual([1]);
  });

  it("never leaves the instance without an admin", async () => {
    const db = fresh();
    const ada = await admin(db);
    expect(ada.time_zone).toBeNull();
    expect(updateUser(db, ada.id, { timeZone: "America/New_York" }).time_zone).toBe("America/New_York");
    expect(() => updateUser(db, ada.id, { timeZone: "Mars/Olympus" })).toThrow(/not a time zone/);
    expect(updateUser(db, ada.id, { timeZone: null }).time_zone).toBeNull();
    expect(() => updateUser(db, ada.id, { role: "viewer" })).toThrow(/only superadmin/);
    expect(() => updateUser(db, ada.id, { disabled: true })).toThrow(/only superadmin/);
    const bea = await createUser(db, { email: "bea@example.org", name: "Bea", role: "superadmin", password: GOOD });
    expect(updateUser(db, ada.id, { role: "viewer" }).role).toBe("viewer");
    expect(() => updateUser(db, bea.id, { disabled: true })).toThrow(/only superadmin/);
  });
});

describe("invitations", () => {
  it("work once, for the invited address and role, and expire", async () => {
    const db = fresh();
    const ada = await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    const { token } = invite(db, { email: "New@Example.org", role: "editor", siteIds: [3], createdBy: ada.id }, at);
    expect((db.prepare("select token_hash from invitations").get() as { token_hash: string }).token_hash).not.toBe(token);
    expect(invitationFor(db, token, at)!.email).toBe("new@example.org");
    await expect(acceptInvitation(db, token, { name: "Nia", password: "short" }, at)).rejects.toThrow(/at least 12/);
    const user = await acceptInvitation(db, token, { name: "Nia", password: GOOD }, at);
    expect(user).toMatchObject({ email: "new@example.org", role: "editor" });
    expect(canEdit(db, user, 3)).toBe(true);
    await expect(acceptInvitation(db, token, { name: "Again", password: GOOD }, at)).rejects.toThrow(/not valid/);

    const late = invite(db, { email: "late@example.org", role: "viewer", createdBy: ada.id }, at);
    expect(invitationFor(db, late.token, new Date(at.getTime() + 8 * 86_400_000))).toBeNull();
    // A second invitation to the same address replaces the first.
    const again = invite(db, { email: "late@example.org", role: "viewer", createdBy: ada.id }, at);
    expect(invitationFor(db, late.token, at)).toBeNull();
    // Whoever holds a link that has ended is told why; for a made-up one there is nothing to tell.
    expect(linkEnd(db, "invitation", token, at)?.why).toBe("used");
    expect(linkEnd(db, "invitation", late.token, at)?.why).toBe("ended");
    expect(linkEnd(db, "invitation", again.token, new Date(at.getTime() + 8 * 86_400_000))?.why).toBe("expired");
    expect(linkEnd(db, "invitation", "made-up", at)).toBeNull();
    expect(invitationFor(db, again.token, at)).not.toBeNull();
    expect(() => invite(db, { email: "ada@example.org", role: "viewer", createdBy: ada.id })).toThrow(/already an account/);
  });
});

describe("an end to access", () => {
  const at = new Date("2026-12-01T10:00:00Z");
  const later = (days: number) => new Date(at.getTime() + days * 86_400_000);
  const join = async (db: ReturnType<typeof fresh>, by: number, role: "editor" | "viewer" | "admin", accessDays?: number | null) => {
    const { token } = invite(db, { email: `${role}@example.org`, role, createdBy: by, ...(accessDays === undefined ? {} : { accessDays }) }, at);
    return acceptInvitation(db, token, { name: "Nia", password: GOOD }, at);
  };

  it("is 30 days for an editor or an auditor unless said otherwise, and never for an admin", async () => {
    for (const [role, days, until] of [["editor", undefined, later(30)], ["viewer", 3, later(3)], ["viewer", null, null], ["admin", 5, null]] as const) {
      const db = fresh();
      const ada = await admin(db);
      expect((await join(db, ada.id, role, days)).access_until, `${role} ${days}`).toBe(until?.toISOString() ?? null);
      for (const wrong of [2, 366, 3.5, Number.NaN]) expect(() => invite(db, { email: "x@example.org", role: "viewer", createdBy: ada.id, accessDays: wrong }, at)).toThrow(/between 3 and 365/);
    }
  });

  it("shuts the open session and the sign-in at that moment, says so only after the right password, and can be renewed", async () => {
    const db = fresh();
    const ada = await admin(db);
    const nia = await join(db, ada.id, "viewer", 3);
    const { secret } = beginTwoStep(db, nia.id, at);
    confirmTwoStep(db, nia.id, codeAt(secret, at), at);
    const near = new Date(later(3).getTime() - 60_000);
    const open = await login(db, { email: nia.email, password: GOOD, code: codeAt(secret, near), ip: "1.1.1.1" }, near, quick);
    if (!open.ok) throw new Error(open.reason);
    expect(sessionFor(db, open.token, near)).not.toBeNull();
    expect(sessionFor(db, open.token, later(3))).toBeNull();
    expect(await login(db, { email: nia.email, password: GOOD, ip: "1.1.1.1" }, later(3), quick)).toEqual({ ok: false, reason: "ended" });
    expect(await login(db, { email: nia.email, password: "not-the-password-1", ip: "1.1.1.1" }, later(3), quick)).toEqual({ ok: false, reason: "invalid" });
    updateUser(db, nia.id, { accessDays: 10 }, later(3));
    expect((await login(db, { email: nia.email, password: GOOD, code: codeAt(secret, later(12)), ip: "1.1.1.1" }, later(12), quick)).ok).toBe(true);
  });

  it("goes when the person becomes an admin, and comes when an admin becomes an editor", async () => {
    const db = fresh();
    const ada = await admin(db);
    const nia = await join(db, ada.id, "editor");
    expect(updateUser(db, nia.id, { role: "viewer" }, later(5)).access_until).toBe(later(30).toISOString());
    expect(updateUser(db, nia.id, { role: "admin" }, later(5)).access_until).toBeNull();
    expect(updateUser(db, nia.id, { role: "editor" }, later(6)).access_until).toBe(later(36).toISOString());
  });

  it("lets an admin invite editors and auditors alone, and only while they are an admin", async () => {
    const db = fresh();
    const ada = await admin(db);
    const max = await createUser(db, { email: "max@example.org", name: "Max", role: "admin", password: GOOD });
    for (const role of ["admin", "superadmin"] as const) expect(() => invite(db, { email: "x@example.org", role, createdBy: max.id }, at)).toThrow(/Only a superadmin/);
    // Nor may an admin end a superadmin's invitation by making another for the same address.
    invite(db, { email: "boss@example.org", role: "admin", createdBy: ada.id }, at);
    expect(() => invite(db, { email: "boss@example.org", role: "viewer", createdBy: max.id }, at)).toThrow(/already invited/);
    const { token } = invite(db, { email: "y@example.org", role: "viewer", createdBy: max.id }, at);
    expect(invitationFor(db, token, at)).not.toBeNull();
    updateUser(db, max.id, { role: "editor" });
    expect(invitationFor(db, token, at)).toBeNull();
  });
});

describe("after review", () => {
  it("counts sign-ins that arrive together one after another: the lock cannot be outrun", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => login(db, { email: "ada@example.org", password: i === 29 ? GOOD : `wrong-password-${i}`, ip: `10.1.0.${i}` }, at, quick)));
    const reasons = results.map((r) => (r.ok ? "ok" : r.reason));
    // Only the first few were checked at all; the right password, arriving last, was not.
    expect(reasons.filter((r) => r === "invalid")).toHaveLength(LOGIN.lockAfter - 1 + 1);
    expect(reasons.filter((r) => r === "locked")).toHaveLength(30 - LOGIN.lockAfter);
    expect(reasons).not.toContain("ok");
  });

  it("locks and slows an address that has no account exactly as one that has", async () => {
    const db = fresh();
    await admin(db);
    const at = new Date("2026-12-01T10:00:00Z");
    const run = async (email: string) => {
      const seen: string[] = [];
      for (let i = 0; i < LOGIN.lockAfter + 2; i++) {
        const r = await login(db, { email, password: "wrong-password-1", ip: `10.2.${email.length}.${i}` }, at, quick);
        seen.push(r.ok ? "ok" : r.reason);
      }
      return seen;
    };
    expect(await run("nobody@example.org")).toEqual(await run("ada@example.org"));
  });

  it("gives no session when the password changed while the sign-in was being checked", async () => {
    const db = fresh();
    const user = await admin(db);
    const next = await hashPassword("another-good-phrase-41");
    const pending = login(db, { email: user.email, password: GOOD, ip: "1.1.1.1" }, new Date(), quick);
    // The attempt is reserved and the old hash read; now, before the check
    // has finished, the password changes.
    db.prepare("update users set password_hash = ? where id = ?").run(next, user.id);
    expect(await pending).toEqual({ ok: false, reason: "invalid" });
    expect((db.prepare("select count(*) as n from sessions").get() as { n: number }).n).toBe(0);
  });

  it("ends an admin's unaccepted invitations with their admin rights", async () => {
    const db = fresh();
    const ada = await admin(db);
    const bea = await createUser(db, { email: "bea@example.org", name: "Bea", role: "superadmin", password: GOOD });
    const one = invite(db, { email: "one@example.org", role: "superadmin", createdBy: bea.id });
    updateUser(db, bea.id, { role: "viewer" });
    expect(invitationFor(db, one.token)).toBeNull();
    await expect(acceptInvitation(db, one.token, { name: "One", password: GOOD })).rejects.toThrow(/not valid/);
    const two = invite(db, { email: "two@example.org", role: "viewer", createdBy: ada.id });
    expect(invitationFor(db, two.token)).not.toBeNull();
  });

  it("makes the account from what the invitation says at the moment it is accepted", async () => {
    const db = fresh();
    const ada = await admin(db);
    const bea = await createUser(db, { email: "bea@example.org", name: "Bea", role: "superadmin", password: GOOD });
    // Revoked while the password was being hashed: no account.
    const one = invite(db, { email: "one@example.org", role: "superadmin", createdBy: bea.id });
    const accepting = acceptInvitation(db, one.token, { name: "One", password: GOOD });
    updateUser(db, bea.id, { role: "viewer" });
    await expect(accepting).rejects.toThrow(/not valid/);
    expect(db.prepare("select 1 from users where email = 'one@example.org'").get()).toBeUndefined();
    // A site taken away meanwhile is not granted.
    const two = invite(db, { email: "two@example.org", role: "viewer", siteIds: [7, 8], createdBy: ada.id });
    const second = acceptInvitation(db, two.token, { name: "Two", password: GOOD });
    forgetSite(db, 7);
    const user = await second;
    // An auditor sees every site there is; the access list, which a role change would bring back, has no trace of it.
    expect(db.prepare("select site_id from site_access where user_id = ?").all(user.id)).toEqual([{ site_id: 8 }]);
    // Two people with the same link: one account.
    const three = invite(db, { email: "three@example.org", role: "viewer", createdBy: ada.id });
    const both = await Promise.allSettled([acceptInvitation(db, three.token, { name: "A", password: GOOD }), acceptInvitation(db, three.token, { name: "B", password: GOOD })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("takes a deleted site out of access lists and pending invitations", async () => {
    const db = fresh();
    const ada = await admin(db);
    const ed = await createUser(db, { email: "ed@example.org", name: "Ed", role: "editor", password: GOOD, siteIds: [4, 5] });
    const { token } = invite(db, { email: "new@example.org", role: "viewer", siteIds: [4, 5], createdBy: ada.id });
    forgetSite(db, 4);
    expect([canSee(db, ed, 4), canSee(db, ed, 5)]).toEqual([false, true]);
    expect(invitationFor(db, token)!.site_ids).toBe("[5]");
    expect(reconcileSites(db, [1, 2])).toEqual([5]);
    expect(canSee(db, ed, 5)).toBe(false);
    expect(invitationFor(db, token)!.site_ids).toBe("[]");
  });
});

describe("a report shared by link", () => {
  const at = new Date("2027-01-05T12:00:00Z");
  const later = (days: number) => new Date(at.getTime() + days * 86_400_000);
  const make = (db: ReturnType<typeof fresh>, siteId = 4, report: "images" | "others" = "images") => shareReport(db, { siteId, report, by: "ada@example.org" }, at);

  it("opens with its link and no other, and the link is not kept", () => {
    const db = fresh();
    const { token, shared } = make(db);
    expect(sharedReportFor(db, token, at)).toEqual({ id: shared.id, siteId: 4, report: "images", expiresAt: shared.expiresAt });
    for (const wrong of ["", null, undefined, token.slice(1), `${token}x`, "x".repeat(token.length)]) expect(sharedReportFor(db, wrong, at)).toBeNull();
    expect(JSON.stringify(db.prepare("select * from shared_reports").all())).not.toContain(token);
    expect(sharedReports(db, 4, at)).toEqual([{ id: shared.id, siteId: 4, report: "images", by: "ada@example.org", createdAt: at.toISOString(), expiresAt: later(365).toISOString() }]);
  });

  it("stops when it is turned off, when its time is up, and when its site is deleted", () => {
    const db = fresh();
    const a = make(db);
    expect(sharedReportFor(db, a.token, later(364))).not.toBeNull();
    expect(sharedReportFor(db, a.token, later(365))).toBeNull();
    expect(sharedReports(db, 4, later(365))).toEqual([]);
    expect(endSharedReport(db, 5, a.shared.id)).toBe(false);
    expect(endSharedReport(db, 4, a.shared.id)).toBe(true);
    expect(sharedReportFor(db, a.token, at)).toBeNull();
    const b = make(db);
    forgetSite(db, 4);
    expect(sharedReportFor(db, b.token, at)).toBeNull();
    const c = make(db, 9);
    expect(reconcileSites(db, [4])).toEqual([9]);
    expect(sharedReportFor(db, c.token, at)).toBeNull();
  });

  it("is one of the reports there are", () => {
    expect(() => shareReport(fresh(), { siteId: 4, report: "issues" as never, by: "ada@example.org" }, at)).toThrow(/no such report/);
  });
});
