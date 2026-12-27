// Writes the values of a11yblick.config.ts into the files that cannot import
// it: compose files, the Dockerfile, rebuild.sh, the Caddy and Nginx
// configuration, deploy/.env.example, and the commands quoted in the docs.
//
//   pnpm config:sync           rewrite them
//   pnpm config:sync --check   change nothing; exit 1 if any of them differs
//
// `pnpm test` runs the check (packages/cli/test/config.test.ts), so a value
// changed in the config file and not synced, or changed by hand in one of
// these files, fails the tests.
//
// Each rule below names a file, the place in it, and the value that belongs
// there. A rule that finds no place to write is an error: if a file is
// reorganized, the rule has to be brought along, not silently skipped.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import config from "../a11yblick.config.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const { ports, containers, paths, retention, crawl, settings } = config;

interface Rule {
  /** what this place holds, for the error message */
  what: string;
  /** the place: group 1 is kept, the value follows it, group 2 is kept */
  at: RegExp;
  value: string | number;
  /** only inside this part of the file: a compose service or a Dockerfile stage */
  within?: RegExp;
  /** how many places must match (default 1) */
  times?: number;
}

/** One compose service: from its name to the next key at the same depth. */
const service = (name: string) => new RegExp(`\\n  ${name}:\\n[\\s\\S]*?(?=\\n  [a-z][a-z-]*:\\n|\\n[a-z]+:\\n|$)`);
/** One Dockerfile stage: from its FROM line to the next. */
const stage = (name: string) => new RegExp(`\\nFROM \\S+ AS ${name}\\n[\\s\\S]*?(?=\\nFROM |$)`);

const FILES: Record<string, Rule[]> = {
  "deploy/compose.base.yml": [
    { what: "the web app's published port", at: /("127\.0\.0\.1:\$\{A11YBLICK_PORT:-)\d+(\}:\d+")/, value: ports.web.host },
    { what: "the web app's port in its container", at: /("127\.0\.0\.1:\$\{A11YBLICK_PORT:-\d+\}:)\d+(")/, value: ports.web.container },
    { what: "the scan database path (web)", at: /(A11YBLICK_DB: )\S+()/, value: paths.container.db, within: service("web") },
    { what: "the accounts database path", at: /(A11YBLICK_ACCOUNTS_DB: )\S+()/, value: paths.container.accounts },
    { what: "web memory", at: /(\n    mem_limit: )\S+()/, value: containers.web.memory, within: service("web") },
    { what: "web process limit", at: /(\n    pids_limit: )\d+()/, value: containers.web.pids, within: service("web") },
    { what: "the scan database path (worker)", at: /(A11YBLICK_DB: )\S+()/, value: paths.container.db, within: service("worker") },
    { what: "the worker's way out", at: /(EGRESS_PROXY: http:\/\/egress-proxy:)\d+()/, value: ports.egressProxy },
    { what: "worker memory", at: /(mem_limit: \$\{WORKER_MEMORY:-)[^}]+(\})/, value: containers.worker.memory },
    { what: "worker shared memory", at: /(shm_size: )\S+()/, value: containers.worker.sharedMemory },
    { what: "worker /tmp", at: /(- \/tmp:size=)[^,]+(,)/, value: containers.worker.tmp },
    { what: "worker process limit", at: /(\n    pids_limit: )\d+()/, value: containers.worker.pids, within: service("worker") },
    { what: "worker processor share", at: /(cpu_shares: )\d+()/, value: containers.worker.cpuShares },
    { what: "worker stop grace", at: /(stop_grace_period: )\S+()/, value: containers.worker.stopGrace },
    { what: "egress proxy memory", at: /(\n    mem_limit: )\S+()/, value: containers.egressProxy.memory, within: service("egress-proxy") },
    { what: "egress proxy process limit", at: /(\n    pids_limit: )\d+()/, value: containers.egressProxy.pids, within: service("egress-proxy") },
    { what: "demo site memory", at: /(\n    mem_limit: )\S+()/, value: containers.demoSite.memory, within: service("demo-site") },
    { what: "the demo site's own address", at: /(DEMO_PUBLIC_URL: http:\/\/demo-site:)\d+()/, value: ports.demoSite.container },
    { what: "the demo site in the comment", at: /(EGRESS_ALLOW=demo-site:)\d+()/, value: ports.demoSite.container },
  ],
  "deploy/docker-compose.yml": [{ what: "Caddy memory", at: /(\n    mem_limit: )\S+()/, value: containers.caddy.memory, within: service("caddy") }],
  "deploy/Dockerfile": [
    { what: "egress proxy port", at: /(\nEXPOSE )\d+()/, value: ports.egressProxy, within: stage("egress-proxy") },
    { what: "egress proxy lookup threads", at: /(UV_THREADPOOL_SIZE=)\d+()/, value: containers.egressProxy.lookupThreads, within: stage("egress-proxy") },
    { what: "egress proxy health check", at: /(\.connect\()\d+(,)/, value: ports.egressProxy, within: stage("egress-proxy") },
    { what: "demo site port", at: /(\nEXPOSE )\d+()/, value: ports.demoSite.container, within: stage("demo-site") },
    { what: "demo site health check", at: /(fetch\('http:\/\/127\.0\.0\.1:)\d+(\/health'\))/, value: ports.demoSite.container, within: stage("demo-site") },
    { what: "the scan database path", at: /(A11YBLICK_DB=)\S+()/, value: paths.container.db, within: stage("base") },
    { what: "the web app's listener", at: /(NITRO_PORT=)\d+()/, value: ports.web.container, within: stage("web") },
    { what: "web port", at: /(\nEXPOSE )\d+()/, value: ports.web.container, within: stage("web") },
    { what: "web health check", at: /(fetch\('http:\/\/127\.0\.0\.1:)\d+(\/health'\))/, value: ports.web.container, within: stage("web") },
  ],
  "deploy/Caddyfile": [{ what: "where Caddy sends requests", at: /(reverse_proxy web:)\d+()/, value: ports.web.container }],
  "deploy/nginx-site.conf.template": [{ what: "where Nginx sends requests", at: /(proxy_pass http:\/\/127\.0\.0\.1:)\d+(;)/, value: ports.web.host }],
  "rebuild.sh": [
    { what: "the port asked for /health", at: /(PORT="\$\{A11YBLICK_PORT:-)\d+(\}")/, value: ports.web.host },
    { what: "backups kept", at: /(backup --to \/backups --keep )\d+()/, value: retention.backupsKept },
  ],
  "docs/install.md": [
    { what: "the port named in the install guide", at: /(The app listens on port )\d+( of)/, value: ports.web.host },
    { what: "the port named in the install guide", at: /(on the server uses )\d+(, set)/, value: ports.web.host },
    { what: "the demo site in the install guide", at: /(EGRESS_ALLOW=demo-site:)\d+()/, value: ports.demoSite.container },
  ],
  "docs/runbook.md": [
    { what: "the health command", at: /(curl -s http:\/\/127\.0\.0\.1:)\d+(\/health)/, value: ports.web.host },
    { what: "alert messages a day", at: /(its alerts send )\d+( messages a day)/, value: config.mail.alerts.atMostADay },
    { what: "when a quiet worker is reported", at: /(has not reported for over )\d+( minutes)/, value: crawl.workerSilentMinutes },
    { what: "nights kept", at: /(limited in number: )\d+( nights)/, value: retention.nightly.kept },
    { what: "backups kept", at: /(nights, and )\d+( from before updates)/, value: retention.backupsKept },
    { what: "a backup's time limit", at: /(it took more than )\d+( minutes)/, value: retention.nightly.timeoutMinutes },
  ],
  "docs/if-the-maintainer-is-unavailable.md": [
    { what: "the health command", at: /(curl -s http:\/\/127\.0\.0\.1:)\d+(\/health)/, value: ports.web.host },
  ],
  "docs/operations.md": [
    { what: "backups kept", at: /(backup --to \/backups --keep )\d+()/, value: retention.backupsKept },
    { what: "backups kept", at: /(before every update and keeps the newest )\d+( of those)/, value: retention.backupsKept },
    { what: "backups kept", at: /(nights, and the newest )\d+( taken before updates)/, value: retention.backupsKept },
    { what: "the nightly backup's hour", at: /(Every night at )\d+:\d\d(, in the instance's time zone)/, value: `${retention.nightly.hour}:${String(retention.nightly.minute).padStart(2, "0")}` },
    { what: "nights kept", at: /(The newest )\d+( sound ones are kept)/, value: retention.nightly.kept },
    { what: "nights kept", at: /(Backups: the newest )\d+( nights)/, value: retention.nightly.kept },
    { what: "when a backup is late", at: /(the newest is more than )\d+( hours old)/, value: retention.nightly.staleHours },
    { what: "when an off-site copy is late", at: /(the newest is more than )\d+( days old)/, value: retention.offsite.staleDays },
    { what: "off-site weeks kept", at: /(each of the last )\d+( weeks)/, value: retention.offsite.weeks },
    { what: "off-site months kept", at: /(each of the last )\d+( months are kept)/, value: retention.offsite.months },
    { what: "off-site copies kept", at: /(off-site, )\d+( weeks and)/, value: retention.offsite.weeks },
  ],
  "apps/web/dev/seed.ts": [{ what: "the demo site's port in the instructions", at: /(DEMO_PORT=)\d+()/, value: ports.demoSite.dev }],
};

/** deploy/.env.example, whole, from `settings`. */
export function envExample(): string {
  const head = [
    "# a11yblick: settings for this install. Copy to .env and fill in.",
    "# A key for an optional service is a secret: keep this file for its owner alone",
    "# (chmod 600 .env). What the app itself needs it makes on first start, and",
    "# keeps where only the web container can read it.",
    "#",
    "# This file is written from a11yblick.config.ts by `pnpm config:sync`.",
    "# To change a default or add a setting, change it there.",
  ];
  const body = settings.map((s) => [...s.about.map((line) => `# ${line}`), `${s.name}=${s.example}`].join("\n"));
  return [head.join("\n"), ...body].join("\n\n") + "\n";
}

function apply(text: string, rule: Rule, file: string): string {
  const write = (part: string) => {
    const global = new RegExp(rule.at.source, rule.at.flags.includes("g") ? rule.at.flags : rule.at.flags + "g");
    const found = [...part.matchAll(global)].length;
    const wanted = rule.times ?? 1;
    if (found !== wanted) throw new Error(`${file}: ${rule.what}: expected ${wanted} place${wanted === 1 ? "" : "s"}, found ${found}. Bring scripts/config-sync.ts along with the file.`);
    return part.replace(global, (_all, before: string, after: string) => `${before}${rule.value}${after}`);
  };
  if (!rule.within) return write(text);
  const scope = rule.within.exec(text);
  if (!scope) throw new Error(`${file}: ${rule.what}: the part of the file it belongs to was not found. Bring scripts/config-sync.ts along with the file.`);
  return text.slice(0, scope.index) + write(scope[0]) + text.slice(scope.index + scope[0].length);
}

/** What each file should contain. */
export function wanted(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [file, rules] of Object.entries(FILES)) {
    let text = readFileSync(ROOT + file, "utf8");
    for (const rule of rules) text = apply(text, rule, file);
    out.set(file, text);
  }
  out.set("deploy/.env.example", envExample());
  return out;
}

/** The files that do not hold what the config file says. */
export function drift(): string[] {
  return [...wanted()].filter(([file, text]) => readFileSync(ROOT + file, "utf8") !== text).map(([file]) => file);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes("--check");
  const differing = drift();
  if (check) {
    if (differing.length) {
      console.error(`Not in step with a11yblick.config.ts:\n${differing.map((f) => `  ${f}`).join("\n")}\nRun: pnpm config:sync`);
      process.exit(1);
    }
    console.log(`In step with a11yblick.config.ts: ${wanted().size} files.`);
  } else {
    const all = wanted();
    for (const file of differing) writeFileSync(ROOT + file, all.get(file)!);
    console.log(differing.length ? `Rewrote:\n${differing.map((f) => `  ${f}`).join("\n")}` : `Nothing to do: ${all.size} files already in step.`);
  }
}
