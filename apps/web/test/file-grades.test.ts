import { describe, expect, it, vi } from "vitest";
import { askGrade, fileAuditHome, keepGrades, mayAsk, ownFileReport } from "../server/utils/file-grades.ts";

const env = { A11YBLICK_FILE_AUDIT_URL: "https://audit.test", A11YBLICK_FILE_AUDIT_TOKEN: "s3cret" };
const good = { filename: "a.pdf", strict: { score: 49, grade: "F" }, reportUrl: "https://audit.test/report/ab12", reportExpiresAt: "2027-12-28T14:32:11.090Z" };
const asked: { url: string; init: RequestInit }[] = [];
const answers = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  askGrade("https://files.test/a.pdf", { env, fetch: (async (url: URL, init: RequestInit) => (asked.push({ url: String(url), init }), new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }))) as never });

describe("asking the File Auditor for a grade", () => {
  it("goes only to the https address the instance was given", () => {
    expect(fileAuditHome({})).toBeNull();
    for (const no of ["http://audit.test", "https://me:pw@audit.test", "audit.test"]) expect(fileAuditHome({ A11YBLICK_FILE_AUDIT_URL: no }), no).toBeNull();
    expect(fileAuditHome(env)?.href).toBe("https://audit.test/");
  });
  it("sends the file's address, the token in its header and nothing else, and follows no redirect", async () => {
    expect(await answers(200, good)).toEqual({ is: "graded", grade: "F", score: 49, reportUrl: good.reportUrl, expiresAt: good.reportExpiresAt });
    expect(asked[0]!.url).toBe("https://audit.test/api/audit-url");
    expect(asked[0]!.init).toMatchObject({ method: "POST", redirect: "error", body: JSON.stringify({ url: "https://files.test/a.pdf" }), headers: { authorization: "Bearer s3cret" } });
  });
  it("takes no grade that is not one, and no report on another address", async () => {
    for (const bad of [{ ...good, strict: { score: 490, grade: "F" } }, { ...good, strict: { score: 49, grade: "<b>" } }, { ...good, strict: null }, { ...good, reportUrl: "https://evil.test/report/ab12" }, { ...good, reportUrl: "javascript:alert(1)" }, { ...good, reportExpiresAt: "soon" }]) expect((await answers(200, bad)).is).toBe("later");
    expect(ownFileReport("https://evil.test/report/ab12", env)).toBeNull();
    expect(ownFileReport(good.reportUrl, env)).toBe(good.reportUrl);
    expect(ownFileReport(good.reportUrl, {})).toBeNull();
  });
  it("tells a file that cannot be graded from one to try again, and from a service that is busy or away", async () => {
    expect(await answers(422, { error: "This PDF is password-protected.", code: "X" })).toEqual({ is: "refused", why: "This PDF is password-protected." });
    expect((await answers(400, { error: "URL not allowed", code: "URL_NOT_ALLOWED" })).is).toBe("later");
    expect((await answers(504, { error: "Timed out.", code: "TIMEOUT" })).is).toBe("later");
    expect(await answers(429, { error: "Slow down" }, { "retry-after": "120" })).toEqual({ is: "wait", ms: 120_000 });
    expect(await answers(503, { error: "Busy" }, { "retry-after": "999999" })).toEqual({ is: "wait", ms: 3_600_000 });
    expect((await answers(502, "<html>Bad gateway</html>")).is).toBe("wait");
    expect((await askGrade("https://files.test/a.pdf", { env, fetch: (async () => Promise.reject(new TypeError("fetch failed"))) as never })).is).toBe("wait");
  });
  it("takes a refused token for what it is, and not for a word about the file", async () => {
    expect((await answers(401, { error: "Unauthorized" })).is).toBe("wait");
    expect((await answers(403, { error: "Forbidden" })).is).toBe("wait");
  });
  it("sends no address but that of a file a scan could have found", () => {
    for (const yes of ["https://files.test/a.pdf", "http://agency.illinois.test/x/My%20Form.DOCX?v=2"]) expect(mayAsk(yes), yes).toBe(true);
    for (const no of ["http://169.254.169.254/latest/a.pdf", "http://2852039166/a.pdf", "http://0x7f.1/a.pdf", "http://[::1]/a.pdf", "http://localhost/a.pdf", "http://redis/a.pdf", "http://db.internal./a.pdf", "https://a.test:8443/a.pdf", "https://me:pw@a.test/a.pdf", "file:///etc/passwd.pdf", "https://a.test/admin", `https://a.test/${"x".repeat(3000)}.pdf`, "nonsense"]) expect(mayAsk(no), no.slice(0, 60)).toBe(false);
  });
  it("does not read an answer without end", async () => {
    expect((await answers(200, `{"x":"${"y".repeat(300_000)}"}`)).is).toBe("later");
  });
});

describe("keeping grades coming", () => {
  it("asks for one file at a time, waits when told to, and stops with the app", async () => {
    vi.useFakeTimers();
    try {
      const due = [{ id: 1, url: "https://files.test/a.pdf" }, { id: 2, url: "https://files.test/b.pdf" }];
      const kept: number[] = [];
      const said: unknown[] = [];
      let busy = true;
      const lib = { passNeeded: () => false, gradeDue: () => due[0] ?? null, keepGrade: (_: unknown, { id }: { id: number }) => (kept.push(id), due.shift()) };
      const end = keepGrades({ db: () => ({}) as never, lib: lib as never, say: (e) => said.push(e), ask: async () => (busy ? { is: "wait", ms: 120_000 } : { is: "refused", why: "x" }) });
      await vi.advanceTimersByTimeAsync(31_000);
      expect(kept).toEqual([]);
      expect(said).toHaveLength(1);
      busy = false;
      await vi.advanceTimersByTimeAsync(110_000);
      expect(kept).toEqual([]);
      await vi.advanceTimersByTimeAsync(11_000);
      expect(kept).toEqual([1]);
      end();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(kept).toEqual([1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not send the address of a file behind a site’s password, but one on another server it does", async () => {
    vi.useFakeTimers();
    const due = [{ id: 1, siteId: 7, url: "https://closed.test/a.pdf" }, { id: 2, siteId: 7, url: "https://files.test/b.pdf" }];
    const kept: unknown[] = [];
    const sent: string[] = [];
    const lib = { passNeeded: () => true, getSite: () => ({ base_url: "https://closed.test/docs/" }), gradeDue: () => due[0] ?? null, keepGrade: (_: unknown, { id }: { id: number }, got: { is: string }) => (kept.push([id, got.is]), due.shift()) };
    const end = keepGrades({ db: () => ({}) as never, lib: lib as never, say: () => {}, ask: async (address) => (sent.push(address), { is: "later", why: "x" }) });
    await vi.advanceTimersByTimeAsync(600_000);
    end();
    vi.useRealTimers();
    expect(sent).toEqual(["https://files.test/b.pdf"]);
    expect(kept).toEqual([[1, "refused"], [2, "later"]]);
  });
  it("does not let one file that brings the File Auditor down hold up the rest", async () => {
    vi.useFakeTimers();
    try {
      const due = [1, 2];
      const kept: unknown[] = [];
      const lib = { passNeeded: () => false, gradeDue: () => (due[0] ? { id: due[0], url: `https://files.test/${due[0]}.pdf` } : null), keepGrade: (_: unknown, { id }: { id: number }, got: { is: string }) => (kept.push([id, got.is]), due.shift()) };
      const end = keepGrades({ db: () => ({}) as never, lib: lib as never, say: () => undefined, ask: async (url) => (url.includes("/1.") ? { is: "wait", ms: 60_000 } : { is: "refused", why: "x" }) });
      await vi.advanceTimersByTimeAsync(300_000);
      expect(kept).toEqual([[1, "later"], [2, "refused"]]);
      end();
    } finally {
      vi.useRealTimers();
    }
  });
});
