import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { AlertMailer, SilenceWatch } from "../server/utils/alert-mail.ts";
import type { Mail } from "../server/utils/mail.ts";

const { retryMinutes, atMost } = config.mail.alerts;
const minutes = (n: number) => new Date(Date.UTC(2026, 11, 24, 8, n));
type Row = { id: number; kind: string; message: string; site: string | null; created_at: string };
function rig(through: number | null = 0) {
  const state = { rows: [] as Row[], through, sent: [] as Mail[], works: true };
  const mailer = new AlertMailer({
    after: (id) => state.rows.filter((r) => r.id > id),
    newest: () => state.rows.at(-1)?.id ?? 0,
    through: () => state.through,
    setThrough: (id) => void (state.through = id),
    recipients: () => ["ada@example.org", "ben@example.org"],
    send: async (mail) => (state.works ? (state.sent.push(mail), { sent: true, why: null }) : { sent: false, why: "The mail service did not answer." }),
    link: "https://app.example.org/admin/system",
  });
  const raise = (kind: string, message: string, site: string | null = null) => state.rows.push({ id: (state.rows.at(-1)?.id ?? 0) + 1, kind, message, site, created_at: minutes(0).toISOString() });
  return { state, mailer, raise };
}

describe("alerts by email", () => {
  it("sends a new alert once to each recipient, with the site and what happened", async () => {
    const { state, mailer, raise } = rig();
    raise("scan-failed", "The site did not answer.", "Library");
    await mailer.look(minutes(1));
    await mailer.look(minutes(2));
    expect(state.sent.map((m) => m.to)).toEqual(["ada@example.org", "ben@example.org"]);
    expect(state.sent[0]!.subject).toBe("a11yblick: a scan failed");
    expect(state.sent[0]!.lines.join("\n")).toContain("Library: The site did not answer.");
    expect(state.sent[0]!.link).toBe("https://app.example.org/admin/system");
  });

  it("does not send what was there before it was first switched on", async () => {
    const { state, mailer, raise } = rig(null);
    raise("scan-failed", "Old news.");
    await mailer.look(minutes(1));
    expect(state.sent).toEqual([]);
    raise("backup-failed", "Disk full.");
    await mailer.look(minutes(2));
    expect(state.sent).toHaveLength(2);
    expect(state.sent[0]!.lines.join("\n")).not.toContain("Old news");
  });

  it("puts many in one message, and says how many it left out", async () => {
    const { state, mailer, raise } = rig();
    for (let i = 0; i < atMost + 3; i++) raise("stalled", `No page ${i}.`);
    await mailer.look(minutes(1));
    expect(state.sent).toHaveLength(2);
    expect(state.sent[0]!.subject).toBe(`a11yblick: ${atMost + 3} alerts`);
    expect(state.sent[0]!.lines.join("\n")).toContain("and 3 more");
  });

  it("keeps an alert that could not be sent, and waits before trying again", async () => {
    const { state, mailer, raise } = rig();
    state.works = false;
    raise("backup-failed", "Disk full.");
    await mailer.look(minutes(1));
    state.works = true;
    await mailer.look(minutes(2));
    expect(state.sent).toEqual([]);
    await mailer.look(minutes(1 + retryMinutes));
    expect(state.sent).toHaveLength(2);
  });

  it("goes on working after a restore brings back lower numbers", async () => {
    const { state, mailer, raise } = rig(500);
    raise("scan-failed", "Before the restore.");
    await mailer.look(minutes(1));
    raise("scan-failed", "After it.");
    await mailer.look(minutes(2));
    expect(state.sent[0]!.lines.join("\n")).toContain("After it.");
    expect(state.sent[0]!.lines.join("\n")).not.toContain("Before the restore");
  });
});

describe("a scanner that has gone quiet", () => {
  const quiet = config.crawl.workerSilentMinutes;
  it("is told once, and again only after it has been back", () => {
    const watch = new SilenceWatch(minutes(0));
    const heard = minutes(0).toISOString();
    expect(watch.look(heard, minutes(quiet - 1))).toBeNull();
    expect(watch.look(heard, minutes(quiet + 1))?.kind).toBe("worker-silent");
    expect(watch.look(heard, minutes(quiet + 2))).toBeNull();
    const back = minutes(quiet + 3).toISOString();
    expect(watch.look(back, minutes(quiet + 3))).toBeNull();
    expect(watch.look(back, minutes(2 * quiet + 4))?.kind).toBe("worker-silent");
  });

  it("is given time to start when the web app has only just started itself", () => {
    const watch = new SilenceWatch(minutes(0));
    const longAgo = new Date(minutes(0).getTime() - 86_400_000).toISOString();
    expect(watch.look(longAgo, minutes(1))).toBeNull();
    expect(watch.look(null, minutes(1))).toBeNull();
    expect(watch.look(longAgo, minutes(quiet + 1))?.kind).toBe("worker-silent");
  });
});
