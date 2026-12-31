import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT, BRIEF, standing } from "../../../security/account.ts";
import { inStep, loadAudits, loadBetween, readmeSection, tally } from "../../../scripts/audits-sync.ts";

// security/audits.json is the one record of the security audits. The README,
// the app's Security page and a11yblick.com/security/ are written from it.

describe("the security audits", () => {
  const audits = loadAudits();
  const between = loadBetween();

  it("are in the README as they are in the file", () => {
    expect(inStep(), "run `pnpm audits:sync` and commit the README").toBe(true);
  });

  it("are listed newest first, the newest open and the others folded", () => {
    expect(audits.length).toBeGreaterThan(0);
    const dates = audits.map((a) => a.date);
    expect(dates).toEqual([...dates].sort().reverse());
    const section = readmeSection(audits, between);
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

  it("each have a summary of their own: what was found, fixed and left, and how the app was protected that day", () => {
    for (const { part } of ACCOUNT) expect(new Set(audits.map((a) => a.account[part])).size, part).toBe(audits.length);
    for (const a of audits) {
      for (const { part } of ACCOUNT) {
        expect(a.account[part].length, `${a.id} ${part}`).toBeGreaterThan(90);
      }
      // What is still open is named in words, not only counted.
      for (const f of a.findings.filter((x) => x.status === "Open")) expect(a.account.left, a.id).toContain(`Finding ${f.id}`);
      expect(a.account.app, a.id).not.toMatch(/enterprise/i);
      expect(JSON.stringify(a.account)).not.toMatch(/\bcompliant\b|siteimprove|commercial-grade|unhackable|100% secure/i);
      const { length } = a.findings;
      expect(standing(a.findings)).toMatch(new RegExp(`^${length} findings: `));
    }
    // Every sentence belongs to one audit only.
    const sentences = audits.flatMap((a) => ACCOUNT.flatMap(({ part }) => a.account[part].split(/(?<=[.]) /).filter((x) => x.length > 60)));
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it("open with three short paragraphs, written for each audit, and leave the rest to the full record", () => {
    const readme = readmeSection(audits, between);
    for (const a of audits) {
      expect(a.brief, a.id).toHaveLength(BRIEF.length);
      expect(a.brief.join(" ").split(/\s+/).length, a.id).toBeLessThanOrEqual(170);
      for (const text of a.brief) expect(readme).toContain(text);
      expect(readme).not.toContain(a.account.app);
      expect(a.brief.join(" ")).not.toMatch(/\bcompliant\b|siteimprove|commercial-grade|enterprise|unhackable|100% secure/i);
    }
    const all = audits.flatMap((a) => a.brief);
    expect(new Set(all).size).toBe(all.length);
  });

  it("say of an addendum what it covered, which findings are its own and which version has the fixes", () => {
    const readme = readmeSection(audits, between);
    const added = audits.filter((a) => a.addendum);
    expect(added.length).toBeGreaterThan(0);
    for (const { id, findings, addendum: x } of added) {
      expect(findings.some((f) => f.id === x!.first), id).toBe(true);
      for (const commit of [x!.audited, x!.fixed]) expect(commit, id).toMatch(/^[0-9a-f]{7,40}$/);
      expect(x!.version, id).toMatch(/^\d+\.\d+\.\d+$/);
      expect(x!.brief.join(" ").split(/\s+/).length, id).toBeLessThanOrEqual(170);
      expect(x!.held.length, id).toBeGreaterThan(0);
      for (const text of x!.brief) expect(readme).toContain(text);
      for (const f of findings.slice(findings.findIndex((y) => y.id === x!.first))) for (const file of f.where.split(", ")) expect(existsSync(new URL(`../../../${file}`, import.meta.url)), file).toBe(true);
      expect(JSON.stringify(x)).not.toMatch(/\bcompliant\b|siteimprove|commercial-grade|enterprise|unhackable|100% secure/i);
    }
  });

  it("list apart what was found between audits, with what was done and where it stands", () => {
    const readme = readmeSection(audits, between);
    for (const b of between) {
      expect(b.fixed, b.id).toMatch(/^[0-9a-f]{7,40}$/);
      expect(b.brief.join(" ").split(/\s+/).length, b.id).toBeLessThanOrEqual(170);
      if (b.added !== undefined) {
        expect(b.added, b.id).toMatch(/^Added [A-Z][a-z]+ \d{1,2}, \d{4}: /);
        expect(b.added.split(/\s+/).length, b.id).toBeLessThanOrEqual(80);
        expect(readme).toContain(b.added);
      }
      expect(new Set(b.findings.map((f) => f.id)).size).toBe(b.findings.length);
      for (const f of b.findings) {
        expect(["Critical", "High", "Medium", "Low", "Informational"], f.id).toContain(f.severity);
        expect(["Fixed", "Mitigated", "Accepted", "Open"], f.id).toContain(f.status);
        for (const text of [f.finding, f.mitigation]) expect(readme).toContain(text);
        for (const file of f.where.split(", ")) expect(existsSync(new URL(`../../../${file}`, import.meta.url)), file).toBe(true);
      }
    }
  });

  it("leave no critical or high finding open", () => {
    for (const audit of [...audits, ...between]) for (const f of audit.findings) if (f.severity === "Critical" || f.severity === "High") expect(f.status, `${audit.id} ${f.id}`).not.toBe("Open");
    expect(tally(audits[0]!).open).toBe(audits[0]!.findings.filter((f) => f.status === "Open").length);
  });
});
