import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { Forgotten, forgottenMail } from "../server/utils/forgotten.ts";
import type { Mail } from "../server/utils/mail.ts";

const asked = { userId: 2, email: "bo@example.org", token: "t".repeat(43), expiresAt: "2026-12-31T19:00:00.000Z", timeZone: "America/Chicago", last: false, ask: 1 };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("the email with a link that was asked for", () => {
  it("says until when it works and what to do if it was somebody else, and names nobody", () => {
    const mail = forgottenMail(asked, "https://monitor.example.org", { A11YBLICK_HELP_NAME: "Example Desk" });
    expect(mail).toMatchObject({ to: "bo@example.org", link: `https://monitor.example.org/reset/${asked.token}` });
    const text = mail.lines.join(" ");
    expect(text).toContain("until Thursday, December 31, 2026 at 1:00 PM CST");
    expect(text).toContain("file a ticket with Example Desk. Please do not contact the web developer directly.");
    expect(text).not.toMatch(/@|last such email/);
    expect(forgottenMail({ ...asked, last: true }, "https://monitor.example.org", {}).lines.join(" ")).toContain("no more are sent until a day has passed");
  });
});

describe("requests on the sign-in page", () => {
  const make = (ask: (email: string) => typeof asked | null, hold: Promise<void> = Promise.resolve()) => {
    const mails: Mail[] = [];
    const done: boolean[] = [];
    const forgotten = new Forgotten({ ask, done: (_, sent) => done.push(sent.sent), send: async (mail) => (mails.push(mail), await hold, { sent: true, why: null }), base: "https://monitor.example.org", wait: () => 5, network: (ip) => ip });
    return { forgotten, mails, done };
  };

  it("are worked on after the answer, and send to the account's address, not to what was typed", async () => {
    let looked = 0;
    const { forgotten, mails, done } = make((email) => (looked++, email.startsWith("BO") ? asked : null));
    forgotten.take("BO@example.org", "203.0.113.5");
    forgotten.take("nobody@example.org", "203.0.113.5");
    expect(looked).toBe(0);
    await pause(40);
    expect(looked).toBe(2);
    expect(mails.map((m) => m.to)).toEqual(["bo@example.org"]);
    expect(done).toEqual([true]);
  });

  it("from one network take no more than their share, and give the places back, also after an error", async () => {
    let looked = 0;
    const { forgotten } = make(() => {
      looked++;
      throw new Error("the database is busy");
    });
    for (let i = 0; i < 500; i++) forgotten.take("bo@example.org", "203.0.113.5");
    for (let i = 0; i < 500; i++) forgotten.take("bo@example.org", `198.51.100.${i % 250}`);
    await pause(60);
    expect(looked).toBe(config.accounts.forgotten.waitingMost);
    forgotten.take("bo@example.org", "203.0.113.5");
    await pause(40);
    expect(looked).toBe(config.accounts.forgotten.waitingMost + 1);
  });

  it("from one wide IPv6 network take no more than its share, however many smaller ones it holds", async () => {
    let looked = 0;
    const { forgotten } = make(() => (looked++, null));
    // As `networkOf` writes them: each a /64 of the same /48.
    for (let i = 0; i < 500; i++) forgotten.take("bo@example.org", `2001:db8:1:${i.toString(16)}::/64`);
    await pause(60);
    expect(looked).toBe(config.accounts.forgotten.waitingFromWide);
    forgotten.take("bo@example.org", "2001:db8:2:0::/64");
    await pause(40);
    expect(looked).toBe(config.accounts.forgotten.waitingFromWide + 1);
  });
});
