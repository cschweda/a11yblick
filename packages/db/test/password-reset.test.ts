import { describe, expect, it } from "vitest";
import { acceptInvitation, auditLog, beginTwoStep, codeAt, confirmTwoStep, createSession, createUser, endAllSessions, invitationFor, invite, login, openAuthDb, resetFor, resetLink, resetPassword, sessionFor, setPassword, updateUser } from "../src/auth.ts";

// A forgotten password (design §10.2): a link that works once, for one person.
const OLD = "violet-harbor-lamp-93";
const NEW = "copper willow sextant 64 plume";
// The time it is: what ends links and sessions goes by the clock, and a fixed day would be over one day.
const NOW = new Date();
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);
const enter = (db: ReturnType<typeof openAuthDb>, password: string) => login(db, { email: "bo@example.org", password, ip: "192.0.2.1" }, NOW, { delay: false });

async function people() {
  const db = openAuthDb(":memory:");
  const ada = await createUser(db, { email: "ada@example.org", name: "Ada Quill", role: "superadmin", password: OLD });
  const cy = await createUser(db, { email: "cy@example.org", name: "Cy Marsh", role: "superadmin", password: OLD });
  const bo = await createUser(db, { email: "bo@example.org", name: "Bo Finch", role: "editor", password: OLD });
  return { db, ada, bo, cy };
}

describe("a link to choose a new password", () => {
  it("sets it, ends every session and any lock, and works once", async () => {
    const { db, ada, bo } = await people();
    const session = createSession(db, bo.id, {}, NOW);
    for (let n = 0; n < 5; n++) await enter(db, "not it at all");
    const { token } = resetLink(db, { userId: bo.id, by: ada.id }, NOW);
    expect(JSON.stringify(db.prepare("select * from password_resets").all())).not.toContain(token);
    expect(resetFor(db, token, NOW)?.email).toBe("bo@example.org");
    await expect(resetPassword(db, token, "short", NOW)).rejects.toThrow(/12 characters/);
    await resetPassword(db, token, NEW, NOW);
    expect(sessionFor(db, session.token, NOW)).toBeNull();
    expect((await enter(db, OLD)).ok).toBe(false);
    expect((await enter(db, NEW)).ok).toBe(true);
    await expect(resetPassword(db, token, OLD, NOW)).rejects.toThrow(/not valid/);
    expect(auditLog(db).some((row) => row.action === "account.password-reset" && row.actor === "bo@example.org")).toBe(true);
  });
  it("is used by one of two people who send it at once", async () => {
    const { db, ada, bo } = await people();
    const { token } = resetLink(db, { userId: bo.id, by: ada.id }, NOW);
    const both = await Promise.allSettled([resetPassword(db, token, NEW, NOW), resetPassword(db, token, "walnut trolley 93 glacier", NOW)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("leaves two-step sign-in on: the link is not a way round it", async () => {
    const { db, ada, bo } = await people();
    const { secret } = beginTwoStep(db, bo.id, NOW);
    confirmTwoStep(db, bo.id, codeAt(secret, NOW), NOW);
    await resetPassword(db, resetLink(db, { userId: bo.id, by: ada.id }, NOW).token, NEW, NOW);
    expect(await enter(db, NEW)).toEqual({ ok: false, reason: "code-needed" });
  });
  it("ends when it is a day old, when a newer one is made, or when the password is changed another way", async () => {
    const { db, ada, bo } = await people();
    const first = resetLink(db, { userId: bo.id, by: ada.id }, NOW).token;
    expect(resetFor(db, first, hours(23))).not.toBeNull();
    expect(resetFor(db, first, hours(25))).toBeNull();
    const second = resetLink(db, { userId: bo.id, by: ada.id }, NOW).token;
    expect(resetFor(db, first, NOW)).toBeNull();
    await setPassword(db, bo.id, NEW);
    expect(resetFor(db, second, NOW)).toBeNull();
  });
  it("stands against a change of the password that was under way: the session it was asked from has ended", async () => {
    const { db, ada, bo } = await people();
    const intruder = sessionFor(db, createSession(db, bo.id, {}, new Date()).token)!;
    const { token } = resetLink(db, { userId: bo.id, by: ada.id }, NOW);
    // Asked for first and slow to be worked out; the link is used meanwhile.
    const theirs = setPassword(db, bo.id, "walnut trolley 93 glacier", { keepSession: intruder });
    const refused = expect(theirs).rejects.toThrow(/Sign in again/);
    db.prepare("delete from sessions where user_id = ?").run(bo.id);
    await refused;
    await resetPassword(db, token, NEW, NOW);
    expect((await enter(db, NEW)).ok).toBe(true);
  });
  it("ends when every session of its maker is ended, and so does an invitation: whoever had the session may have made them", async () => {
    for (const end of ["everywhere", "password", "reset"] as const) {
      const { db, ada, bo, cy } = await people();
      const link = resetLink(db, { userId: bo.id, by: ada.id }, NOW).token;
      const invited = invite(db, { email: "new@example.org", role: "superadmin", createdBy: ada.id }, NOW).token;
      const used = invite(db, { email: "used@example.org", role: "viewer", createdBy: ada.id }, NOW).token;
      const friend = await acceptInvitation(db, used, { name: "Di Moor", password: NEW }, NOW);
      const others = invite(db, { email: "other@example.org", role: "viewer", createdBy: cy.id }, NOW).token;
      if (end === "everywhere") endAllSessions(db, ada.id);
      else if (end === "password") await setPassword(db, ada.id, NEW);
      else await resetPassword(db, resetLink(db, { userId: ada.id, by: cy.id }, NOW).token, NEW, NOW);
      expect(resetFor(db, link, NOW), end).toBeNull();
      expect(invitationFor(db, invited, NOW), end).toBeNull();
      // What was accepted stands, and so does what somebody else made.
      expect((await login(db, { email: friend.email, password: NEW, ip: "192.0.2.2" }, NOW, { delay: false })).ok).toBe(true);
      expect(invitationFor(db, others, NOW), end).not.toBeNull();
      expect(auditLog(db).find((row) => row.action === "account.links-ended")).toMatchObject({ actor: "ada@example.org", detail: JSON.stringify({ invitations: 1, passwordLinks: 1 }) });
    }
  });
  it("ends when its maker is no longer a superadmin, and when the account is disabled", async () => {
    const { db, ada, bo, cy } = await people();
    const token = resetLink(db, { userId: bo.id, by: cy.id }, NOW).token;
    updateUser(db, cy.id, { role: "admin" });
    expect(resetFor(db, token, NOW)).toBeNull();
    const other = resetLink(db, { userId: bo.id, by: ada.id }, NOW).token;
    updateUser(db, bo.id, { disabled: true });
    expect(resetFor(db, other, NOW)).toBeNull();
    expect(() => resetLink(db, { userId: bo.id, by: ada.id }, NOW)).toThrow(/disabled/);
  });
  it("stays ended when its maker, or the account, is allowed back", async () => {
    const { db, ada, bo, cy } = await people();
    const token = resetLink(db, { userId: bo.id, by: cy.id }, NOW).token;
    updateUser(db, cy.id, { disabled: true });
    updateUser(db, cy.id, { disabled: false });
    expect(resetFor(db, token, NOW)).toBeNull();
    const demoted = resetLink(db, { userId: bo.id, by: cy.id }, NOW).token;
    updateUser(db, cy.id, { role: "admin" });
    updateUser(db, cy.id, { role: "superadmin" });
    expect(resetFor(db, demoted, NOW)).toBeNull();
    const target = resetLink(db, { userId: bo.id, by: ada.id }, NOW).token;
    updateUser(db, bo.id, { disabled: true });
    updateUser(db, bo.id, { disabled: false });
    expect(resetFor(db, target, NOW)).toBeNull();
  });
  it("can be made on the server, by nobody who is signed in", async () => {
    const { db, ada } = await people();
    expect(resetFor(db, resetLink(db, { userId: ada.id, by: null }, NOW).token, NOW)?.email).toBe("ada@example.org");
  });
});
