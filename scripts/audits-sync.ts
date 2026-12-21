// The security audits, written into the README from security/audits.json.
//
//   node scripts/audits-sync.ts           write the README's section
//   node scripts/audits-sync.ts --check   say whether it is in step (pnpm test runs this)
//   node scripts/audits-sync.ts --due     say whether code has changed since the last audit
//
// The same file feeds the app's Security page and a11yblick.com/security/, so
// the three cannot disagree. Newest first; the newest is open, the others
// are folded.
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
export interface Audit {
  id: string;
  date: string;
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

export function readmeSection(audits: Audit[]): string {
  const blocks = audits.map((audit, i) => {
    const t = tally(audit);
    const rows = audit.findings.map((f) => `| ${f.id} | ${f.severity} | **${cell(f.title)}.** ${cell(f.finding)} | ${cell(f.mitigation)} | ${f.status} |`).join("\n");
    return `<details${i === 0 ? " open" : ""}>
<summary><strong>${day(audit.date)}: ${audit.title}</strong> (${t.critical} critical, ${t.high} high, ${t.medium} medium, ${t.low} low, ${t.informational} informational; ${t.open} open)</summary>

${audit.result}

- **Audited:** commit \`${audit.audited}\`${audit.fixed ? `; fixes in \`${audit.fixed}\`` : ""}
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
