// The security audits, written into the README from security/audits.json.
//
//   node scripts/audits-sync.ts           write the README's section
//   node scripts/audits-sync.ts --check   say whether it is in step (pnpm test runs this)
//   node scripts/audits-sync.ts --due     say whether code has changed since the last audit
//
// The same file feeds the app's Security page and a11yblick.com/security/, so
// the three cannot disagree. Newest first; the newest is open, the others
// are folded.
import { ACCOUNT, standing } from "../security/account.ts";
import type { Account } from "../security/account.ts";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface Finding {
  id: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Informational";
  title: string;
  finding: string;
  mitigation: string;
  status: "Fixed" | "Mitigated" | "Accepted" | "Open";
  where: string;
}
/** What the audit says of the app as a whole, for a manager or an auditor (every audit from the sixth on). */
export interface Assessment {
  /** shown first, above any finding: what the app is built to do that a doubtful reader would want, and the file that shows it */
  purpose: { lead: string; points: { title: string; what: string; where: string }[]; limit: string };
  summary: string;
  /** what is especially good or unusual, why it matters, and the file that shows it */
  strengths: { title: string; what: string; where: string }[];
  /** the worries a reader brings, answered plainly */
  concerns: { concern: string; answer: string }[];
  /** safe today, and to be looked into */
  watch: { title: string; now: string; next: string }[];
}
export interface Audit {
  id: string;
  date: string;
  /** when the commit named in `fixed` was made */
  fixedAt?: string;
  number: number;
  title: string;
  /** the commit that was audited, and the one that carries the fixes */
  audited: string;
  fixed: string | null;
  scope: string;
  method: string;
  result: string;
  findings: Finding[];
  held: string[];
  account: Account;
  assessment?: Assessment;
}

const root = fileURLToPath(new URL("../", import.meta.url));
export const AUDITS_FILE = `${root}security/audits.json`;
const README = `${root}README.md`;
const START = "<!-- audits:start (written by pnpm audits:sync from security/audits.json; do not edit by hand) -->";
const END = "<!-- audits:end -->";

export const loadAudits = (): Audit[] => [...(JSON.parse(readFileSync(AUDITS_FILE, "utf8")) as { audits: Audit[] }).audits].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
export const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
export const tally = (audit: Audit) => {
  const count = (severity: string) => audit.findings.filter((f) => f.severity === severity).length;
  const open = audit.findings.filter((f) => f.status === "Open").length;
  return { critical: count("Critical"), high: count("High"), medium: count("Medium"), low: count("Low"), informational: count("Informational"), open };
};

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** A path as a link to the file; anything else as it is. */
const sources = (where: string) => where.split(",").map((part) => part.trim()).filter(Boolean).map((file) => (/^[\w@.\-\[\]/]+$/.test(file) ? `[\`${file}\`](${file.replace(/\[/g, "%5B").replace(/\]/g, "%5D")})` : file)).join(", ");

function purposeSection({ purpose: p }: Assessment): string {
  return `**Purpose, evidence and limits of the score**

${p.lead}

${p.points.map((s) => `- **${s.title}.** ${s.what} (${sources(s.where)})`).join("\n")}

${p.limit}

**What this audit found**

`;
}

function assessmentSection(a: Assessment): string {
  return `**Overall security assessment, for managers and auditors**

${a.summary}

*What is especially strong or unusual*

${a.strengths.map((s) => `- **${s.title}.** ${s.what} (${sources(s.where)})`).join("\n")}

*Questions a careful reader asks*

${a.concerns.map((c) => `- **${c.concern}** ${c.answer}`).join("\n")}

*Safe today, and worth looking into*

| What | How it stands | What would make it better |
|---|---|---|
${a.watch.map((w) => `| **${cell(w.title)}** | ${cell(w.now)} | ${cell(w.next)} |`).join("\n")}

`;
}

/** The audit's own summary, first in its block. */
const accountSection = (audit: Audit): string => `**Summary of this audit.** ${standing(audit.findings)}

${ACCOUNT.map(({ part, title }) => `**${title}** ${audit.account[part]}`).join("\n\n")}${audit.account.since ? `\n\n**Since then:** ${audit.account.since}` : ""}

*Written on ${day(audit.account.written)}${audit.account.written === audit.date ? "" : ", from the record of this audit"}. “Unusual” is the project’s own judgment; it has made no survey of similar software.*`;

/** When the fixes were committed, in UTC: the README and the public site have no reader's time zone. */
export const committed = (audit: { fixedAt?: string }): string => (audit.fixedAt ? `, committed ${day(audit.fixedAt.slice(0, 10))} at ${audit.fixedAt.slice(11, 16)} UTC` : "");

export function readmeSection(audits: Audit[]): string {
  const blocks = audits.map((audit, i) => {
    const t = tally(audit);
    const rows = audit.findings.map((f) => `| ${f.id} | ${f.severity} | **${cell(f.title)}.** ${cell(f.finding)} | ${cell(f.mitigation)} | ${f.status} |`).join("\n");
    return `<details${i === 0 ? " open" : ""}>
<summary><strong>${day(audit.date)}: ${audit.title}</strong> (${t.critical} critical, ${t.high} high, ${t.medium} medium, ${t.low} low, ${t.informational} informational; ${t.open} open)</summary>

${accountSection(audit)}

${audit.assessment ? purposeSection(audit.assessment) : ""}${audit.result}

${audit.assessment ? assessmentSection(audit.assessment) : ""}- **Audited:** commit \`${audit.audited}\`${audit.fixed ? `; fixes in \`${audit.fixed}\`${committed(audit)}` : ""}
- **Scope:** ${audit.scope}
- **Method:** ${audit.method}

| # | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
${rows}

**What was attacked and held:**

${audit.held.map((line) => `- ${line}`).join("\n")}

</details>`;
  });
  return `${START}\n\n${blocks.join("\n\n")}\n\n${END}`;
}

export function inStep(): boolean {
  const readme = readFileSync(README, "utf8");
  return readme.includes(readmeSection(loadAudits()));
}

/** Files changed since the last audit's commit; null when git cannot say. */
export function changedSince(audit: Audit): string[] | null {
  const from = audit.fixed ?? audit.audited;
  const diff = spawnSync("git", ["diff", "--name-only", `${from}..HEAD`, "--", ".", ":!CHANGELOG.md", ":!README.md", ":!docs", ":!security", ":!.github/assets"], { cwd: root, encoding: "utf8" });
  return diff.status === 0 ? diff.stdout.split("\n").filter(Boolean) : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const audits = loadAudits();
  if (process.argv.includes("--due")) {
    const last = audits[0]!;
    const changed = changedSince(last);
    const days = Math.floor((Date.now() - new Date(`${last.date}T12:00:00Z`).getTime()) / 86_400_000);
    if (changed === null) {
      console.log(`Cannot compare with the last audit (${last.date}): its commit is not in this checkout.`);
      process.exit(2);
    }
    if (changed.length === 0) console.log(`No audit is due: no code has changed since the audit of ${last.date}.`);
    else if (days < 7) console.log(`Not due yet: ${changed.length} files have changed since the audit of ${last.date}, ${days} days ago.`);
    else {
      console.log(`A security audit is due: ${changed.length} files have changed since the audit of ${last.date}, ${days} days ago.`);
      process.exit(1);
    }
  } else if (process.argv.includes("--check")) {
    if (!inStep()) {
      console.error("README.md's security audits are out of step with security/audits.json. Run: pnpm audits:sync");
      process.exit(1);
    }
    console.log("The README's security audits are in step.");
  } else {
    const readme = readFileSync(README, "utf8");
    const a = readme.indexOf(START);
    const b = readme.indexOf(END);
    if (a < 0 || b < 0) throw new Error("README.md has no audits section to write into.");
    writeFileSync(README, readme.slice(0, a) + readmeSection(audits) + readme.slice(b + END.length));
    console.log(`README.md: ${audits.length} audit${audits.length === 1 ? "" : "s"} written.`);
  }
}
