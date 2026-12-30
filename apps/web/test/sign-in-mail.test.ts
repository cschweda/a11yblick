import { describe, expect, it } from "vitest";
import { signInMail, tellOfSignIn } from "../server/utils/sign-in-mail.ts";

const at = new Date("2026-12-30T03:05:00.000Z");
const who = { to: "ada@example.org", ip: "192.0.2.7", at, timeZone: "America/Chicago", help: "Example Service Desk" };

describe("the email about a sign-in from a new network", () => {
  it("says when and from where, and what to do", () => {
    const mail = signInMail(who);
    const text = mail.lines.join("\n");
    expect(mail.to).toBe("ada@example.org");
    expect(text).toContain("December 29, 2026");
    expect(text).toContain("9:05");
    expect(text).toContain("192.0.2.7");
    expect(text).toContain("change your password");
    expect(text).toContain("Example Service Desk");
  });
  it("has no link, and says that it never will", () => {
    const mail = signInMail(who);
    expect(mail.link).toBeUndefined();
    expect(mail.lines.join("\n")).not.toMatch(/https?:|www\./);
    expect(mail.lines.join("\n")).toContain("has no link");
  });
  it("repeats nothing that is not an address, which whoever signed in could have written", () => {
    expect(signInMail({ ...who, ip: "visit evil.example now" }).lines.join("\n")).not.toContain("evil");
  });
  it("names a superadmin's help when there is no help desk", () => {
    expect(signInMail({ ...who, help: null }).lines.join("\n")).toContain("tell a superadmin");
  });
});

describe("sending it", () => {
  it("notes whether it was sent, and never throws", async () => {
    const noted: boolean[] = [];
    await tellOfSignIn(who, { send: async () => ({ sent: true, why: null }), note: (sent) => noted.push(sent) });
    await tellOfSignIn(who, { send: async () => ({ sent: false, why: "no" }), note: (sent) => noted.push(sent) });
    await tellOfSignIn(who, { send: async () => { throw new Error("down"); }, note: (sent) => noted.push(sent) });
    await tellOfSignIn(who, { send: async () => ({ sent: true, why: null }), note: () => { throw new Error("closed"); } });
    expect(noted).toEqual([true, false, false]);
  });
});
