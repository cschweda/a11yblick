import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { checkFileAgain, dueFiles, exportFiles, fileDetail, fileKind, fileList, filesLinked, finishScan, gradeDue, keepFileFacts, keepGrade, openDb, recordFiles, startScan, storePage, upsertSite } from "../src/index.ts";

// The files a site's pages link to (design §17.2): which page links to which, as the pages were last read.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const BASE = "https://one.test/";
const PDF = "https://files.test/uploads/Annual%20Report.pdf";
const DOC = "https://files.test/uploads/form.docx";

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: BASE }).id;
  const read = (path: string, links: string[] | undefined, status = "scanned") => {
    const scan = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const { pageId } = storePage(db, site, scan, { url: BASE + path, status, statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], imageText: { asked: [], unread: 0 }, findings: [], ...(links ? { links } : {}), score: status === "scanned" ? { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } : null } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scan, "completed");
    return pageId;
  };
  const seen = () => fileList(db, site).rows.map((f) => [f.url, f.pages]);
  return { db, site, read, seen };
}

describe("what counts as a file", () => {
  it("goes by the ending of the address, whatever follows it", () => {
    expect(fileKind("https://a.test/x.PDF?v=2")).toBe("pdf");
    expect(["doc", "docx", "xls", "xlsx", "ppt", "pptx"].map((e) => fileKind(`https://a.test/x.${e}`))).toEqual(["word", "word", "excel", "excel", "powerpoint", "powerpoint"]);
    for (const no of ["https://a.test/pdf", "https://a.test/x.pdf/about", "https://a.test/?file=x.pdf", "https://a.test/x.jpg", "nonsense"]) expect(fileKind(no), no).toBeNull();
  });
});

describe("the files pages link to", () => {
  it("are listed once each, with how many pages link to them", () => {
    const { read, seen } = rig();
    read("", [PDF, `${PDF}#page=3`, DOC, `${BASE}about`]);
    read("about", [PDF]);
    expect(seen()).toEqual([[PDF, 2], [DOC, 1]]);
  });

  it("leave the list when no page links to them any more, and keep their first date when they come back", () => {
    const { db, read, seen, site } = rig();
    read("", [PDF, DOC]);
    const first = fileList(db, site).rows.find((f) => f.url === DOC)!.firstSeen;
    read("", [PDF]);
    expect(seen()).toEqual([[PDF, 1]]);
    read("", [PDF, DOC]);
    expect(fileList(db, site).rows.find((f) => f.url === DOC)!.firstSeen).toBe(first);
  });

  it("stay when a page could not be read, and go with a page that is gone", () => {
    const { read, seen } = rig();
    read("", [PDF]);
    read("", undefined, "failed");
    expect(seen()).toEqual([[PDF, 1]]);
    read("", undefined, "gone");
    expect(seen()).toEqual([]);
  });

  it("say on how many of the site's pages the links have been read", () => {
    const { db, site, read } = rig();
    read("", [PDF]);
    const old = read("old", undefined);
    expect(fileList(db, site)).toMatchObject({ pagesRead: 1, pagesInAll: 2 });
    recordFiles(db, site, old, []);
    expect(fileList(db, site)).toMatchObject({ pagesRead: 2, pagesInAll: 2 });
  });

  it("are on the list only while a page shows the link; those in a hidden part are kept apart", () => {
    const { db, site, read } = rig();
    const home = read("", [PDF, DOC]);
    const about = read("about", [PDF]);
    recordFiles(db, site, home, [PDF, `${PDF}#page=3`, DOC], [PDF, DOC]);
    // One of the two links to the PDF is shown, so the page shows it.
    expect(fileList(db, site)).toMatchObject({ files: 1, hiddenOnly: 1, rows: [{ url: PDF, pages: 2 }] });
    recordFiles(db, site, about, [PDF], [PDF]);
    expect(fileList(db, site).rows).toMatchObject([{ url: PDF, pages: 1 }]);
    expect(fileList(db, site, { hidden: true }).rows).toMatchObject([{ url: DOC, pages: 0, hiddenPages: 1 }]);
    const pdf = fileList(db, site).rows[0]!.id;
    expect(fileDetail(db, site, pdf)!.pages).toMatchObject([{ url: BASE, shown: true }, { url: `${BASE}about`, shown: false }]);
    recordFiles(db, site, home, [DOC]);
    expect(fileList(db, site).rows.map((f) => f.url)).toEqual([DOC]);
  });

  it("belong to one site: another site's file is not opened through this one", () => {
    const { db, site, read } = rig();
    read("", [PDF]);
    const id = fileList(db, site).rows[0]!.id;
    const other = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
    expect(fileDetail(db, site, id)!.pages.map((p) => p.url)).toEqual([BASE]);
    expect(fileDetail(db, other, id)).toBeNull();
  });

  it("can be narrowed and sorted", () => {
    const { db, site, read } = rig();
    read("", [PDF, DOC]);
    expect(fileList(db, site, { kind: "word" }).rows.map((f) => f.url)).toEqual([DOC]);
    expect(fileList(db, site, { q: "annual report" }).rows.map((f) => f.url)).toEqual([PDF]);
    expect(fileList(db, site, { sort: "name", dir: "desc" }).rows.map((f) => f.name)).toEqual(["form.docx", "Annual Report.pdf"]);
    expect(fileList(db, site, { sort: "constructor" }).total).toBe(2);
  });
});

describe("what a file's server says about it", () => {
  const NOW = new Date("2027-01-10T12:00:00Z");
  it("is asked once for a new file, and again when a week is over", () => {
    const { db, site, read } = rig();
    read("", [PDF]);
    const [due] = dueFiles(db, 10, NOW);
    expect(due!.url).toBe(PDF);
    keepFileFacts(db, due!.id, { answer: "file", httpStatus: 200, size: 1234, modifiedAt: "2026-12-14T21:15:51.000Z", problem: null }, NOW);
    expect(dueFiles(db, 10, NOW)).toEqual([]);
    expect(dueFiles(db, 10, new Date("2027-01-18T12:00:00Z"))).toHaveLength(1);
    expect(fileList(db, site).rows[0]).toMatchObject({ answer: "file", size: 1234, modifiedAt: "2026-12-14T21:15:51.000Z" });
  });

  it("is asked again the next day when there was no clear answer", () => {
    const { db, read } = rig();
    read("", [PDF]);
    keepFileFacts(db, dueFiles(db, 1, NOW)[0]!.id, { answer: "unknown", httpStatus: 503, size: null, modifiedAt: null, problem: "HTTP 503" }, NOW);
    expect(dueFiles(db, 10, new Date("2027-01-11T13:00:00Z"))).toHaveLength(1);
  });

  it("is not asked for a file no page links to", () => {
    const { db, read } = rig();
    read("", [PDF]);
    read("", []);
    expect(dueFiles(db, 10, NOW)).toEqual([]);
  });

  it("puts files without a date last, whichever way the dates run, and lists the broken links", () => {
    const { db, site, read } = rig();
    read("", [PDF, DOC, "https://files.test/new.pdf"]);
    for (const f of dueFiles(db, 10, NOW)) keepFileFacts(db, f.id, f.url === DOC ? { answer: "missing", httpStatus: 404, size: null, modifiedAt: null, problem: null } : { answer: "file", httpStatus: 200, size: 1, modifiedAt: f.url === PDF ? "2020-01-01T00:00:00.000Z" : "2026-01-01T00:00:00.000Z", problem: null }, NOW);
    expect(fileList(db, site, { sort: "date", dir: "asc" }).rows.map((f) => f.name)).toEqual(["Annual Report.pdf", "new.pdf", "form.docx"]);
    expect(fileList(db, site, { sort: "date", dir: "desc" }).rows.map((f) => f.name)).toEqual(["new.pdf", "Annual Report.pdf", "form.docx"]);
    expect(fileList(db, site, { answer: "broken" }).rows.map((f) => f.url)).toEqual([DOC]);
    expect(fileList(db, site).broken).toBe(1);
  });
});

describe("a site that makes up files without end", () => {
  const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => `https://files.test/${from + i}.pdf`);
  it("fills its list and no more, and what no page links to makes room", () => {
    const { db, site, read } = rig();
    const page = read("", []);
    const most = config.files.perSite;
    for (let i = 0; i < most + 500; i += 5000) recordFiles(db, site, page, many(i, 5000));
    recordFiles(db, site, page, many(0, most + 500));
    expect(fileList(db, site)).toMatchObject({ files: most, full: true });
    recordFiles(db, site, page, many(9_000_000, 3));
    expect(fileList(db, site)).toMatchObject({ files: 3, full: false });
    expect((db.prepare("select count(*) as n from files").get() as { n: number }).n).toBeLessThanOrEqual(most);
  });
  it("does not keep other sites' files waiting", () => {
    const { db, site, read } = rig();
    recordFiles(db, site, read("", []), many(0, 100));
    const other = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
    const page = db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://two.test/', '', '') returning id").get(other) as { id: number };
    recordFiles(db, other, page.id, [DOC]);
    expect(dueFiles(db, 2).map((f) => f.url)).toContain(DOC);
  });
});

it("downloads one row for each page that links to each file", () => {
  const { db, site, read } = rig();
  read("", [PDF]);
  read("about", [PDF, DOC]);
  const lines = [...exportFiles(db, site).lines];
  expect(lines).toHaveLength(4);
  expect(lines[0]).toContain("linked from");
});

/** A file as it is now, as the one that asks for its grade was given it. */
const asked = (db: ReturnType<typeof openDb>, id: number) => db.prepare("select id, url, size, modified_at as modifiedAt from files where id = ?").get(id) as { id: number; url: string; size: number | null; modifiedAt: string | null };

describe("the grade of a file", () => {
  const DAY = 86_400_000;
  const NOW = new Date("2027-01-10T12:00:00Z");
  const later = (days: number) => new Date(NOW.getTime() + days * DAY);
  const there = { answer: "file", httpStatus: 200, size: 10, modifiedAt: "2026-12-14T00:00:00.000Z", problem: null } as const;
  const graded = (score: number, grade: string) => ({ is: "graded", score, grade, reportUrl: "https://audit.test/report/ab12", expiresAt: "2028-01-10T12:00:00.000Z" }) as const;
  const one = (facts: Parameters<typeof keepFileFacts>[2] = there) => {
    const r = rig();
    r.read("", [PDF]);
    const id = fileList(r.db, r.site).rows[0]!.id;
    keepFileFacts(r.db, id, facts, NOW);
    return { ...r, id, row: () => fileList(r.db, r.site).rows[0]! };
  };

  it("is asked for once the file is known to be there, and is then kept", () => {
    const { db, id, row } = one();
    expect(gradeDue(db, NOW)).toEqual({ id, siteId: 1, url: PDF, size: there.size, modifiedAt: there.modifiedAt });
    expect(row().grade).toBeNull();
    expect(fileList(db, 1).toGrade).toBe(1);
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    expect(fileList(db, 1).toGrade).toBe(0);
    expect(gradeDue(db, later(300))).toBeNull();
    expect(row().grade).toEqual({ grade: "F", score: 49, reportUrl: "https://audit.test/report/ab12", at: NOW.toISOString(), changedSince: false });
  });

  it("is never asked for a file that is not found, or that no page shows a link to", () => {
    expect(gradeDue(one({ answer: "missing", httpStatus: 404, size: null, modifiedAt: null, problem: null }).db, NOW)).toBeNull();
    const { db, site, read, id } = one();
    recordFiles(db, site, read("", [PDF]), [PDF], [PDF]);
    expect(gradeDue(db, NOW)).toBeNull();
    expect(id).toBeGreaterThan(0);
  });

  it("is asked for again when the file changed, and says so until then", () => {
    const { db, id, row } = one();
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    keepFileFacts(db, id, { ...there, size: 11 }, later(7));
    expect(gradeDue(db, later(7))).toMatchObject({ id, url: PDF });
    expect(row().grade).toMatchObject({ grade: "F", changedSince: true });
    keepGrade(db, asked(db, id), { is: "refused", why: "It is password-protected." }, later(7));
    expect(row()).toMatchObject({ grade: null, notGraded: "It is password-protected." });
  });

  it("is asked for again before its report ends, and sooner for a file with no date", () => {
    const { db, id } = one();
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    expect(gradeDue(db, new Date("2028-01-05T12:00:00Z"))).not.toBeNull();
    const undated = one({ ...there, size: null, modifiedAt: null });
    keepGrade(undated.db, asked(undated.db, undated.id), graded(49, "F"), NOW);
    expect(gradeDue(undated.db, later(60))).toBeNull();
    expect(gradeDue(undated.db, later(91))).not.toBeNull();
  });

  it("stays when the file could not be graded today, which is tried again tomorrow", () => {
    const { db, id, row } = one();
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    keepGrade(db, asked(db, id), { is: "later", why: "It took too long." }, later(400));
    expect(row().grade).toMatchObject({ grade: "F" });
    expect(gradeDue(db, later(400))).toBeNull();
    expect(gradeDue(db, later(402))).not.toBeNull();
  });

  it("remembers the grade before, and calls a file replaced only when it is another file", () => {
    const { db, site, id, row } = one();
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    expect(row().before).toBeNull();
    expect(fileList(db, site)).toMatchObject({ better: 0, worse: 0 });
    // The same file, and the same grade: nothing new.
    keepGrade(db, asked(db, id), graded(49, "F"), later(1));
    expect(fileDetail(db, site, id)!.history).toHaveLength(1);
    // The same file with another score: the tests changed, not the file.
    keepGrade(db, asked(db, id), graded(55, "F"), later(2));
    expect(row().before).toMatchObject({ grade: "F", score: 49, replaced: false });
    expect(fileList(db, site)).toMatchObject({ better: 0, worse: 0 });
    // Another file: not said to be better before it is graded.
    keepFileFacts(db, id, { ...there, size: 11 }, later(7));
    expect(fileList(db, site)).toMatchObject({ better: 0, worse: 0 });
    keepGrade(db, asked(db, id), graded(96, "A"), later(7));
    expect(row()).toMatchObject({ grade: { grade: "A", score: 96 }, before: { grade: "F", score: 55, replaced: true } });
    expect(fileList(db, site, { moved: "better" })).toMatchObject({ total: 1, better: 1, worse: 0 });
    expect(fileList(db, site, { moved: "worse" }).total).toBe(0);
    expect(fileDetail(db, site, id)!.history.map((g) => [g.grade, g.score, g.replaced])).toEqual([["A", 96, true], ["F", 55, false], ["F", 49, null]]);
    expect([...exportFiles(db, site).lines][1]).toContain("yes");
    // And a worse one.
    keepFileFacts(db, id, { ...there, size: 12 }, later(14));
    keepGrade(db, asked(db, id), graded(60, "D"), later(14));
    expect(fileList(db, site)).toMatchObject({ better: 0, worse: 1 });
  });

  it("does not say whether a file is another when its server gives neither size nor date", () => {
    const { db, site, id, row } = one({ ...there, size: null, modifiedAt: null });
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    keepGrade(db, asked(db, id), graded(96, "A"), later(91));
    expect(row().before).toMatchObject({ score: 49, replaced: null });
    expect(fileList(db, site)).toMatchObject({ better: 0, worse: 0 });
  });

  it("a file is checked again at once when asked: its server first, then its grade; not another site’s, nor one no page shows", () => {
    const { db, site, read, id } = one();
    keepGrade(db, asked(db, id), graded(49, "F"), NOW);
    expect([dueFiles(db, 5, NOW).length, gradeDue(db, NOW)]).toEqual([0, null]);
    expect(checkFileAgain(db, site + 1, id)).toBe(false);
    expect(checkFileAgain(db, site, id)).toBe(true);
    expect([dueFiles(db, 5, NOW).map((f) => f.id), gradeDue(db, NOW)]).toEqual([[id], null]);
    keepFileFacts(db, id, there, NOW);
    expect(gradeDue(db, NOW)).toMatchObject({ id });
    recordFiles(db, site, read("", [PDF]), []);
    expect(checkFileAgain(db, site, id)).toBe(false);
  });

  it("puts the worst first, those without one last, and counts each", () => {
    const { db, site, read } = rig();
    read("", [PDF, DOC, "https://files.test/new.pdf"]);
    for (const f of fileList(db, site).rows) {
      keepFileFacts(db, f.id, there, NOW);
      if (f.url !== PDF) keepGrade(db, asked(db, f.id), f.url === DOC ? graded(95, "A") : graded(12, "F"), NOW);
    }
    expect(fileList(db, site)).toMatchObject({ sort: "grade", dir: "asc", grades: { A: 1, F: 1 }, ungraded: 1 });
    expect(fileList(db, site).rows.map((f) => f.name)).toEqual(["new.pdf", "form.docx", "Annual Report.pdf"]);
    expect(fileList(db, site, { grade: "F" }).rows.map((f) => f.name)).toEqual(["new.pdf"]);
    expect(fileList(db, site, { grade: "none" }).rows.map((f) => f.name)).toEqual(["Annual Report.pdf"]);
    expect([...exportFiles(db, site, { grade: "F" }).lines][1]).toContain("https://audit.test/report/ab12");
  });
});

it("each file names a page to find it on: one that shows the link, when there is one", () => {
  const { db, site, read } = rig();
  recordFiles(db, site, read("a", []), [PDF], [PDF]);
  const b = read("b", [PDF]);
  expect(fileList(db, site).rows[0]!.page).toEqual({ id: b, url: `${BASE}b` });
});

it("counts a site's files for its card, and says when pages are still to be read for them", () => {
  const { db, site, read } = rig();
  expect(filesLinked(db, site)).toBeNull();
  const old = read("old", undefined);
  expect(filesLinked(db, site)).toBeNull();
  read("", [PDF, DOC]);
  expect(filesLinked(db, site)).toEqual({ count: 2, complete: false });
  recordFiles(db, site, old, [PDF, "https://files.test/hidden.pdf"], ["https://files.test/hidden.pdf"]);
  expect(filesLinked(db, site)).toEqual({ count: 2, complete: true });
});

describe("what a grade must never do", () => {
  const NOW = new Date("2026-12-28T12:00:00Z");
  const F = { is: "graded", grade: "F", score: 12, reportUrl: "https://audit.test/report/x", expiresAt: "2027-12-28T12:00:00.000Z" } as const;
  const facts = { answer: "file", httpStatus: 200, size: 10, modifiedAt: "2026-12-01T00:00:00.000Z", problem: null } as const;
  const two = () => {
    const { db, site, read } = rig();
    const page = read("", Array.from({ length: 50 }, (_, i) => `https://files.test/${i}.pdf`));
    const other = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
    const their = db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, 'https://two.test/', '', '') returning id").get(other) as { id: number };
    recordFiles(db, other, their.id, [DOC]);
    for (const f of dueFiles(db, 100, NOW)) keepFileFacts(db, f.id, facts, NOW);
    return { db, site, other, page };
  };

  it("one site's many files, graded or stuck, do not keep another's waiting", () => {
    const { db, site, other } = two();
    let last = 0;
    const served = Array.from({ length: 4 }, () => {
      const file = gradeDue(db, NOW, last)!;
      last = file.siteId;
      // Nothing is kept: as when each ends in a wait.
      return file.siteId;
    });
    expect(served).toEqual([site, other, site, other]);
  });

  it("the grade of a file that was another when it was asked for is not kept", () => {
    const { db } = two();
    const file = gradeDue(db, NOW)!;
    keepFileFacts(db, file.id, { ...facts, size: 11 }, NOW);
    expect(keepGrade(db, file, F, NOW)).toBe(false);
    expect(db.prepare("select grade, grade_due_at from files where id = ?").get(file.id)).toEqual({ grade: null, grade_due_at: null });
    // Nor when its number has been given to another file meanwhile.
    expect(keepGrade(db, { ...asked(db, file.id), url: "https://two.test/first.pdf" }, F, NOW)).toBe(false);
    expect(keepGrade(db, gradeDue(db, NOW)!, F, NOW)).toBe(true);
  });

  it("a report that never ends does not make its file due again at once, nor never", () => {
    const { db } = two();
    const file = gradeDue(db, NOW)!;
    keepGrade(db, file, { ...F, expiresAt: "+012026-01-01T00:00:00.000Z" }, NOW);
    const { due } = db.prepare("select grade_due_at as due from files where id = ?").get(file.id) as { due: string };
    expect(due.slice(0, 4)).toBe("2028");
  });
});

it("a download reads the links of a file at a time, and its rows are every link", () => {
  const { db, site, read } = rig();
  for (const path of ["b", "a", ""]) read(path, [PDF, DOC]);
  const { lines } = exportFiles(db, site);
  expect([...lines].slice(1).map((l) => l.split(",")[3])).toEqual([BASE, `${BASE}a`, `${BASE}b`, BASE, `${BASE}a`, `${BASE}b`]);
});

it("a page with more links than are read makes the count “at least”", () => {
  const { db, site, read } = rig();
  const page = read("", [PDF]);
  expect(filesLinked(db, site)).toEqual({ count: 1, complete: true });
  recordFiles(db, site, page, [PDF, ...Array.from({ length: config.files.linksPerPage }, (_, i) => `https://one.test/${i}`)]);
  expect(filesLinked(db, site)).toEqual({ count: 1, complete: false });
  expect(fileList(db, site).full).toBe(true);
  recordFiles(db, site, page, [PDF]);
  expect(filesLinked(db, site)).toEqual({ count: 1, complete: true });
  // A page that could not be read may link to more.
  read("lost", undefined, "blocked");
  expect(filesLinked(db, site)).toEqual({ count: 1, complete: false });
});

it("lists as without a grade the files it counts so: one that is not found is counted apart", () => {
  const { db, site, read } = rig();
  read("", [PDF, DOC]);
  const now = new Date("2026-12-28T12:00:00Z");
  for (const f of dueFiles(db, 5, now)) keepFileFacts(db, f.id, { answer: f.url === DOC ? "missing" : "file", httpStatus: 200, size: 1, modifiedAt: null, problem: null } as never, now);
  expect(fileList(db, site)).toMatchObject({ ungraded: 1, broken: 1 });
  expect(fileList(db, site, { grade: "none" }).rows.map((f) => f.url)).toEqual([PDF]);
});
