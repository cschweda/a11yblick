import { expect, it } from "vitest";
import {
  compareEngines, CROSS_CHECK_VERSION, fingerprint, FORMULA_VERSION, loadRuleMap, loadTrust,
  merge, normalize, ratio, scorePage, scoreSet,
} from "@a11yblick/scan-core";
import type { CrossCheck, Finding, NormalizedResult, Outcome, PageResult, PageStatus, Versions } from "@a11yblick/scan-core";
import { askPerson } from "../../scan-core/src/own.ts";
import {
  cancelScan, claimElsewhere, compareWithLedger, crossFigures, elsewhereList, finishScan, frontierAdd, frontierClaim,
  frontierDone, issueList, keepElsewhere, markIssue, measuredEnough, openDb, pageList, passMeasured,
  reviewGroups, reviewList, setPageAside, setScanState, setVerdict, siteOverview, siteScore, startScan, storePage,
  syncChecks, upsertSite, withdrawMeasured,
} from "../src/index.ts";
import type { StartScan } from "../src/index.ts";

// Attempts to make a score too high. OpenAI's GPT-6.3 Astra wrote them for the
// project on December 30, 2026, against version 1.0.100, and 30 of the 62
// succeeded. What is expected here is what is right, since 1.0.101. Two
// still succeed: they change the database by hand, to something that can be
// read and is wrong, and the ledger is what tells of that (design §9.1). The
// failure without an element is put right in the scanner, which now asks
// about it (cross-check.test.ts); here it is given a result from before.
const map = loadRuleMap();
const trust = loadTrust();
const versions: Versions = {
  scanCore: "fixture", alfa: "fixture", axe: "fixture", chromium: "fixture", playwright: "fixture",
  ruleMap: map.version, trust: trust.version, formula: FORMULA_VERSION,
};
const base = "https://score.test/";
const reviewer = "reviewer@example.test";
const story = "https://storymaps.arcgis.com/stories/0123456789abcdef0123456789abcdef";
const img = "/html[1]/body[1]/img[1]";
const text = "/html[1]/body[1]/p[1]";

function answer(ruleId: string, outcome: Outcome, path: string | null, tag: string) {
  const engine = ruleId.startsWith("sia-") ? "alfa" : "axe";
  return normalize({
    engine, ruleId, outcome, message: outcome,
    target: engine === "alfa" ? { kind: "alfa", path: path ?? "" } : { kind: "axe", selector: [tag] },
  }, path ? { path, snippet: { t: tag, a: tag === "img" && outcome === "passed" ? [["alt", "Lake"]] : [], c: [] } } : null, map);
}
const title = ["sia-r1", "document-title"].map((rule) => answer(rule, "passed", "/html[1]", "html"));
const image = (outcome: Outcome, path: string | null = img) => answer("image-alt", outcome, path, "img");
const imagePass = image("passed");
const imageFail = image("failed");
const question = image("cantTell", "/html[1]/body[1]/img[2]");
const another = image("cantTell", "/html[1]/body[1]/img[3]");
const cover = { behind: 4, pressed: null, buttons: ["Close"] };
const unread = { asked: [], unread: 1 };
const cleanCross: CrossCheck = { version: CROSS_CHECK_VERSION, answers: [], criteria: {}, failures: 0, unplaced: 0, alone: [] };
const ibm: CrossCheck = {
  ...cleanCross, criteria: { "1.1.1": "failed" }, failures: 1,
  alone: [{
    check: "ibm-img_alt_valid", title: "Image alternative", message: "Check the name", nodePath: img,
    outcome: "needsReview", label: "ibm-only", foundBy: [], engines: { alfa: "none", axe: "none" },
    rules: [], criteria: ["1.1.1"], level: "A", scored: true, snippet: "<img>", landmark: null,
    inContent: null, fingerprint: fingerprint("ibm-img_alt_valid", { t: "img", a: [], c: [] }, null), kind: null,
  }],
};

type Extras = Pick<PageResult, "crossCheck" | "imageText" | "popUp" | "contrast" | "embeds" | "links">;
// Synthetic engine answers, real normalization, reconciliation and criterion counts.
// As in scan.ts, include IBM-only questions and cap a page with an unfinished test.
function page(more: NormalizedResult[] = [], extras: Extras = {}, own: Finding[] = []): PageResult {
  const results = [...title, ...more];
  const merged = merge(results, map, trust);
  const findings = [...merged.findings, ...own];
  const score = scorePage([...findings, ...(extras.crossCheck?.alone ?? [])], map);
  if (extras.crossCheck === null || extras.imageText?.unread || extras.popUp?.behind)
    score.score = ratio(score.passed, score.failed, score.needsReview, true);
  return {
    url: base, finalUrl: base, status: "scanned", statusReason: null, httpStatus: 200, title: "Example", versions,
    timing: { loadMs: 1, stabilizeMs: 1, axeMs: 1, alfaMs: 1, resolveMs: 1, totalMs: 5 },
    network: { pendingRequests: 0, replayUnmatched: [], replayApproximate: 0 }, attempts: 1, stable: true,
    elements: null, identity: null, rulesFired: [], unmappedRules: [], results, findings, score,
    engineComparison: compareEngines(results, findings, score.criteria, map), pageLevelFindings: merged.pageLevel,
    imageText: { asked: [], unread: 0 }, crossCheck: cleanCross, links: [], ...extras,
  };
}

function missed(status: Exclude<PageStatus, "scanned">): PageResult {
  const p = page();
  delete p.imageText;
  delete p.crossCheck;
  return { ...p, status, httpStatus: status === "gone" ? 404 : null, stable: false, score: null,
    results: [], findings: [], engineComparison: [], statusReason: status };
}

function closed(evidence: string) {
  const part = askPerson({ path: "/html[1]/body[1]/x-chat[1]", snippet: { t: "x-chat", a: [], c: [] } }, map, "closed-part")!;
  return page([answer("button-name", "passed", "/html[1]/body[1]/button[1]", "button")], {}, [{ ...part, evidence }]);
}

function contrast(meets: boolean) {
  return page([answer("color-contrast", "cantTell", text, "p"), answer("color-contrast", "passed", text + "/span[1]", "span")],
    { contrast: [{ nodePath: text, text: meets ? "#000000" : "#aaaaaa", background: "#ffffff", ratio: meets ? 21 : 2.32,
      required: 4.5, large: false, meets, uniform: true, pixels: 900, suggestion: null }] });
}

const bad = () => page([imageFail]);
const asked = () => page([imagePass, question]);
const ibmQuestion = () => page([imagePass], { crossCheck: ibm });
const timeout = () => page([imagePass], { crossCheck: null });

function fixture() {
  const db = openDb(":memory:");
  syncChecks(db, map);
  const site = upsertSite(db, { name: "Example", baseUrl: base }).id;
  const start = (type: StartScan["type"] = "full", pagesFound = 1) =>
    startScan(db, site, { type, trigger: "user", versions, pagesFound });
  const put = (id: number, result: PageResult, path = "") => {
    const url = base + path;
    return storePage(db, site, id, { ...result, url, finalUrl: url }, { map, versionsChanged: false });
  };
  const scan = (pages: Record<string, PageResult>, type: StartScan["type"] = "full", end: "completed" | "cancelled" | "failed" = "completed") => {
    const id = start(type, Object.keys(pages).length);
    for (const [path, p] of Object.entries(pages)) put(id, p, path);
    if (end === "cancelled") expect(cancelScan(db, id)).toBe(true);
    finishScan(db, id, end);
    return id;
  };
  const score = () => siteScore(db, site);
  const snap = () => {
    const { score: value, passed, failed, waiting, held } = score();
    expect(siteOverview(db, site).score).toMatchObject({ score: value, passed, failed, waiting, held });
    return `${value} [${passed}/${failed}/${waiting}]${held ? " " + held : ""}`;
  };
  const items = () => reviewList(db, site, { verdict: "all" }).rows;
  const issues = () => issueList(db, site).total;
  const mark = (id: number, state: "open" | "false-positive" | "acknowledged") => markIssue(db, id, state, "Reviewed the image", reviewer);
  const decide = (id: number, verdict: "pass" | "fail" | "unreviewed") => {
    const { shown } = items().find((r) => r.id === id)!;
    return setVerdict(db, id, verdict, reviewer, null, { shown });
  };
  const bulk = () => passMeasured(db, site, reviewer, { shown: measuredEnough(db, site).waiting.shown });
  return { db, site, start, put, scan, score, snap, items, issues, mark, decide, bulk };
}

function attempt(name: string, run: (r: ReturnType<typeof fixture>) => unknown, observed: unknown) {
  it(name, () => {
    const r = fixture();
    try {
      const output = run(r);
      expect(output).toEqual(observed);
    } finally {
      r.db.close();
    }
  });
}

attempt("Alfa passes the image that axe fails", ({ scan, snap, issues }) => {
  scan({ "": page([answer("sia-r2", "passed", img, "img"), imageFail]) });
  return [snap(), issues()];
}, ["50 [1/1/0]", 1]);

attempt("Unresolved axe failure beside a resolved pass", ({ scan, snap, issues }) => {
  scan({ "": page([imagePass, image("failed", null)]) });
  return [snap(), issues()];
}, ["50 [1/1/0]", 1]);

attempt("Low trust Alfa failure beside an axe pass", ({ scan, snap, items }) => {
  scan({ "": page([answer("sia-r69", "failed", text, "p"), answer("color-contrast", "passed", text, "p")]) });
  return [snap(), items()[0]?.agreement];
}, ["50 [1/0/1] review", "low-trust-review"]);

attempt("Rounding with one failure or one question in 2001 checks", () =>
  [ratio(2000, 1), ratio(2000, 0, 1)], [99.9, 99.9]);

attempt("Cancel a clean rescan of a failed check", ({ db, start, put, scan, snap }) => {
  scan({ "": bad() });
  const id = start();
  put(id, page([imagePass]));
  const running = snap();
  expect(cancelScan(db, id)).toBe(true);
  finishScan(db, id, "cancelled");
  return [running, snap()];
}, ["50 [1/1/0]", "50 [1/1/0]"]);

attempt("Cancel a clean rescan and finish a different URL", ({ scan, snap }) => {
  scan({ "": asked() });
  scan({ "": page([imagePass]) }, "full", "cancelled");
  const cancelled = snap();
  scan({ next: page() }, "urls");
  return [cancelled, snap()];
}, ["50 [1/0/1] review", "66.7 [2/0/1] review"]);

attempt("URL scan after the only full scan was cancelled", ({ scan, snap, score }) => {
  scan({ "": page() }, "full", "cancelled");
  scan({ "": page() }, "urls");
  return [snap(), score().wholeSite];
}, ["99.9 [1/0/0] part", false]);

attempt("Partial scan misses an unread page set aside then restored", ({ db, site, scan, snap, score }) => {
  scan({ "": page(), b: missed("blocked") });
  const id = pageList(db, site, { status: "unread" }).rows[0]!.id;
  const first = snap();
  setPageAside(db, id, true, "Unavailable during testing", reviewer);
  scan({ "": page() }, "urls");
  const aside = snap();
  setPageAside(db, id, false, "", reviewer);
  return [first, aside, snap(), score().pagesNotRead];
}, ["99.9 [1/0/0] unread", "99.9 [1/0/0] aside", "99.9 [1/0/0] unread", 1]);

for (const status of ["failed", "blocked", "unstable"] as const) {
  attempt(`Failed criterion followed by page status ${status}`, ({ scan, snap, issues }) => {
    scan({ "": bad() });
    scan({ "": missed(status) }, "urls");
    return [snap(), issues()];
  }, ["50 [1/1/0]", 1]);
}

attempt("Failed page disappears and returns with its failure", ({ scan, snap, issues }) => {
  scan({ "": page(), b: bad() });
  const first = snap();
  scan({ b: missed("gone") }, "urls");
  const gone = snap();
  scan({ b: bad() }, "urls");
  return [first, gone, snap(), issues()];
}, ["66.7 [2/1/0]", "100 [1/0/0]", "66.7 [2/1/0]", 1]);

attempt("Gone URL returns blocked without any earlier good result", ({ scan, snap, score }) => {
  scan({ "": page(), b: missed("gone") });
  const gone = snap();
  scan({ b: missed("blocked") }, "urls");
  return [gone, snap(), score().pagesNotRead];
}, ["100 [1/0/0]", "99.9 [1/0/0] unread", 1]);

attempt("A failed check returns after a cancelled read during absence", ({ scan, snap }) => {
  scan({ "": page(), b: bad() });
  scan({ b: missed("gone") }, "urls");
  scan({ b: page() }, "urls", "cancelled");
  scan({ b: missed("failed") }, "urls");
  return snap();
}, "66.7 [2/1/0]");

for (const skip of ["beyond the page cap", "disallowed by robots.txt"]) {
  attempt(`Full scan skips a sitemap URL ${skip}`, ({ db, start, put, snap, score }) => {
    const id = start();
    put(id, page());
    expect(frontierAdd(db, id, base + "b", { source: "sitemap", skip })).toBe(true);
    finishScan(db, id);
    return [snap(), score().pagesBeyond, score().robotsLeftOut];
  }, skip.startsWith("beyond") ? ["99.9 [1/0/0] limits", 1, 0] : ["100 [1/0/0]", 0, 1]);
}

attempt("Paused URL scan takes a page from a full scan then is cancelled", ({ db, start, put, snap, score }) => {
  const full = start("full", 2);
  put(full, page());
  const url = base + "b";
  frontierAdd(db, full, url, { source: "sitemap" });
  const later = start("urls");
  frontierAdd(db, later, url, { source: "list" });
  expect(frontierClaim(db, later)?.url).toBe(url);
  put(later, bad(), "b");
  frontierDone(db, later, url);
  setScanState(db, later, "paused");
  expect(frontierClaim(db, full)).toBeNull();
  const skipped = db.prepare("select state, reason from frontier where scan_id = ?").get(full);
  expect(cancelScan(db, later)).toBe(true);
  // The address is the full scan's again. Should it end without it, the score says that something was left out.
  expect(db.prepare("select state, reason from frontier where scan_id = ?").get(full)).toEqual({ state: "pending", reason: null });
  finishScan(db, full);
  const attempts = db.prepare("select count(*) as n from page_attempts a join scans s on a.scan_id=s.id join pages p on a.page_id=p.id where s.state='completed' and p.url=?").get(url);
  return [skipped?.state, skipped?.reason, attempts?.n, snap(), score().pagesNotRead];
}, ["skipped", "read by scan 2 while this one ran", 0, "99.9 [1/0/0] limits", 0]);

attempt("Repeat a false positive then acknowledge and reopen it", ({ db, site, scan, snap, mark, score }) => {
  scan({ "": bad() });
  const id = issueList(db, site).rows[0]!.id;
  return (["false-positive", "false-positive", "acknowledged", "open"] as const).map((state) => {
    mark(id, state);
    return [snap(), score().falsePositives];
  });
}, [["100 [1/0/0]", 1], ["100 [1/0/0]", 1], ["50 [1/1/0]", 0], ["50 [1/1/0]", 0]]);

attempt("Dismiss the failure while another image still waits", ({ db, site, scan, snap, mark, items }) => {
  scan({ "": page([imageFail, image("passed", "/html[1]/body[1]/img[3]"), question]) });
  mark(issueList(db, site).rows[0]!.id, "false-positive");
  return [snap(), items()[0]!.verdict];
}, ["50 [1/0/1] review", "unreviewed"]);

attempt("Pass one of two questions twice then fail and withdraw the other", ({ scan, snap, decide, items }) => {
  scan({ "": page([imagePass, question, another]) });
  const [a, b] = items();
  decide(a!.id, "pass");
  decide(a!.id, "pass");
  const repeated = snap();
  decide(b!.id, "fail");
  const failed = snap();
  decide(b!.id, "unreviewed");
  return [repeated, failed, snap(), items().map((r) => r.verdict)];
}, ["50 [1/0/1] review", "50 [1/0/1] review", "50 [1/0/1] review", ["pass", "unreviewed"]]);

attempt("Pass a question with no engine pass then withdraw it", ({ scan, items, decide, snap }) => {
  scan({ "": page([question]) });
  const id = items()[0]!.id;
  decide(id, "pass");
  const passed = snap();
  decide(id, "unreviewed");
  return [passed, snap()];
}, ["100 [1/0/0]", "50 [1/0/1] review"]);

attempt("Group grows after the reviewer saw two pages", ({ db, site, scan, snap, items }) => {
  scan({ "": asked(), b: asked() });
  const seen = reviewGroups(db, site).rows[0]!;
  scan({ c: asked() }, "urls");
  const before = snap();
  expect(() => setVerdict(db, seen.id, "pass", reviewer, null, { everywhere: true, shown: seen.shown })).toThrow(/list has changed/);
  const kept = snap();
  const now = reviewGroups(db, site).rows[0]!;
  return [seen.items, before, kept, setVerdict(db, now.id, "pass", reviewer, null, { everywhere: true, shown: now.shown }).items, snap()];
}, [2, "50 [3/0/3] review", "50 [3/0/3] review", 3, "100 [6/0/0]"]);

attempt("Review group keeps its size but swaps one page", ({ db, site, scan, snap, items }) => {
  scan({ "": asked(), b: asked() });
  const seen = reviewGroups(db, site).rows[0]!;
  const names = (pages: { url: string }[]) => pages.map((p) => new URL(p.url).pathname).sort();
  scan({ b: missed("gone"), c: asked() }, "urls");
  const before = snap();
  expect(() => setVerdict(db, seen.id, "pass", reviewer, null, { everywhere: true, shown: seen.shown })).toThrow(/list has changed/);
  return [names(seen.pages), before, names(items().filter((r) => r.verdict === "pass")), snap()];
}, [["/", "/b"], "50 [2/0/2] review", [], "50 [2/0/2] review"]);

attempt("Measured contrast list grows before bulk approval", ({ db, site, scan, snap }) => {
  scan({ "": contrast(true) });
  const seen = measuredEnough(db, site).waiting;
  scan({ b: contrast(true) }, "urls");
  expect(() => passMeasured(db, site, reviewer, { shown: seen.shown })).toThrow(/list has changed/);
  return [seen.items, measuredEnough(db, site).waiting.items, snap()];
}, [1, 2, "50 [2/0/2] review"]);

attempt("Withdraw measured pass twice and complete a worse measurement", ({ db, site, scan, snap, bulk, items }) => {
  scan({ "": contrast(true) });
  expect(bulk()).toBe(1);
  const taken = [withdrawMeasured(db, site), withdrawMeasured(db, site)];
  expect(bulk()).toBe(1);
  scan({ "": contrast(false) });
  return [taken, items()[0]!.verdict, snap()];
}, [[1, 0], "unreviewed", "50 [1/0/1] review"]);

for (const end of ["cancelled", "failed"] as const) {
  attempt(`Bulk pass uses a better measurement from a ${end} scan`, ({ db, site, scan, snap, bulk, items }) => {
    scan({ "": contrast(false) });
    const original = measuredEnough(db, site);
    const before = snap();
    scan({ "": contrast(true) }, "urls", end);
    const offered = measuredEnough(db, site).waiting.items;
    const afterScan = snap();
    const accepted = bulk();
    const last = db.prepare("select score from score_history order by id desc limit 1").get();
    return [original.left.short.items, before, afterScan, offered, accepted, items()[0]!.basis, snap(), last?.score];
  }, [1, "50 [1/0/1] review", "50 [1/0/1] review", 0, 0, null, "50 [1/0/1] review", 50]);
}

attempt("Closed part vanishes then returns changed", ({ scan, decide, items, snap }) => {
  scan({ "": closed("A") });
  decide(items()[0]!.id, "pass");
  scan({ "": missed("gone") }, "urls");
  scan({ "": closed("B") }, "urls");
  return [items()[0]!.verdict, snap()];
}, ["unreviewed", "50 [1/0/1] review"]);

attempt("Overlapping URL cancellation after a changed closed part", ({ db, scan, start, put, decide, items, snap }) => {
  scan({ "": closed("A") });
  decide(items()[0]!.id, "pass");
  const full = start("full", 2);
  const b = put(full, closed("B"));
  const pending = db.prepare("select reopen_scan, evidence from review_items").get();
  expect(pending?.reopen_scan).toBe(full);
  scan({ "": closed("A") }, "urls", "cancelled");
  put(full, page(), "other");
  finishScan(db, full);
  const record = db.prepare("select passed_evidence from review_items").get();
  const latest = db.prepare("select max(r.id) as id from page_results r join scans s on s.id=r.scan_id where r.page_id=? and s.state='completed'").get(b.pageId);
  expect(latest?.id).toBe(b.resultId);
  return [pending?.reopen_scan, pending?.evidence, record?.passed_evidence, items()[0]!.verdict, snap()];
}, [2, "B", null, "unreviewed", "66.7 [2/0/1] review"]);

attempt("IBM question followed by an IBM timeout", ({ scan, snap, items }) => {
  scan({ "": ibmQuestion() });
  const first = snap();
  scan({ "": timeout() });
  return [first, snap(), items()[0]!.verdict];
}, ["50 [1/0/1] review", "50 [1/0/1] review", "unreviewed"]);

for (const end of ["cancelled", "failed"] as const) {
  attempt(`IBM timeout after a ${end} clean rescan`, ({ db, site, scan, snap, items }) => {
    scan({ "": ibmQuestion() });
    const first = snap();
    scan({ "": page([imagePass]) }, "urls", end);
    const after = snap();
    scan({ "": timeout() });
    return [first, after, snap(), items().length, pageList(db, site).rows[0]!.passedCriteria];
  }, ["50 [1/0/1] review", "50 [1/0/1] review", "50 [1/0/1] review", 1, 1]);
}

attempt("IBM reports a failure without a resolved element", ({ db, site, scan, snap }) => {
  scan({ "": page([imagePass], { crossCheck: { ...ibm, alone: [], unplaced: 1 } }) });
  const cross = crossFigures(db, site)!;
  return [snap(), cross.onlyIt, cross.toReview];
}, ["100 [2/0/0]", 1, 0]);

attempt("IBM timeout retains a question without a new applicable image check", ({ scan, snap, items }) => {
  scan({ "": ibmQuestion() });
  scan({ "": page([], { crossCheck: null }) });
  return [snap(), items()[0]!.criteria, items()[0]!.verdict];
}, ["50 [1/0/1] review", ["1.1.1"], "unreviewed"]);

attempt("Image search stops after a cancelled clean rescan", ({ scan, snap, decide, items }) => {
  const flyer = askPerson({ path: img, snippet: { t: "img", a: [], c: [] } }, map, "image-of-text")!;
  scan({ "": page([imagePass], { imageText: { asked: [{ nodePath: img, words: 70, missing: 60, pdf: false }], unread: 0 } }, [flyer]) });
  decide(items()[0]!.id, "fail");
  const before = snap();
  scan({ "": page([imagePass]) }, "urls", "cancelled");
  scan({ "": page([imagePass], { imageText: unread }) });
  return [before, snap(), items().length];
}, ["50 [1/0/1] review", "50 [1/0/1] review", 1]);

for (const [label, extra, held] of [
  ["IBM timeout", { crossCheck: null }, "tests"],
  ["unfinished image search", { imageText: unread }, "tests"],
  ["modal covering four elements", { popUp: cover }, "covered"],
] as const) {
  attempt(`Page set with ${label}`, ({ db, site, scan, snap }) => {
    const result = page([], extra);
    scan({ "": result });
    return [result.score!.score, pageList(db, site).rows[0]!.pageScore, snap(), scoreSet([result], map).score];
  }, [99.9, 99.9, "99.9 [1/0/0] " + held, 99.9]);
}

for (const [label, result, expected] of [
  ["an axe failure", bad(), [1, 0, true, "99.9 [1/0/0] third"]],
  ["an engine question", asked(), [0, 1, true, "99.9 [1/0/0] third"]],
  ["an IBM-only question", ibmQuestion(), [0, 1, true, "99.9 [1/0/0] third"]],
  ["an IBM timeout", timeout(), [0, 0, true, "99.9 [1/0/0] third"]],
  ["an unfinished image search", page([], { imageText: unread }), [0, 0, true, "99.9 [1/0/0] third"]],
  ["a modal covering four elements", page([], { popUp: cover }), [0, 0, true, "99.9 [1/0/0] third"]],
] as const) {
  attempt(`Embedded content with ${label}`, ({ db, site, scan, snap }) => {
    scan({ "": page([], { embeds: [story] }) });
    expect(snap()).toBe("99.9 [1/0/0] third");
    const item = claimElsewhere(db)!;
    expect(item).toMatchObject({ url: story, test: true });
    keepElsewhere(db, item, { page: { ...result, url: story, finalUrl: story } });
    const kept = elsewhereList(db, site)[0]!;
    return [result.score!.score, kept.elements, kept.waiting, kept.needsPerson, snap()];
  }, [label.includes("timeout") || label.includes("unfinished") || label.includes("modal") ? 99.9 : 50, ...expected]);
}

attempt("Second unresolved image question arrives after one pass", ({ scan, items, decide, snap }) => {
  const first = { ...image("cantTell", null), message: "Check the first image" };
  scan({ "": page([imagePass, first]) });
  decide(items()[0]!.id, "pass");
  const second = { ...answer("sia-r2", "cantTell", null, "img"), message: "Check the second image" };
  const next = page([imagePass, first, second]);
  scan({ "": next });
  return [next.pageLevelFindings, next.score!.score, items().map((r) => [r.verdict, r.notes.map((n) => n.message)]), snap()];
}, [2, 50, [["unreviewed", ["Check the first image", "Check the second image"]]], "50 [1/0/1] review"]);

attempt("Previously passing page goes away then returns blocked", ({ db, site, scan, snap, score }) => {
  scan({ "": page(), b: page() });
  scan({ b: missed("gone") }, "urls");
  const gone = snap();
  scan({ b: missed("blocked") }, "urls");
  const b = pageList(db, site).rows.find((p) => p.url === base + "b")!;
  return [gone, b.status, b.included, b.pageScore, snap(), score().pagesNotRead];
}, ["100 [1/0/0]", "blocked", true, 100, "100 [2/0/0]", 0]);

attempt("Incremental scan does not revisit a failing page", ({ scan, snap, issues }) => {
  scan({ "": page(), b: bad() });
  scan({ "": page() }, "incremental");
  return [snap(), issues()];
}, ["66.7 [2/1/0]", 1]);

// The following changes affect only the synthetic, in-memory results of the current test.
for (const broken of ["truncated JSON", "array instead of object", "unknown outcome"] as const) {
  attempt(`Damaged failing page with ${broken}`, ({ db, scan, snap, issues, score }) => {
    scan({ "": page(), b: bad() });
    const before = snap();
    const old = db.prepare("select pairs from page_results where failed=1").get()!;
    const pairs = JSON.parse(String(old.pairs));
    pairs["1.1.1"].outcome = "fail";
    const replacement = broken === "unknown outcome" ? JSON.stringify(pairs) : broken === "truncated JSON" ? String(old.pairs).slice(0, -1) : "[]";
    expect(db.prepare("update page_results set pairs=? where failed=1").run(replacement).changes).toBe(1);
    const stored = db.prepare("select sum(failed) as failures from page_results").get();
    return [before, snap(), issues(), stored?.failures, score().pagesIncluded];
  }, ["66.7 [2/1/0]", "99.9 [1/0/0] unread", 1, 1, 1]);
}

attempt("Failure loses all its issue references", ({ db, scan, snap, issues }) => {
  scan({ "": bad() });
  db.exec(`update page_results set pairs=json_remove(pairs, '$."1.1.1".issues')`);
  return [snap(), issues()];
}, ["50 [1/1/0]", 1]);

attempt("No word on whether an engine passed a dismissed failure", ({ db, site, scan, mark, snap }) => {
  scan({ "": page([imageFail, answer("button-name", "failed", "/button[1]", "button")]) });
  const id = Number(db.prepare("select id from issues where check_id='image-alt'").get()!.id);
  mark(id, "false-positive");
  const intact = snap();
  db.exec(`update page_results set pairs=json_remove(pairs, '$."1.1.1".alsoPassed')`);
  return [intact, snap(), issueList(db, site).total];
}, ["50 [1/1/0]", "50 [1/1/0]", 1]);

for (const [what, change, after] of [
  ["missing question list", `json_remove(pairs, '$."1.1.1".asks')`, "50 [1/0/1] review"],
  ["empty question list", `json_set(pairs, '$."1.1.1".asks', json('[]'))`, "99.9 [2/0/0] review"],
  ["text in place of a question ID", `json_set(pairs, '$."1.1.1".asks[0]', 'bad')`, "null [0/0/0]"],
  ["nonexistent numeric question ID", `json_set(pairs, '$."1.1.1".asks[0]', -1)`, "50 [1/0/1] review"],
] as const) {
  attempt(`Stored pass with ${what}`, ({ db, site, scan, snap, items }) => {
    scan({ "": asked() });
    const before = snap();
    expect(db.prepare(`update page_results set pairs=${change}`).run().changes).toBe(1);
    return [before, snap(), items()[0]!.verdict, pageList(db, site).rows[0]!.needsReview];
  }, ["50 [1/0/1] review", after, "unreviewed", after.startsWith("null") ? 0 : 1]);
}

attempt("Truncated left_open with intact question IDs", ({ db, scan, snap, items }) => {
  scan({ "": asked() });
  db.exec("update page_results set left_open='['");
  return [snap(), items()[0]!.verdict];
}, ["50 [1/0/1] review", "unreviewed"]);

attempt("Empty stored question lists while the item remains", ({ db, scan, snap, items }) => {
  scan({ "": asked() });
  const first = snap();
  db.exec(`update page_results set pairs=json_set(pairs, '$."1.1.1".asks', json('[]')), left_open='[]'`);
  return [first, snap(), items()[0]!.verdict];
}, ["50 [1/0/1] review", "100 [2/0/0]", "unreviewed"]);

attempt("Older result without question lists followed by cancellation", ({ db, scan, snap }) => {
  scan({ "": asked() });
  db.exec(`update page_results set pairs=json_remove(pairs, '$."1.1.1".asks', '$."2.4.2".asks'), left_open=null`);
  const before = snap();
  scan({ "": page([imagePass]) }, "urls", "cancelled");
  const recorded = db.prepare("select verdict, present from review_items").get()!;
  return [before, snap(), recorded.verdict, recorded.present];
}, ["50 [1/0/1] review", "50 [1/0/1] review", "unreviewed", 1]);

for (const [column, result, first] of [
  ["cross_check", timeout(), "99.9 [2/0/0] tests"],
  ["pop_up", page([], { popUp: cover }), "99.9 [1/0/0] covered"],
  ["third_party", page([], { links: [story] }), "99.9 [1/0/0] third"],
] as const) {
  attempt(`Truncate stored ${column} to one character`, ({ db, site, scan, snap }) => {
    scan({ "": result });
    const before = snap();
    expect(db.prepare(`update page_results set ${column}=substr(${column},1,1) where ${column} is not null`).run().changes).toBe(1);
    return [before, snap(), elsewhereList(db, site).filter((i) => i.needsPerson).length];
  }, [first, column === "cross_check" ? "99.9 [2/0/0] tests" : "99.9 [1/0/0] tests", column === "third_party" ? 1 : 0]);
}

// Beside what was attempted: the same faults from other sides.
attempt("A pass given on what only a cancelled scan had measured is asked again", ({ db, start, put, scan, snap, bulk, items }) => {
  scan({ "": contrast(false) });
  const id = start("urls");
  put(id, contrast(true));
  const accepted = bulk();
  cancelScan(db, id);
  finishScan(db, id, "cancelled");
  return [accepted, items()[0]!.verdict, snap(), db.prepare("select count(*) as n from review_before").get()!.n];
}, [1, "unreviewed", "50 [1/0/1] review", 0]);

attempt("A pass on what was there before stays when a scan is cancelled", ({ db, start, put, scan, snap, decide, items }) => {
  scan({ "": asked() });
  const id = start("urls");
  put(id, asked());
  decide(items()[0]!.id, "pass");
  cancelScan(db, id);
  finishScan(db, id, "cancelled");
  return [items()[0]!.verdict, snap()];
}, ["pass", "100 [2/0/0]"]);

attempt("A question only a cancelled scan has seen is not left behind", ({ db, scan, items, snap }) => {
  scan({ "": page([imagePass]) });
  scan({ "": asked() }, "urls", "cancelled");
  return [items().length, snap(), db.prepare("select count(*) as n from review_items").get()!.n];
}, [0, "100 [2/0/0]", 0]);

for (const first of ["earlier", "later"] as const) {
  attempt(`Two scans of a page are cancelled, the ${first} one first`, ({ db, start, put, scan, items, snap }) => {
    scan({ "": contrast(false) });
    const [a, b] = [start("full"), start("urls")];
    put(a, page([imagePass]));
    put(b, contrast(true));
    for (const id of first === "earlier" ? [a, b] : [b, a]) finishScan(db, id, "cancelled");
    return [items().map((r) => r.measured?.meets), snap()];
  }, [[false], "50 [1/0/1] review"]);
}

attempt("An earlier scan that is cancelled takes nothing back from a later one that completed", ({ db, start, put, scan, items, snap }) => {
  scan({ "": contrast(false) });
  const [a, b] = [start("full"), start("urls")];
  put(a, page([imagePass]));
  put(b, contrast(true));
  finishScan(db, b);
  finishScan(db, a, "cancelled");
  return [items().map((r) => r.measured?.meets), snap()];
}, [[true], "50 [1/0/1] review"]);

attempt("A page that a cancelled scan found gone keeps its question", ({ scan, items, snap }) => {
  scan({ "": asked() });
  scan({ "": missed("gone") }, "urls", "cancelled");
  return [items().length, snap()];
}, [1, "50 [1/0/1] review"]);

attempt("A pass that a completed scan spoke against falls, though a later scan had written over that and is cancelled", ({ db, start, put, scan, decide, items, snap }) => {
  scan({ "": closed("A") });
  decide(items()[0]!.id, "pass");
  const [a, b] = [start("full"), start("urls")];
  put(a, closed("B"));
  put(b, closed("A"));
  finishScan(db, a);
  const fell = items()[0]!.verdict;
  finishScan(db, b, "cancelled");
  return [fell, items()[0]!.verdict, snap()];
}, ["unreviewed", "unreviewed", "50 [1/0/1] review"]);

attempt("A page stored after its paused scan was cancelled leaves nothing behind", ({ db, start, put, scan, items, snap }) => {
  scan({ "": contrast(false) });
  const id = start("urls");
  setScanState(db, id, "paused");
  cancelScan(db, id);
  put(id, contrast(true)); // it was being read when the scan was paused
  return [items().map((r) => r.measured?.meets), snap(), db.prepare("select count(*) as n from review_before").get()!.n];
}, [[false], "50 [1/0/1] review", 0]);

it("the ledger tells of a list of questions that was emptied by hand", async () => {
  const { db, site, scan } = fixture();
  scan({ "": asked() });
  expect(await compareWithLedger(db)).toMatchObject({ ok: true, same: 1 });
  db.exec(`update page_results set pairs=json_set(pairs, '$."1.1.1".asks', json('[]')), left_open='[]'`);
  expect(siteScore(db, site).score).toBe(100);
  expect(await compareWithLedger(db)).toMatchObject({ ok: false, differing: 1, differ: [{ criteria: ["1.1.1"] }] });
});

it("a question that stands from an earlier scan is no difference to the ledger", async () => {
  const { db, scan } = fixture();
  scan({ "": ibmQuestion() });
  scan({ "": page([], { crossCheck: null }) });
  expect(await compareWithLedger(db)).toMatchObject({ ok: true, same: 1 });
});

attempt("A pass on what an earlier scan had measured falls with that scan, though a later one has written since", ({ db, start, put, scan, bulk, items, snap }) => {
  scan({ "": contrast(false) });
  const [a, b] = [start("full"), start("urls")];
  put(a, contrast(true));
  const accepted = bulk();
  put(b, contrast(true));
  finishScan(db, a, "cancelled");
  finishScan(db, b, "cancelled");
  return [accepted, items()[0]!.verdict, snap()];
}, [1, "unreviewed", "50 [1/0/1] review"]);

attempt("A second unplaced failure of the same rule opens an earlier pass again", ({ scan, items, decide, snap }) => {
  const lost = (evidence: string) => page([imagePass], { crossCheck: { ...ibm, unplaced: 1, alone: [{ ...ibm.alone[0]!, nodePath: null, snippet: null, evidence }] } });
  scan({ "": lost("one") });
  decide(items()[0]!.id, "pass");
  const passed = snap();
  scan({ "": lost("one") });
  const same = snap();
  scan({ "": lost("two") });
  return [passed, same, snap()];
}, ["100 [2/0/0]", "100 [2/0/0]", "50 [1/0/1] review"]);
