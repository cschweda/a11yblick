import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { finishScan, imagePages, ledgerEntries, markIssue, openDb, passMeasured, passSymbols, setPageAside, setVerdict, siteScore, startScan, storePage, upsertSite, verifyLedger, withdrawMeasured, withdrawSymbols } from "../src/index.ts";

// Settling a score (a scan that ends, a false positive, a verdict) holds up
// everything else in its process, and mostly the write lock too. The site's
// results are read once for it, and what is written is still the score, the
// ledger entry and the image count of the database as it stands.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;

interface Page {
  status?: string;
  fails?: string[];
  asks?: string[];
  /** an image described by its file name, or one full of text */
  image?: "file" | "text";
  /** a question about contrast that was measured well enough */
  measured?: boolean;
  /** the same, but an engine called it a failure */
  reported?: boolean;
  /** a link that shows only an arrow */
  symbol?: boolean;
  behind?: number;
  unread?: number;
}

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const store = (scanId: number, pages: Record<string, Page>) => {
    for (const [path, page] of Object.entries(pages)) {
      const common = (id: string, criterion: string) => ({ criteria: [criterion], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint: id, nodePath: `/${id}[1]`, snippet: `<i class="${id}">` });
      const findings = [
        ...(page.fails ?? []).map((c) => ({ ...common(`f-${c}`, c), check: `check-${c}`, outcome: "failed", label: "axe-only" })),
        ...(page.asks ?? []).map((c) => ({ ...common(`q-${c}`, c), check: `check-${c}`, outcome: "needsReview", label: "needs-review" })),
        ...(page.measured ? [{ ...common("contrast", "1.4.3"), check: "color-contrast", outcome: "needsReview", label: "needs-review" }] : []),
        ...(page.reported ? [{ ...common("contrast", "1.4.3"), check: "color-contrast", outcome: "needsReview", label: "low-trust-review" }] : []),
        ...(page.symbol ? [{ ...common("arrow", "2.4.7"), check: "label-in-name", outcome: "needsReview", label: "needs-review", snippet: '<a aria-label="Back to the text" href="#n1">\u21a9</a>' }] : []),
        ...(page.image === "file" ? [{ ...common("file", "1.1.1"), check: "image-alt-file-name", outcome: "failed", label: "own-check" }] : []),
        ...(page.image === "text" ? [{ ...common("text", "1.1.1"), check: "image-of-text", outcome: "needsReview", label: "own-review" }] : []),
      ];
      const criteria = ["1.1.1", "1.4.3", "2.4.7"].map((criterion) => {
        const is = (outcome: string) => findings.filter((f) => f.outcome === outcome && f.criteria[0] === criterion).length;
        return { criterion, outcome: is("failed") ? "failed" : is("needsReview") ? "needsReview" : "passed", passed: 1, failed: is("failed"), needsReview: is("needsReview") };
      });
      const n = (outcome: string) => criteria.filter((c) => c.outcome === outcome).length;
      const scanned = (page.status ?? "scanned") === "scanned";
      storePage(db, site, scanId, {
        url: `https://one.test${path}`, status: page.status ?? "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
        findings: scanned ? findings : [],
        contrast: page.measured || page.reported ? [{ nodePath: "/contrast[1]", ratio: 8, required: 4.5, meets: true, uniform: true, pixels: 900, text: "#000", background: "#fff" }] : [],
        ...(page.behind ? { popUp: { behind: page.behind, buttons: [], pressed: null } } : {}),
        imageText: { unread: page.unread ?? 0, asked: page.image === "text" ? [{ nodePath: "/text[1]", words: 40, missing: 30, pdf: false }] : [] },
        score: scanned ? { criteria, passed: n("passed"), failed: n("failed"), needsReview: n("needsReview"), notApplicable: 0 } : null,
      } as never, { map: loadRuleMap(), versionsChanged: false });
    }
  };
  const start = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
  const scan = (pages: Record<string, Page>) => {
    const id = start();
    store(id, pages);
    finishScan(db, id, "completed");
    return id;
  };
  const history = () => db.prepare("select * from score_history where site_id = ? order by id").all(site) as Record<string, unknown>[];
  const issue = (check: string) => (db.prepare("select id from issues where check_id = ?").get(check) as { id: number }).id;
  const item = (check: string) => (db.prepare("select id from review_items where check_id = ? order by id").get(check) as { id: number }).id;
  /** The last step in the history and in the ledger is the score and the image count of the database as it stands. */
  const settled = (kind: "scan" | "review", steps: number) => {
    const rows = history();
    expect(rows).toHaveLength(steps);
    const score = siteScore(db, site);
    const images = imagePages(db, site);
    expect(rows.at(-1)).toMatchObject({
      cause: kind, score: score.score, passed: score.passed, failed: score.failed, needs_review: score.needsReview, waiting: score.waiting, pages_included: score.pagesIncluded, pages_excluded: score.pagesExcluded.length,
      false_positives: score.falsePositives, provisional: score.provisional ? 1 : 0, pages_not_read: score.pagesNotRead, image_pages: images.looked ? images.pages : null,
    });
    const entry = ledgerEntries(db, { siteId: site, limit: 1 }).rows[0]!;
    expect(entry.kind).toBe(kind);
    expect((JSON.parse(entry.entry) as { score: unknown }).score).toEqual({
      score: score.score, passed: score.passed, failed: score.failed, needsReview: score.needsReview, waiting: score.waiting, pagesIncluded: score.pagesIncluded, pagesExcluded: score.pagesExcluded.length, falsePositives: score.falsePositives, held: score.held, formula: FORMULA_VERSION,
    });
    expect(verifyLedger(db).ok).toBe(true);
    return score;
  };
  /** How often every page of the site is read, with its results, while `work` runs. */
  const reads = (work: () => void) => {
    const prepare = db.prepare;
    let n = 0;
    db.prepare = function (sql: string) {
      if (/select r\.pairs from page_results/.test(sql)) n++;
      return prepare.call(db, sql);
    } as typeof db.prepare;
    try {
      work();
    } finally {
      db.prepare = prepare;
    }
    return n;
  };
  return { db, site, start, store, scan, history, issue, item, settled, reads };
}

const MIXED: Record<string, Page> = {
  "/fails": { fails: ["1.4.3"], image: "file" },
  "/asks": { asks: ["2.4.7"], image: "text" },
  "/measured": { measured: true },
  "/covered": { behind: 3 },
  "/failed": { status: "failed" },
  "/gone": { status: "gone" },
};

describe("settling a score", () => {
  it("reads the site's results once", () => {
    const { db, site, start, store, scan, issue, item, reads } = rig();
    scan(MIXED);
    const id = start();
    store(id, MIXED);
    expect(reads(() => finishScan(db, id, "completed"))).toBe(1);
    expect(reads(() => markIssue(db, issue("check-1.4.3"), "false-positive", "It is decoration."))).toBe(1);
    expect(reads(() => setVerdict(db, item("check-2.4.7"), "pass", "ada@example.org"))).toBe(1);
    expect(reads(() => passMeasured(db, site, "ada@example.org"))).toBe(1);
    expect(reads(() => passSymbols(db, site, "ada@example.org"))).toBe(1);
    // A decision that moves no score reads none.
    expect(reads(() => markIssue(db, issue("image-alt-file-name"), "acknowledged", "Known."))).toBe(0);
  });

  it("writes the score, the ledger entry and the image count of the database as it stands", () => {
    const { db, site, scan, issue, item, settled } = rig();
    scan(MIXED);
    expect(settled("scan", 1)).toMatchObject({ failed: 2, pagesIncluded: 4, pagesNotRead: 1, pagesCovered: 1 });
    markIssue(db, issue("check-1.4.3"), "false-positive", "It is decoration.", "ada@example.org");
    expect(settled("review", 2)).toMatchObject({ failed: 1, falsePositives: 1 });
    markIssue(db, issue("image-alt-file-name"), "false-positive", "The file is what it shows.");
    expect(settled("review", 3)).toMatchObject({ failed: 0, falsePositives: 2 });
    markIssue(db, issue("image-alt-file-name"), "open", "");
    settled("review", 4);
    setVerdict(db, item("image-of-text"), "pass", "ada@example.org");
    settled("review", 5);
    passMeasured(db, site, "ada@example.org");
    settled("review", 6);
    withdrawMeasured(db, site);
    settled("review", 7);
    setPageAside(db, (db.prepare("select id from pages where url like '%/failed'").get() as { id: number }).id, true, "It needs a password.");
    expect(settled("review", 8)).toMatchObject({ pagesNotRead: 0, pagesSetAside: 1 });
  });

  it("writes nothing when a verdict moves no score", () => {
    const { db, scan, item, history } = rig();
    scan(MIXED);
    setVerdict(db, item("check-2.4.7"), "fail", "ada@example.org");
    expect(history()).toHaveLength(1);
  });

  it("notices the last question answered and one taken back", () => {
    const { db, scan, item, settled } = rig();
    scan({ "/": { asks: ["2.4.7"] } });
    expect(settled("scan", 1)).toMatchObject({ score: 66.7, held: "review" });
    setVerdict(db, item("check-2.4.7"), "pass", "ada@example.org");
    expect(settled("review", 2)).toMatchObject({ score: 100, held: null });
    setVerdict(db, item("check-2.4.7"), "unreviewed", "ada@example.org");
    expect(settled("review", 3)).toMatchObject({ score: 66.7, held: "review" });
  });

  it("settles what is passed or taken back all at once", () => {
    const { db, site, scan, settled } = rig();
    scan({ "/fails": { fails: ["1.1.1"] }, "/arrow": { symbol: true }, "/plain": { measured: true }, "/reported": { reported: true } });
    const steps: [() => number, number][] = [
      [() => passSymbols(db, site, "ada@example.org"), 2],
      [() => passMeasured(db, site, "ada@example.org"), 1],
      [() => passMeasured(db, site, "ada@example.org", { reported: true, reason: "It was measured." }), 0],
      [() => withdrawSymbols(db, site), 1],
      [() => withdrawMeasured(db, site), 3],
    ];
    expect(settled("scan", 1).needsReview).toBe(3);
    steps.forEach(([work, waiting], i) => {
      expect(work()).toBeGreaterThan(0);
      expect(settled("review", i + 2).needsReview).toBe(waiting);
    });
  });

  it("does the same with results kept before the questions were kept with them", () => {
    const { db, scan, item, settled } = rig();
    scan({ "/a": { fails: ["1.4.3"], asks: ["2.4.7"] }, "/b": {} });
    for (const row of db.prepare("select id, pairs from page_results").all() as { id: number; pairs: string }[]) {
      const pairs = JSON.parse(row.pairs) as Record<string, { asks?: number[] }>;
      for (const pair of Object.values(pairs)) delete pair.asks;
      db.prepare("update page_results set pairs = ?, left_open = null where id = ?").run(JSON.stringify(pairs), row.id);
    }
    setVerdict(db, item("check-2.4.7"), "pass", "ada@example.org");
    expect(settled("review", 2)).toMatchObject({ passed: 5, failed: 1, needsReview: 0 });
  });

  it("counts a page whose stored results cannot be read as not read, and leaves it out of the image count", () => {
    for (const bad of ["not json", "[]", "7"]) {
      const { db, site, scan, issue, item, settled } = rig();
      scan({ "/file": { image: "file" }, "/text": { image: "text" }, "/fails": { fails: ["1.4.3"] }, "/asks": { asks: ["2.4.7"] } });
      expect(imagePages(db, site).pages).toBe(2);
      db.prepare("update page_results set pairs = ? where page_id = (select id from pages where url like '%/file')").run(bad);
      markIssue(db, issue("check-1.4.3"), "false-positive", "It is decoration.");
      expect(settled("review", 2)).toMatchObject({ pagesIncluded: 3, pagesNotRead: 1 });
      expect(imagePages(db, site).pages).toBe(1);
      setVerdict(db, item("check-2.4.7"), "pass", "ada@example.org");
      expect(settled("review", 3)).toMatchObject({ failed: 0, waiting: 1, held: "unread", provisional: true }); // the image question is still open
      setVerdict(db, item("image-of-text"), "pass", "ada@example.org");
      settled("review", 4);
      scan({ "/file": { status: "failed" }, "/text": { image: "text" } });
      expect(settled("scan", 5)).toMatchObject({ pagesIncluded: 3, pagesNotRead: 1 });
      expect(imagePages(db, site).pages).toBe(0);
    }
  });

  it("gives an empty site, and one with nothing read, no score and no image count", () => {
    const { db, scan, settled } = rig();
    scan({});
    expect(settled("scan", 1)).toMatchObject({ score: null, why: "nothing scanned yet" });
    scan({ "/": { status: "failed" } });
    expect(settled("scan", 2)).toMatchObject({ score: null, pagesNotRead: 1 });
    expect(db.prepare("select image_pages from score_history").all()).toEqual([{ image_pages: null }, { image_pages: null }]);
  });

  it("counts nothing of a scan under way, and no score for one that failed or was cancelled", () => {
    const { db, start, store, scan, issue, history, settled } = rig();
    scan({ "/": { fails: ["1.4.3", "2.4.7"] } });
    const running = start();
    store(running, { "/": {}, "/new": { image: "file" } });
    markIssue(db, issue("check-1.4.3"), "false-positive", "It is decoration.");
    expect(settled("review", 2)).toMatchObject({ pagesIncluded: 1, failed: 1 });
    finishScan(db, running, "cancelled");
    expect(history()).toHaveLength(2);
    const failed = start();
    finishScan(db, failed, "failed");
    expect(history()).toHaveLength(2);
    expect(ledgerEntries(db, { kind: "scan", limit: 2 }).rows.map((r) => (JSON.parse(r.entry) as { score: unknown }).score)).toEqual([null, null]);
  });
});
