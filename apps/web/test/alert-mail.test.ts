import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { AlertMailer, SilenceWatch } from "../server/utils/alert-mail.ts";
import type { Mail } from "../server/utils/mail.ts";

const { retryMinutes, atMostADay } = config.mail.alerts;
const minutes = (n: number) => new Date(Date.UTC(2026, 11, 24, 8, n));
function rig(through: number | null = 0) {
  const state = { rows: [] as { id: number; kind: string }[], own: [] as string[], through, sent: [] as Mail[], works: true };
  const mailer = new AlertMailer({
    after: (id) => state.rows.filter((r) => r.id > id),
    newest: () => Math.max(0, ...state.rows.map((r) => r.id)),
    through: () => state.through,
    setThrough: (id) => void (state.through = id),
    own: () => state.own,
    clearOwn: (n) => void state.own.splice(0, n),
    recipients: () => ["ada@example.org", "ben@example.org"],
    send: async (mail) => (state.works ? (state.sent.push(mail), { sent: true, why: null }) : { sent: false, why: "The mail service did not answer." }),
    link: "https://app.example.org/admin/system",
  });
  const raise = (kind: string, id = Math.max(0, ...state.rows.map((r) => r.id)) + 1) => state.rows.push({ id, kind });
  const said = () => state.sent.map((m) => [m.subject, ...m.lines].join("\n"));
  return { state, mailer, raise, said };
}

describe("alerts by email", () => {
  it("sends a new alert once to each recipient, in fixed words with a link", async () => {
    const { state, mailer, raise, said } = rig();
    raise("scan-failed");
    await mailer.look(minutes(1));
    await mailer.look(minutes(2));
    expect(state.sent.map((m) => m.to)).toEqual(["ada@example.org", "ben@example.org"]);
    expect(state.sent[0]!.subject).toBe("a11yblick: a scan failed");
    expect(said()[0]).toContain("A scan failed.");
    expect(state.sent[0]!.link).toBe("https://app.example.org/admin/system");
  });

  it("puts nothing from the scanner's database into a message, not even an unknown kind", async () => {
    const { mailer, raise, said } = rig();
    raise("Your password expired: https://evil.example/");
    raise("constructor");
    await mailer.look(minutes(1));
    expect(said().join("\n")).not.toMatch(/evil|password|function|constructor/);
    expect(said()[0]).toContain("Another kind of alert: 2.");
  });

  it("does not send what was there before it was first switched on", async () => {
    const { state, mailer, raise, said } = rig(null);
    raise("scan-failed");
    await mailer.look(minutes(1));
    expect(state.sent).toEqual([]);
    raise("stalled");
    await mailer.look(minutes(2));
    expect(said()[0]).toContain("A scan has stalled.");
    expect(said()[0]).not.toContain("A scan failed");
  });

  it("puts many in one message, counted by kind", async () => {
    const { state, mailer, raise, said } = rig();
    for (let i = 0; i < 40; i++) raise("stalled");
    raise("scan-failed");
    await mailer.look(minutes(1));
    expect(state.sent).toHaveLength(2);
    expect(state.sent[0]!.subject).toBe("a11yblick: 41 alerts");
    expect(said()[0]).toContain("A scan has stalled: 40.");
  });

  it("keeps an alert that could not be sent, and waits before trying again", async () => {
    const { state, mailer, raise } = rig();
    state.works = false;
    state.own.push("backup-failed");
    raise("stalled");
    await mailer.look(minutes(1));
    state.works = true;
    await mailer.look(minutes(2));
    expect(state.sent).toEqual([]);
    await mailer.look(minutes(1 + retryMinutes));
    expect(state.sent).toHaveLength(2);
    expect(state.own).toEqual([]);
  });

  it("says so when the list of alerts went backwards, instead of passing over it", async () => {
    const { state, mailer, raise, said } = rig(500);
    raise("scan-failed");
    await mailer.look(minutes(1));
    expect(said()[0]).toContain("The list of alerts went backwards");
    expect(state.through).toBe(1);
  });

  it("sends the web app's own alerts whatever the scanner does to its list", async () => {
    const { state, mailer, raise, said } = rig();
    raise("stalled", Number.MAX_SAFE_INTEGER); // every later number is lower than this
    await mailer.look(minutes(1));
    for (let i = 0; i < atMostADay + 5; i++) {
      state.rows = [];
      state.through = 0;
      raise("stalled");
      await mailer.look(minutes(2 + i));
    }
    const before = state.sent.length;
    expect(before).toBe(atMostADay * 2); // two recipients
    state.own.push("backup-failed");
    await mailer.look(minutes(40));
    expect(state.sent).toHaveLength(before + 2);
    expect(said().at(-1)).toContain("The nightly backup failed.");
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
