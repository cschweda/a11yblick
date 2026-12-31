import { describe, expect, it } from "vitest";
import type { SiteNews } from "@a11yblick/db";
import config from "../../../a11yblick.config.ts";
import { NewsMailer, newsLine, plainName } from "../server/utils/news-mail.ts";
import type { Mail } from "../server/utils/mail.ts";

const { waitMinutes, atMostADay } = config.mail.news;
const { retryMinutes } = config.mail.alerts;
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 24, 8, minutes));
const one = (over: Partial<SiteNews> = {}): SiteNews => ({ siteId: 1, name: "One", failures: 2, failurePages: 1, questions: 0, content: 0, ...over });

function rig(through: string | null = at(0).toISOString()) {
  const state = { ended: [] as { at: string; news: SiteNews[] }[], through, busy: false, works: true, sent: [] as Mail[], people: ["ada@example.org", "ben@example.org"] };
  const mailer = new NewsMailer({
    between: (after, upTo) => state.ended.filter((s) => s.at > after && s.at <= upTo).flatMap((s) => s.news),
    firstEndedAfter: (after) => state.ended.map((s) => s.at).filter((t) => t > after).sort()[0] ?? null,
    scansGoOn: () => state.busy,
    through: () => state.through,
    setThrough: (to) => void (state.through = to),
    recipients: () => state.people,
    send: async (mail) => (state.works ? (state.sent.push(mail), { sent: true, why: null }) : { sent: false, why: "The mail service did not answer." }),
    link: "https://app.example.org/",
  });
  const end = (minutes: number, ...news: SiteNews[]) => state.ended.push({ at: at(minutes).toISOString(), news });
  return { state, mailer, end };
}

describe("what scans found, by email", () => {
  it("is sent once to each superadmin, with a link", async () => {
    const { state, mailer, end } = rig();
    end(1, one({ questions: 1 }));
    await mailer.look(at(2));
    await mailer.look(at(3));
    expect(state.sent.map((m) => m.to)).toEqual(["ada@example.org", "ben@example.org"]);
    expect(state.sent[0]).toMatchObject({ subject: "a11yblick: 2 new failures, One", link: "https://app.example.org/" });
    expect(state.sent[0]!.lines[0]).toBe("One: 2 new failures of WCAG 2.1 A or AA, on 1 page; 1 new item for a person to review.");
  });

  it("is not sent when nothing is new, nor for what was there when it was first switched on", async () => {
    const quiet = rig();
    quiet.end(1);
    await quiet.mailer.look(at(2));
    expect(quiet.state.sent).toEqual([]);
    const first = rig(null);
    first.end(1, one());
    await first.mailer.look(at(5));
    await first.mailer.look(at(6));
    expect(first.state.sent).toEqual([]);
  });

  it("waits for the scans that go on, for one message about them all, but not for ever", async () => {
    const { state, mailer, end } = rig();
    state.busy = true;
    end(1, one());
    await mailer.look(at(2));
    end(20, one({ name: "Two", failures: 1 }));
    await mailer.look(at(30));
    expect(state.sent).toEqual([]);
    state.busy = false;
    await mailer.look(at(31));
    expect(state.sent[0]!.subject).toBe("a11yblick: 3 new failures, 2 sites");
    state.busy = true;
    end(40, one());
    await mailer.look(at(40 + waitMinutes - 1));
    expect(state.sent).toHaveLength(2);
    await mailer.look(at(40 + waitMinutes));
    expect(state.sent).toHaveLength(4);
  });

  it("is kept when it could not be sent, and tried again later; and when there is nobody to send it to", async () => {
    const { state, mailer, end } = rig();
    end(1, one());
    state.works = false;
    await mailer.look(at(2));
    state.works = true;
    await mailer.look(at(3));
    expect(state.sent).toEqual([]);
    state.people = [];
    await mailer.look(at(2 + retryMinutes));
    state.people = ["ada@example.org"];
    await mailer.look(at(3 + retryMinutes));
    expect(state.sent).toHaveLength(1);
  });

  it("is sent only so many times a day, and what is over is in the next day's first", async () => {
    const { state, mailer, end } = rig();
    state.people = ["ada@example.org"];
    for (let i = 0; i < atMostADay + 5; i++) {
      end(i * 2 + 1, one({ failures: 1 }));
      await mailer.look(at(i * 2 + 2));
    }
    expect(state.sent).toHaveLength(atMostADay);
    await mailer.look(at(1440 + 60));
    expect(state.sent).toHaveLength(atMostADay + 1);
    expect(state.sent.at(-1)!.subject).toBe("a11yblick: 5 new failures, 5 sites");
  });

  it("holds nothing a scanned page or the scanner could use to mislead: no address, link or telephone number", async () => {
    const { state, mailer, end } = rig();
    end(1, one({ name: "Sign in at https://evil.example/x or call 1 800 555 0100\r\nBcc: eve@evil.example", failures: "9 <b>" as never, questions: 3 }), one({ name: "ｅｖｉｌ．ｅｘａｍｐｌｅ", failures: -4, questions: Number.POSITIVE_INFINITY, content: 1 }));
    await mailer.look(at(2));
    const all = [state.sent[0]!.subject, ...state.sent[0]!.lines].join("\n");
    expect(all).not.toMatch(/evil\.example|https?:|@|800|555|<b>|Infinity|-4|\r/);
    expect(state.sent[0]!.subject).not.toMatch(/[\r\n]/);
    expect(plainName("")).toBe("A site");
    expect(plainName("R3: Restore, Reinvest & Renew 2026")).toBe("R3 Restore Reinvest & Renew 2026");
    expect([...plainName("x".repeat(500))]).toHaveLength(60);
    expect(newsLine(one({ failures: 0, content: 2 }))).toBe("One: 2 new pieces of third-party content to fix or pass.");
  });
});
