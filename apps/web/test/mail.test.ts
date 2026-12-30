import { describe, expect, it } from "vitest";
import { mailConfigured, sendMail } from "../server/utils/mail.ts";

// Email is optional (a11yblick.config.ts, `mail`): without a key nothing is
// sent, and a send that fails says so without throwing or leaking the key.

const env = { A11YBLICK_RESEND_KEY: "re_test_key_not_real", A11YBLICK_MAIL_FROM: "a11yblick <noreply@example.org>" } as NodeJS.ProcessEnv;
const mail = { to: "new@example.org", subject: "Your invitation", lines: ["Ada <Quill> invited you.", "It works once."], link: "https://app.example.org/invite/abc?x=1&y=2", replyTo: "ada@example.org" };

describe("email through Resend", () => {
  it("is off without a key and a sender, and sends nothing", async () => {
    expect(mailConfigured({} as NodeJS.ProcessEnv)).toBe(false);
    expect(mailConfigured({ A11YBLICK_RESEND_KEY: "x" } as NodeJS.ProcessEnv)).toBe(false);
    let called = 0;
    const out = await sendMail(mail, { env: {} as NodeJS.ProcessEnv, fetch: (async () => (called++, new Response("{}"))) as typeof fetch });
    expect(out).toEqual({ sent: false, why: "Email is not set up on this instance." });
    expect(called).toBe(0);
  });

  it("posts one message to one person, with the link as text and as an escaped link", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const out = await sendMail(mail, { env, fetch: (async (url: string, init: RequestInit) => ((seen = { url, init }), new Response(JSON.stringify({ id: "1" }), { status: 200 }))) as unknown as typeof fetch });
    expect(out).toEqual({ sent: true, why: null });
    expect(seen!.init.headers).not.toHaveProperty("idempotency-key");
    await sendMail({ ...mail, key: "owner-mail/1" }, { env, fetch: (async (url: string, init: RequestInit) => ((seen = { url, init }), new Response("{}"))) as unknown as typeof fetch });
    expect(seen!.init.headers).toHaveProperty("idempotency-key", "owner-mail/1");
    expect(seen!.url).toBe("https://api.resend.com/emails");
    expect((seen!.init.headers as Record<string, string>).authorization).toBe("Bearer re_test_key_not_real");
    const body = JSON.parse(seen!.init.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ from: "a11yblick <noreply@example.org>", to: ["new@example.org"], subject: "Your invitation", reply_to: "ada@example.org" });
    expect(body.text).toContain("https://app.example.org/invite/abc?x=1&y=2");
    expect(body.html).toContain("Ada &lt;Quill&gt; invited you.");
    expect(body.html).toContain('href="https://app.example.org/invite/abc?x=1&amp;y=2"');
  });

  it("says why when the service refuses or does not answer, without the key in the words", async () => {
    const refused = await sendMail(mail, { env, fetch: (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch });
    expect(refused).toEqual({ sent: false, why: "The mail service refused it (HTTP 403)." });
    const silent = await sendMail(mail, { env, fetch: (async () => { throw new Error("connect ECONNREFUSED re_test_key_not_real"); }) as unknown as typeof fetch });
    expect(silent).toEqual({ sent: false, why: "The mail service did not answer." });
    expect(JSON.stringify([refused, silent])).not.toContain("re_test");
  });

  it("refuses an address or a subject that could add a header or a second recipient", async () => {
    for (const to of ["a@example.org, b@example.org", "a@example.org\nbcc: b@example.org"]) expect((await sendMail({ ...mail, to }, { env, fetch: (async () => new Response("{}")) as unknown as typeof fetch })).sent).toBe(false);
    expect((await sendMail({ ...mail, subject: "Hi\r\nBcc: x@example.org" }, { env, fetch: (async () => new Response("{}")) as unknown as typeof fetch })).sent).toBe(false);
  });
});
