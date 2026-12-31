import { createHash } from "node:crypto";
import config from "../../../a11yblick.config.ts";
import type { PageResult } from "@a11yblick/scan-core";
import type { Db } from "./open.ts";
import { stored, storedPairs } from "./stored.ts";

// The scan ledger (design §9.1): what every scan found on every page, written
// once and never changed, so that a result can be shown to someone who was
// not there.
//
// Each entry carries the hash of the one before it. Changing, removing or
// inserting an entry breaks every hash after it, and `verifyLedger` says
// where. That makes the record tamper-evident, not tamper-proof: someone who
// controls the server can rewrite the whole chain. Two things answer that.
// The web app copies the newest hash into the accounts database (which the
// worker cannot open) as scans finish, and a verification compares the chain
// with every such checkpoint. And the newest hash is printed on each record
// and export: a copy held by someone else pins everything before it.
//
// Entries are kept for `retention.ledgerYears`, whatever happens to the site,
// the page or the scan they describe. The database refuses to change one, and
// refuses to delete one younger than that.

export const LEDGER_YEARS: number = config.retention.ledgerYears;
export const GENESIS = "0".repeat(64);

export type LedgerKind = "page" | "scan" | "review";

export interface LedgerRow {
  seq: number;
  at: string;
  kind: LedgerKind;
  siteId: number;
  scanId: number | null;
  url: string | null;
  entry: string;
  prevHash: string;
  hash: string;
}

/** What an entry's hash is made from: every column of its row but the hash itself. */
export interface Hashed {
  prevHash: string;
  seq: number;
  at: string;
  kind: string;
  siteId: number;
  scanId: number | null;
  url: string | null;
  entry: string;
}

/**
 * The hash of one entry. It covers the whole row, the columns it is found by
 * included (site, scan, page address), so that none can be changed apart from
 * the entry; and it is made from a JSON array, so that no two different rows
 * can be written as the same text.
 */
export const entryHash = (e: Hashed): string => createHash("sha256").update(JSON.stringify([e.prevHash, e.seq, e.at, e.kind, e.siteId, e.scanId, e.url, e.entry])).digest("hex");

const siteOf = (db: Db, siteId: number) => {
  const site = db.prepare("select name, base_url from sites where id = ?").get(siteId) as { name: string; base_url: string } | undefined;
  return { id: siteId, name: site?.name ?? "", address: site?.base_url ?? "" };
};

function append(db: Db, kind: LedgerKind, siteId: number, scanId: number | null, url: string | null, body: Record<string, unknown>, at: string): void {
  const head = db.prepare("select seq, hash from scan_ledger order by seq desc limit 1").get() as { seq: number; hash: string } | undefined;
  const seq = (head?.seq ?? 0) + 1;
  const prev = head?.hash ?? GENESIS;
  const entry = JSON.stringify(body);
  db.prepare("insert into scan_ledger (seq, at, kind, site_id, scan_id, url, entry, prev_hash, hash) values (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(seq, at, kind, siteId, scanId, url, entry, prev, entryHash({ prevHash: prev, seq, at, kind, siteId, scanId, url, entry }));
}

const CODE: Record<string, string> = { failed: "F", passed: "P", cantTell: "?", notApplicable: "-", noRule: "x", needsReview: "?" };

/** What one scan found on one page. Called inside the transaction that stores the page. */
export function ledgerPage(db: Db, siteId: number, scanId: number, page: PageResult, at: string): void {
  const scored = page.status === "scanned" && page.score;
  append(
    db,
    "page",
    siteId,
    scanId,
    page.url,
    {
      site: siteOf(db, siteId),
      scan: scanId,
      url: page.url,
      status: page.status,
      reason: page.statusReason,
      httpStatus: page.httpStatus,
      contentHash: page.contentHash ?? null,
      versions: page.versions,
      // Only a page with the status "scanned" has a result (AGENTS.md rule 3).
      result: scored
        ? {
            passed: page.score!.passed,
            failed: page.score!.failed,
            needsReview: page.score!.needsReview,
            notApplicable: page.score!.notApplicable,
            // success criterion → P passed, F failed, ? needs review
            criteria: Object.fromEntries(page.score!.criteria.filter((c) => c.outcome !== "notApplicable").map((c) => [c.criterion, CODE[c.outcome]])),
            // success criterion → [Alfa's outcome, elements Alfa failed, axe-core's outcome, elements axe-core failed]
            engines: Object.fromEntries(page.engineComparison.map((c) => [c.criterion, [CODE[c.alfa.outcome] ?? c.alfa.outcome, c.alfa.failed, CODE[c.axe.outcome] ?? c.axe.outcome, c.axe.failed]])),
            // every failure that counts toward the score: the check, its criteria, who found it, on how many elements
            failures: failures(page),
            // Frames that gave no content: a criterion can be failed here by what an earlier scan found in one.
            ...(page.framesUnread?.length ? { framesUnread: page.framesUnread } : {}),
          }
        : null,
    },
    at,
  );
}

function failures(page: PageResult): { check: string; criteria: string[]; foundBy: string[]; elements: number }[] {
  const by = new Map<string, { check: string; criteria: string[]; foundBy: Set<string>; elements: number }>();
  for (const f of page.findings) {
    if (f.outcome !== "failed" || !f.scored) continue;
    const row = by.get(f.check) ?? { check: f.check, criteria: f.criteria, foundBy: new Set<string>(), elements: 0 };
    for (const engine of f.foundBy) row.foundBy.add(engine);
    row.elements++;
    by.set(f.check, row);
  }
  return [...by.values()].sort((a, b) => a.check.localeCompare(b.check)).map((row) => ({ check: row.check, criteria: row.criteria, foundBy: [...row.foundBy].sort(), elements: row.elements }));
}

export interface LedgerScore {
  score: number | null;
  passed: number;
  failed: number;
  /** checks no engine passed or failed for certain: those that wait, and those a person settled */
  needsReview: number;
  /** of these, the ones that wait for a person: score = passed / (passed + failed + waiting). Not in entries from before 1.0.45 */
  waiting: number;
  pagesIncluded: number;
  pagesExcluded: number;
  falsePositives: number;
  /** why it is held at 99.9 at most although nothing failed, in one word (design §7.2); null when nothing holds it */
  held: string | null;
  /** the version of the formula that worked it out */
  formula: string;
}

/** A scan ended, and (when it completed) the score it settled. */
export function ledgerScan(db: Db, scanId: number, score: LedgerScore | null, at: string): void {
  const scan = db.prepare("select site_id, type, trigger, state, started_at, finished_at, pages_found, pages_done, status_counts, engine_versions, rule_map_version, formula_version from scans where id = ?").get(scanId) as
    | { site_id: number; type: string; trigger: string; state: string; started_at: string; finished_at: string | null; pages_found: number; pages_done: number; status_counts: string; engine_versions: string | null; rule_map_version: string | null; formula_version: string | null }
    | undefined;
  if (!scan) return;
  const byStatus = JSON.parse(scan.status_counts || "{}") as Record<string, number>;
  append(
    db,
    "scan",
    scan.site_id,
    scanId,
    null,
    {
      site: siteOf(db, scan.site_id),
      scan: scanId,
      type: scan.type,
      trigger: scan.trigger,
      state: scan.state,
      startedAt: scan.started_at,
      finishedAt: scan.finished_at,
      pagesFound: scan.pages_found,
      // Until 1.0.45 `pagesRead` held the pages tried.
      pagesTried: scan.pages_done,
      pagesRead: byStatus.scanned ?? 0,
      pagesByStatus: byStatus,
      versions: { engines: scan.engine_versions, ruleMap: scan.rule_map_version, formula: scan.formula_version },
      score,
    },
    at,
  );
}

/** The score moved because a person decided something (a false positive), not because of a scan. */
export function ledgerReview(db: Db, siteId: number, note: string | null, score: LedgerScore, at: string): void {
  append(db, "review", siteId, null, null, { site: siteOf(db, siteId), note, score }, at);
}

// ------------------------------------------------------------------ reading

const row = (r: { seq: number; at: string; kind: LedgerKind; site_id: number; scan_id: number | null; url: string | null; entry: string; prev_hash: string; hash: string }): LedgerRow => ({ seq: r.seq, at: r.at, kind: r.kind, siteId: r.site_id, scanId: r.scan_id, url: r.url, entry: r.entry, prevHash: r.prev_hash, hash: r.hash });

export interface LedgerFilter {
  siteId?: number;
  scanId?: number;
  kind?: LedgerKind;
  /** a page's address, exactly */
  url?: string;
  /** ISO dates, inclusive */
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

/** The filter as SQL: conditions to join with "and", and their arguments. */
function conditions(filter: LedgerFilter): { where: string[]; args: (string | number)[] } {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (filter.siteId !== undefined) (where.push("site_id = ?"), args.push(filter.siteId));
  if (filter.scanId !== undefined) (where.push("scan_id = ?"), args.push(filter.scanId));
  if (filter.kind) (where.push("kind = ?"), args.push(filter.kind));
  if (filter.url) (where.push("url = ?"), args.push(filter.url));
  if (filter.from) (where.push("at >= ?"), args.push(filter.from));
  if (filter.to) (where.push("at <= ?"), args.push(filter.to.length === 10 ? `${filter.to}T23:59:59.999Z` : filter.to));
  return { where, args };
}

const whereSql = (where: string[]) => (where.length ? `where ${where.join(" and ")}` : "");

export function ledgerEntries(db: Db, filter: LedgerFilter = {}): { total: number; rows: LedgerRow[] } {
  const { where, args } = conditions(filter);
  const sql = whereSql(where);
  const total = (db.prepare(`select count(*) as n from scan_ledger ${sql}`).get(...args) as { n: number }).n;
  const rows = db.prepare(`select * from scan_ledger ${sql} order by seq desc limit ? offset ?`).all(...args, Math.min(Math.max(filter.limit ?? 100, 1), 5000), Math.max(filter.offset ?? 0, 0)) as unknown as Parameters<typeof row>[0][];
  return { total, rows: rows.map(row) };
}

/**
 * Every entry the filter takes, newest first, read `size` at a time; its limit
 * and offset are not used. Each part goes on below the last entry of the part
 * before, so that it reads only its own rows, and an entry written or removed
 * between two parts neither repeats another nor hides one. Each part is a
 * query of its own: a slow download holds no snapshot of the database open.
 */
export function* eachLedgerEntry(db: Db, filter: LedgerFilter = {}, size = 1000): Generator<LedgerRow, void, undefined> {
  const { where, args } = conditions(filter);
  for (let last: number | null = null; ; ) {
    const below: number[] = last === null ? [] : [last];
    const rows = db.prepare(`select * from scan_ledger ${whereSql(last === null ? where : [...where, "seq < ?"])} order by seq desc limit ?`).all(...args, ...below, size) as unknown as Parameters<typeof row>[0][];
    for (const r of rows) yield row(r);
    if (rows.length < size) return;
    last = rows[rows.length - 1]!.seq;
  }
}

export const ledgerHead = (db: Db): { seq: number; hash: string; at: string } | null => (db.prepare("select seq, hash, at from scan_ledger order by seq desc limit 1").get() as { seq: number; hash: string; at: string } | undefined) ?? null;

/** The newest entry about one site: what a report of that site refers to. It says nothing of any other site's activity. */
export const ledgerHeadFor = (db: Db, siteId: number): { seq: number; hash: string; at: string } | null =>
  (db.prepare("select seq, hash, at from scan_ledger where site_id = ? order by seq desc limit 1").get(siteId) as { seq: number; hash: string; at: string } | undefined) ?? null;

export interface LedgerCheck {
  ok: boolean;
  entries: number;
  first: { seq: number; at: string } | null;
  head: { seq: number; hash: string; at: string } | null;
  /** the first entry whose hash, or whose link to the one before, does not hold */
  brokenAt: { seq: number; why: string } | null;
  /** checkpoints kept outside this database that were compared, and the first that disagrees */
  checkpoints: number;
  checkpointMismatch: { seq: number; why: string } | null;
}

/**
 * Recompute every hash, in order. `checkpoints` are (seq, hash, at) rows kept
 * where the writer of this database cannot reach (auth.ledgerCheckpoints);
 * their times are the trusted ones.
 *
 * The oldest entries may have been removed by retention. That is accepted
 * only on evidence: a ledger that does not begin at its first entry must be
 * vouched for by a checkpoint of a removed entry that is itself older than
 * the retention period, and no checkpoint younger than that may be missing.
 * Without such evidence a ledger with its beginning cut off does not verify.
 */
export function verifyLedger(db: Db, checkpoints: { seq: number; hash: string; at?: string }[] = [], now: Date = new Date()): LedgerCheck {
  const known = new Map(checkpoints.map((c) => [c.seq, c.hash]));
  const out: LedgerCheck = { ok: true, entries: 0, first: null, head: null, brokenAt: null, checkpoints: 0, checkpointMismatch: null };
  let prev: { seq: number; hash: string } | null = null;
  const seen = new Set<number>();
  type Row = { seq: number; at: string; kind: string; site_id: number; scan_id: number | null; url: string | null; entry: string; prev_hash: string; hash: string };
  for (const r of db.prepare("select seq, at, kind, site_id, scan_id, url, entry, prev_hash, hash from scan_ledger order by seq").iterate() as IterableIterator<Row>) {
    out.entries++;
    out.first ??= { seq: r.seq, at: r.at };
    if (!out.brokenAt) {
      if (prev && r.seq !== prev.seq + 1) out.brokenAt = { seq: r.seq, why: `entries ${prev.seq + 1} to ${r.seq - 1} are missing` };
      else if (prev && r.prev_hash !== prev.hash) out.brokenAt = { seq: r.seq, why: "it does not follow from the entry before it" };
      else if (!prev && r.seq === 1 && r.prev_hash !== GENESIS) out.brokenAt = { seq: r.seq, why: "the first entry does not start the chain" };
      else if (entryHash({ prevHash: r.prev_hash, seq: r.seq, at: r.at, kind: r.kind, siteId: r.site_id, scanId: r.scan_id, url: r.url, entry: r.entry }) !== r.hash) out.brokenAt = { seq: r.seq, why: "its content does not match its hash" };
    }
    const expected = known.get(r.seq);
    if (expected !== undefined) {
      seen.add(r.seq);
      out.checkpoints++;
      if (expected !== r.hash && !out.checkpointMismatch) out.checkpointMismatch = { seq: r.seq, why: "it is not the entry that was recorded when it was written" };
    }
    prev = { seq: r.seq, hash: r.hash };
    out.head = { seq: r.seq, hash: r.hash, at: r.at };
  }
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - LEDGER_YEARS);
  const old = (c: { at?: string }) => c.at !== undefined && c.at < cutoff.toISOString();
  // A checkpoint whose entry is gone. Only retention removes entries, and only old ones.
  if (!out.checkpointMismatch) {
    const missing = checkpoints.filter((c) => !seen.has(c.seq) && !old(c)).sort((a, b) => a.seq - b.seq)[0];
    if (missing) out.checkpointMismatch = { seq: missing.seq, why: "an entry recorded when it was written is no longer in the ledger" };
  }
  // A ledger that does not begin at its first entry, with nothing to show that retention removed the rest.
  if (!out.brokenAt && out.first && out.first.seq > 1 && !checkpoints.some((c) => c.seq < out.first!.seq && old(c))) out.brokenAt = { seq: out.first.seq, why: `entries 1 to ${out.first.seq - 1} are missing, and nothing shows they were old enough to remove` };
  // An empty ledger where entries were recorded.
  if (!out.brokenAt && out.entries === 0 && checkpoints.some((c) => !old(c))) out.brokenAt = { seq: 1, why: "the ledger is empty, and entries were recorded" };
  out.ok = !out.brokenAt && !out.checkpointMismatch;
  return out;
}

export interface LedgerComparison {
  ok: boolean;
  /** pages whose latest result, the one the score is made of, was compared */
  pages: number;
  same: number;
  /** results from before the ledger's first entry: nothing to compare them with */
  before: number;
  differing: number;
  /** the first of those that differ */
  differ: { url: string; siteId: number; scanId: number; why: string; criteria: string[] }[];
}

type PageEntry = { result: { passed: number; failed: number; needsReview: number; criteria: Record<string, string> } | null };

/**
 * Compare the results the scores are made of with what the ledger recorded
 * when each page was scanned. A whole ledger alone shows nothing about the
 * screens: whoever can write to the database can change a stored result and
 * leave the ledger as it was. The ledger says which result should stand: the
 * newest one of a scan that it records as completed. So a result that was
 * removed, or whose scan was called off afterwards, is found too. What cannot
 * be read differs. A person's decisions are not in this: they are kept beside
 * the result, never in it. `breathe` lets other work go first.
 */
export async function compareWithLedger(db: Db, breathe: () => Promise<void> = () => new Promise((resolve) => setImmediate(resolve))): Promise<LedgerComparison> {
  const out: LedgerComparison = { ok: true, pages: 0, same: 0, before: 0, differing: 0, differ: [] };
  const first = db.prepare("select scan_id from scan_ledger where scan_id is not null order by seq limit 1").get() as { scan_id: number } | undefined;
  const done = new Set<string>();
  // The number of a deleted site's scan can be given again, so a scan is known by its site too.
  // A scan's last entry is that of its end. One still running has none, and is asked about again: it may end meanwhile.
  const lastOf = db.prepare("select kind, entry from scan_ledger where scan_id = ? and +site_id = ? order by seq desc limit 1");
  const completed = (scanId: number, siteId: number): boolean => {
    if (done.has(`${scanId}/${siteId}`)) return true;
    const last = lastOf.get(scanId, siteId) as { kind: string; entry: string } | undefined;
    if (last?.kind !== "scan" || (stored(last.entry) as { state?: string } | null)?.state !== "completed") return false;
    done.add(`${scanId}/${siteId}`);
    return true;
  };
  // The same row the score reads (scorePages): of the completed scans, the newest.
  const shown = db.prepare(
    "select r.scan_id, r.pairs, r.passed, r.failed, r.needs_review from page_results r join scans s on s.id = r.scan_id where r.page_id = ? and s.state = 'completed' order by r.scan_id desc limit 1",
  );
  // "+": by address, of which there are few entries, and not through all of the site's.
  const entries = db.prepare("select scan_id, entry from scan_ledger where url = ? and +site_id = ? and kind = 'page' order by seq desc");
  const asked = db.prepare("select 1 from review_items where id = ? and page_id = ?");
  const recorded = (siteId: number, url: string): { scan: number; entry: PageEntry["result"] | "unreadable" } | null => {
    for (const e of entries.iterate(url, siteId) as IterableIterator<{ scan_id: number; entry: string }>) {
      if (!completed(e.scan_id, siteId)) continue;
      const read = stored(e.entry) as PageEntry | null;
      if (read === null || typeof read !== "object" || (read.result && typeof read.result.criteria !== "object")) return { scan: e.scan_id, entry: "unreadable" };
      if (read.result) return { scan: e.scan_id, entry: read.result };
    }
    return null;
  };
  const differs = (page: { url: string; siteId: number }, scanId: number, why: string, criteria: string[] = []) => {
    if (++out.differing <= 20) out.differ.push({ ...page, scanId, why, criteria });
  };
  const pages = db.prepare("select p.id, p.url, p.site_id as siteId from pages p join sites t on t.id = p.site_id where t.deleting_at is null order by p.id").all() as { id: number; url: string; siteId: number }[];
  for (const [n, { id, ...page }] of pages.entries()) {
    if (n % 25 === 24) await breathe();
    const r = shown.get(id) as { scan_id: number; pairs: string; passed: number; failed: number; needs_review: number } | undefined;
    const kept = recorded(page.siteId, page.url);
    if (!r && !kept) continue; // never read
    out.pages++;
    if (!kept) {
      if (first && r!.scan_id < first.scan_id) out.before++;
      else differs(page, r!.scan_id, "no scan recorded this result");
      continue;
    }
    if (!r || r.scan_id !== kept.scan) {
      differs(page, kept.scan, "the newest result that a scan recorded is not the one that is shown");
      continue;
    }
    const pairs = storedPairs(r.pairs);
    if (!pairs || kept.entry === "unreadable" || !kept.entry) {
      differs(page, r.scan_id, "the result cannot be read");
      continue;
    }
    const then = kept.entry;
    // Whatever the score would leave out because it cannot read it is missing here, and so differs.
    const criteria = [...new Set([...Object.keys(pairs), ...Object.keys(then.criteria)])].filter((c) => {
      const now = pairs[c] ? CODE[pairs[c].outcome] : undefined;
      if (now === then.criteria[c] || (now === "-" && then.criteria[c] === undefined)) return false;
      // A question that stands from an earlier scan, about a check this scan had no answer for.
      if (now === "?" && then.criteria[c] === undefined && (pairs[c]!.asks ?? []).some((item) => asked.get(item, id))) return false;
      // A question beside a pass is stored as the pass and the question, which has to be one about this page.
      return !(then.criteria[c] === "?" && now === "P" && (pairs[c]!.asks ?? []).some((item) => asked.get(item, id)));
    });
    if (criteria.length > 0) differs(page, r.scan_id, "a test has another outcome than the scan recorded", criteria);
    else if (then.passed !== r.passed || then.failed !== r.failed || then.needsReview !== r.needs_review) differs(page, r.scan_id, "the counts are not those the scan recorded");
    else out.same++;
  }
  await breathe();
  // Pages that a completed scan recorded and that are no longer in the database at all.
  const gone = db
    .prepare("select distinct l.site_id as siteId, l.url from scan_ledger l join sites t on t.id = l.site_id where l.kind = 'page' and t.deleting_at is null and not exists (select 1 from pages p where p.site_id = l.site_id and p.url = l.url)")
    .all() as { siteId: number; url: string }[];
  for (const page of gone) {
    const kept = recorded(page.siteId, page.url);
    if (!kept) continue;
    out.pages++;
    differs({ url: page.url, siteId: page.siteId }, kept.scan, "a page that a scan recorded is no longer in the database");
  }
  out.ok = out.differing === 0;
  return out;
}

/** Remove entries older than the retention limit. The database's own trigger refuses anything younger. */
export function pruneLedger(db: Db, now: Date = new Date()): number {
  db.prepare("update ledger_policy set keep_years = ? where id = 1").run(LEDGER_YEARS);
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - LEDGER_YEARS);
  return Number(db.prepare("delete from scan_ledger where at < ?").run(cutoff.toISOString()).changes);
}

export const LEDGER_HEADER = ["Entry", "Written (UTC)", "Kind", "Site", "Site address", "Scan", "Page address", "Page status", "Passed", "Failed", "Needs review", "Score", "Waiting for a person", "Formula", "Failing checks", "Engines", "Hash", "Hash of the entry before"];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** What an entry says; null when its text is not what a11yblick writes. */
export function ledgerEntryOf(r: LedgerRow): Record<string, unknown> | null {
  try {
    const read: unknown = JSON.parse(r.entry);
    if (!isRecord(read)) return null;
    // The parts a screen or the download looks inside, where there are any.
    for (const part of [read.site, read.result, read.score, read.versions]) if (part !== undefined && part !== null && !isRecord(part)) return null;
    if (isRecord(read.result) && !(Array.isArray(read.result.failures) && read.result.failures.every((f) => isRecord(f) && Array.isArray(f.criteria)))) return null;
    return read;
  } catch {
    return null;
  }
}

/** One row of the ledger as a spreadsheet shows it. The entry itself is the JSON in the database. */
export function ledgerCsvRow(r: LedgerRow): (string | number | null)[] {
  // One that does not read is shown as that, so that it cannot hold up the rest: the check of the chain names it.
  const e = (ledgerEntryOf(r) ?? { state: "unreadable entry" }) as { site?: { name: string; address: string }; status?: string; state?: string; result?: { passed: number; failed: number; needsReview: number; failures: { check: string; criteria: string[]; elements: number }[] } | null; score?: LedgerScore | null; versions?: { engines?: unknown; alfa?: string; axe?: string } };
  const engines = e.versions ? (typeof e.versions.engines === "string" ? e.versions.engines : [e.versions.alfa && `alfa ${e.versions.alfa}`, e.versions.axe && `axe ${e.versions.axe}`].filter(Boolean).join(" / ")) : "";
  return [
    r.seq,
    r.at,
    r.kind,
    e.site?.name ?? "",
    e.site?.address ?? "",
    r.scanId,
    r.url,
    e.status ?? e.state ?? "",
    e.result?.passed ?? e.score?.passed ?? null,
    e.result?.failed ?? e.score?.failed ?? null,
    e.result?.needsReview ?? e.score?.needsReview ?? null,
    e.score?.score ?? null,
    e.score?.waiting ?? null,
    e.score?.formula ?? "",
    e.result ? e.result.failures.map((f) => `${f.check} [${f.criteria.join(" ")}] ×${f.elements}`).join("; ") : "",
    engines,
    r.hash,
    r.prevHash,
  ];
}
