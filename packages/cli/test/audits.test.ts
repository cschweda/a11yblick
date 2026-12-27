import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT, standing } from "../../../security/account.ts";
import { inStep, loadAudits, readmeSection, tally } from "../../../scripts/audits-sync.ts";

// security/audits.json is the one record of the security audits. The README,
// the app's Security page and a11yblick.com/security/ are written from it.

describe("the security audits", () => {
  const audits = loadAudits();

  it("are in the README as they are in the file", () => {
    expect(inStep(), "run `pnpm audits:sync` and commit the README").toBe(true);
  });

  it("are listed newest first, the newest open and the others folded", () => {
    expect(audits.length).toBeGreaterThan(0);
    const dates = audits.map((a) => a.date);
    expect(dates).toEqual([...dates].sort().reverse());
    const section = readmeSection(audits);
    expect(section.match(/<details open>/g)).toHaveLength(1);
    expect(section.match(/<details/g)).toHaveLength(audits.length);
    expect(section.indexOf("<details open>")).toBe(section.indexOf("<details"));
  });

  it("say, for every finding, how severe it is, what was done and where it stands", () => {
    for (const audit of audits) {
      expect(audit.audited, audit.id).toMatch(/^[0-9a-f]{7,40}$/);
      // The time shown beside an audit is that of the commit with its fixes, on the day the audit bears.
      if (audit.fixed) expect(new Date(audit.fixedAt!).toLocaleDateString("en-CA", { timeZone: "America/Chicago" }), audit.id).toBe(audit.date);
      expect(new Set(audit.findings.map((f) => f.id)).size).toBe(audit.findings.length);
      for (const f of audit.findings) {
        expect(["Critical", "High", "Medium", "Low", "Informational"], f.id).toContain(f.severity);
        expect(["Fixed", "Mitigated", "Accepted", "Open"], f.id).toContain(f.status);
        for (const text of [f.title, f.finding, f.mitigation, f.where]) expect(text.length, f.id).toBeGreaterThan(0);
      }
    }
  });

  it("each end with an assessment of the whole app for managers and auditors, from the sixth on", () => {
    for (const { id, number, assessment: a } of audits.filter((x) => x.number >= 6)) {
      expect(a, id).toBeDefined();
      expect(a!.summary.length, id).toBeGreaterThan(200);
      expect(a!.purpose.lead.length, id).toBeGreaterThan(150);
      expect(a!.purpose.points.length, id).toBeGreaterThanOrEqual(5);
      // Persuasive only as long as it also says what a score does not show.
      expect(a!.purpose.limit.length, id).toBeGreaterThan(80);
      const readme = readmeSection(audits);
      expect(readme.indexOf(a!.purpose.lead), id).toBeLessThan(readme.indexOf(audits.find((x) => x.id === id)!.result));
      expect(a!.strengths.length, id).toBeGreaterThanOrEqual(5);
      expect(a!.concerns.length, id).toBeGreaterThanOrEqual(3);
      // An assessment with nothing left to look into is not one.
      expect(a!.watch.length, id).toBeGreaterThanOrEqual(3);
      for (const file of [...a!.strengths, ...a!.purpose.points].flatMap((s) => s.where.split(",").map((part) => part.trim()))) if (number === audits[0]!.number) expect(existsSync(new URL(`../../../${file}`, import.meta.url)), file).toBe(true);
      expect(JSON.stringify(a)).not.toMatch(/\bcompliant\b|siteimprove|commercial-grade|unhackable|100% secure/i);
    }
  });

  it("each have an assessment written for them, not the last one again", () => {
    const own = audits.flatMap((x) => (x.assessment ? [x.assessment] : []));
    for (const text of [own.map((a) => a.purpose.lead), own.map((a) => a.summary)]) expect(new Set(text).size).toBe(own.length);
  });

  it("each have a summary of their own: what was found, fixed and left, and what the whole app was worth that day", () => {
    const readme = readmeSection(audits);
    for (const { part } of ACCOUNT) expect(new Set(audits.map((a) => a.account[part])).size, part).toBe(audits.length);
    for (const a of audits) {
      for (const { part } of ACCOUNT) {
        expect(a.account[part].length, `${a.id} ${part}`).toBeGreaterThan(90);
        expect(readme).toContain(a.account[part]);
      }
      // What is still open is named in words, not only counted.
      for (const f of a.findings.filter((x) => x.status === "Open")) expect(a.account.left, a.id).toContain(`Finding ${f.id}`);
      expect(a.account.app, a.id).toMatch(/^(No|Not|Yes)\b/);
      expect(JSON.stringify(a.account)).not.toMatch(/\bcompliant\b|siteimprove|commercial-grade|unhackable|100% secure/i);
      const { length } = a.findings;
      expect(standing(a.findings)).toMatch(new RegExp(`^${length} findings: `));
    }
    // Every sentence belongs to one audit only.
    const sentences = audits.flatMap((a) => ACCOUNT.flatMap(({ part }) => a.account[part].split(/(?<=[.]) /).filter((x) => x.length > 60)));
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it("leave no critical or high finding open", () => {
    for (const audit of audits) for (const f of audit.findings) if (f.severity === "Critical" || f.severity === "High") expect(f.status, `${audit.id} ${f.id}`).not.toBe("Open");
    expect(tally(audits[0]!).open).toBe(audits[0]!.findings.filter((f) => f.status === "Open").length);
  });
});
