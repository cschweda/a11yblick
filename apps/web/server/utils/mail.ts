import config from "../../../../a11yblick.config.ts";

// Email, through Resend, when the instance has a key (a11yblick.config.ts,
// `mail`). Sending never throws and never blocks what asked for it: an
// invitation exists whether or not its email went out, and the caller is told
// which. The key is not logged, returned or put in an error.

export interface Mail {
  to: string;
  subject: string;
  /** plain text; the HTML part is made from it */
  lines: string[];
  /** a link given a line of its own, and made a link in the HTML part */
  link?: string;
  replyTo?: string;
  /** the same whenever this message is tried again: the service sends it once (it remembers a key for 24 hours) */
  key?: string;
}

export interface Sent {
  sent: boolean;
  /** why not, in words for the person who asked */
  why: string | null;
}

export const mailConfigured = (env: NodeJS.ProcessEnv = process.env): boolean => Boolean(env.A11YBLICK_RESEND_KEY?.trim() && env.A11YBLICK_MAIL_FROM?.trim());

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendMail(mail: Mail, options: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch } = {}): Promise<Sent> {
  const env = options.env ?? process.env;
  if (!mailConfigured(env)) return { sent: false, why: "Email is not set up on this instance." };
  // One recipient, and nothing that could add a header.
  if (/[\r\n,;]/.test(mail.to) || /[\r\n]/.test(mail.subject)) return { sent: false, why: "That address cannot be sent to." };
  const text = [...mail.lines, ...(mail.link ? ["", mail.link] : [])].join("\n");
  const html = `<div style="font-family: Arial, sans-serif; font-size: 16px; line-height: 1.5; color: #111">${mail.lines.map((line) => (line ? `<p>${escape(line)}</p>` : "")).join("")}${mail.link ? `<p><a href="${escape(mail.link)}">${escape(mail.link)}</a></p>` : ""}</div>`;
  try {
    const response = await (options.fetch ?? fetch)(config.mail.apiUrl, {
      method: "POST",
      headers: { authorization: `Bearer ${env.A11YBLICK_RESEND_KEY!.trim()}`, "content-type": "application/json", ...(mail.key ? { "idempotency-key": mail.key } : {}) },
      body: JSON.stringify({ from: env.A11YBLICK_MAIL_FROM!.trim(), to: [mail.to], subject: mail.subject, text, html, ...(mail.replyTo ? { reply_to: mail.replyTo } : {}) }),
      signal: AbortSignal.timeout(config.mail.timeoutMs),
    });
    if (response.ok) return { sent: true, why: null };
    return { sent: false, why: `The mail service refused it (HTTP ${response.status}).` };
  } catch {
    return { sent: false, why: "The mail service did not answer." };
  }
}
