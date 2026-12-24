import { describe, expect, it } from "vitest";
import { alert, alertsAfter, newestAlert, openDb } from "@a11yblick/db";
import config from "../../../a11yblick.config.ts";
import { AlertMailer, ChangeWatch, SilenceWatch } from "../server/utils/alert-mail.ts";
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

describe("a shared table that cannot be read", () => {
  it("does not hold back the web app's own alerts, and is itself told once", async () => {
    const state = { own: ["backup-failed"], broken: true, sent: [] as Mail[] };
    const broken = () => { if (state.broken) throw new Error("database disk image is malformed"); return 0; };
    const mailer = new AlertMailer({ after: () => [], newest: broken, through: () => 0, setThrough: () => {}, own: () => state.own, clearOwn: (n) => void state.own.splice(0, n), recipients: () => ["ada@example.org"], send: async (mail) => (state.sent.push(mail), { sent: true, why: null }), link: null });
    await mailer.look(minutes(1));
    expect(state.sent[0]!.lines.join("\n")).toContain("The nightly backup failed.");
    expect(state.sent[0]!.lines.join("\n")).toContain("The list of alerts cannot be read.");
    await mailer.look(minutes(2));
    expect(state.sent).toHaveLength(1);
    state.broken = false;
    await mailer.look(minutes(3));
    state.broken = true;
    await mailer.look(minutes(4));
    expect(state.sent).toHaveLength(2);
  });

  it("gives up no more than a short word for a kind, and calls an impossible number unreadable", () => {
    const db = openDb(":memory:");
    alert(db, { kind: "x".repeat(5000), message: "m" });
    alert(db, { kind: "stalled", message: "m" });
    // SQLite's length() stops at a NUL; what is handed over does not.
    db.prepare("insert into alerts (kind, message, created_at) values (cast(? as text), 'm', '2026-12-24')").run(Buffer.from("stalled\0" + "x".repeat(5000)));
    expect(newestAlert(db)).toBe(3);
    expect(alertsAfter(db, 0)).toEqual([{ id: 1, kind: "" }, { id: 2, kind: "stalled" }, { id: 3, kind: "" }]);
    db.exec("insert into alerts (id, kind, message, created_at) values (9223372036854775806, 'stalled', 'm', '2026-12-24')");
    expect(() => newestAlert(db)).toThrow(/out of range/);
    db.close();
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

describe("a scan database that is no longer ours", () => {
  it("is reported once, also when it cannot even be looked at, and again after it was well", () => {
    const watch = new ChangeWatch();
    const broken = () => {
      throw new Error("database disk image is malformed");
    };
    expect(watch.look(() => [])).toBeNull();
    expect(watch.look(broken)?.kind).toBe("database-changed");
    expect(watch.look(() => ["alerts"])).toBeNull();
    expect(watch.look(() => [])).toBeNull();
    expect(watch.look(() => ["alerts"])?.kind).toBe("database-changed");
  });
});
