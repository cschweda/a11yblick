import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { OwnerMailer, ownerMail, zoneOf } from "../server/utils/sign-in-mail.ts";

const at = "2026-12-30T03:05:00.000Z";
const who = { kind: "sign-in", to: "ada@example.org", ip: "192.0.2.7", at, timeZone: "America/Chicago", last: false, help: "Example Service Desk" } as const;
const KINDS = ["sign-in", "account", "phone", "password", "codes", "password-typed"] as const;

describe("a message to an account's owner", () => {
  it("says when and from where, and what to do, whatever it is about", () => {
    const subjects = new Set<string>();
    for (const kind of KINDS) {
      const mail = ownerMail({ ...who, kind });
      const text = mail.lines.join("\n");
      expect(mail.to).toBe("ada@example.org");
      // Who was invited and did not make the account has no password to change: only the ticket helps.
      const advice = kind === "account" ? ["File a ticket with Example Service Desk at once"] : ["change your password", "file a ticket with Example Service Desk", "cannot sign in any more"];
      for (const part of ["December 29, 2026", "9:05", "192.0.2.7", ...advice]) expect(text, `${kind}: ${part}`).toContain(part);
      expect(mail.link).toBeUndefined();
      expect(text).not.toMatch(/https?:|www\./);
      expect(text).toContain("has no link");
      subjects.add(mail.subject);
    }
    expect(subjects.size).toBe(KINDS.length);
  });
  it("does not say that somebody signed in who did not", () => {
    // Nor that nobody is in: the password may have been typed in a session that was copied.
    const text = ownerMail({ ...who, kind: "password-typed" }).lines.join("\n");
    expect(text).toContain("No right code was given with it.");
    expect(text).not.toMatch(/signed in to|nobody in/);
  });
  it("does not advise somebody whose invitation was used by another to change a password they do not know", () => {
    const text = ownerMail({ ...who, kind: "account" }).lines.join("\n");
    expect(text).toContain("somebody else has used your invitation");
    expect(text).not.toContain("change your password");
  });
  it("repeats nothing that is not an address, which whoever signed in could have written", () => {
    for (const ip of ["visit evil.example now", "fe80::1%visit-evil.example", "192.0.2.7 evil"]) expect(ownerMail({ ...who, ip }).lines.join("\n"), ip).not.toContain("evil");
    expect(ownerMail({ ...who, ip: "2001:db8::1" }).lines.join("\n")).toContain("2001:db8::1");
    expect(ownerMail({ ...who, ip: null }).lines.join("\n")).not.toContain("network address null");
  });
  it("names a superadmin's help when there is no help desk", () => {
    expect(ownerMail({ ...who, help: null }).lines.join("\n")).toContain("tell a superadmin");
  });
  it("says so when it is the last of its kind for the day", () => {
    expect(ownerMail(who).lines.join("\n")).not.toContain("24 hours");
    expect(ownerMail({ ...who, last: true }).lines.join("\n")).toContain("24 hours");
  });
});

describe("the time zone of a message", () => {
  it("is the person's, then the server's, then the instance's, and always one that can be used", () => {
    expect(zoneOf("Europe/Berlin", {})).toBe("Europe/Berlin");
    expect(zoneOf(null, { TZ: "Asia/Tokyo" })).toBe("Asia/Tokyo");
    expect(zoneOf(null, { TZ: ":/etc/localtime" })).toBe(config.instance.timeZone);
    expect(zoneOf("aNtArCtIcA/tRoLl", {})).toBe("Antarctica/Troll");
    expect(zoneOf("Nowhere/Land", { TZ: "" })).toBe(config.instance.timeZone);
  });
});

describe("sending them", () => {
  const due = (id: number) => ({ id, kind: "sign-in" as const, to: "ada@example.org", ip: "192.0.2.7", at, timeZone: null, last: false, key: `owner-mail/${id}` });
  it("notes what became of each, and never throws", async () => {
    const done: [number, boolean][] = [];
    const answers = [async () => ({ sent: true, why: null }), async () => ({ sent: false, why: "no" }), async () => { throw new Error("down"); }];
    await new OwnerMailer({ due: () => [due(1), due(2), due(3)], done: (id, sent) => void done.push([id, sent]), send: () => answers.shift()!(), help: () => null }).look();
    expect(done).toEqual([[1, true], [2, false], [3, false]]);
    await new OwnerMailer({ due: () => { throw new Error("closed"); }, done: () => {}, send: async () => ({ sent: true, why: null }), help: () => null }).look();
    await new OwnerMailer({ due: () => [due(1)], done: () => { throw new Error("closed"); }, send: async () => ({ sent: true, why: null }), help: () => null }).look();
  });
  it("looks once more when asked while it was sending", async () => {
    let looks = 0;
    let free = () => {};
    const held = new Promise<void>((resolve) => (free = resolve));
    const mailer = new OwnerMailer({ due: () => (looks++ === 0 ? [due(1)] : []), done: () => {}, send: async () => { await held; return { sent: true, why: null }; }, help: () => null });
    const first = mailer.look();
    void mailer.look();
    free();
    await first;
    expect(looks).toBe(2);
  });
});
