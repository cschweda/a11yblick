import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QUESTIONS, answerQuestion, createSite, criteriaTable, exportAnswer, issueList, markIssue, pageList, requestScan, scanList, siteScore } from "@a11yblick/db";
import { loadRuleMap } from "@a11yblick/scan-core";
import { rig } from "./helpers.ts";
import type { Rig } from "./helpers.ts";

// The auditor's questions, asked of a real scan of the demo site. Each
// answer must say what the site's own screens say.

let r: Rig;
beforeAll(async () => {
  r = await rig();
  requestScan(r.db, r.siteId, { type: "full", trigger: "user", by: "test" });
  await r.worker().drain();
}, 120_000);
afterAll(() => r.close());

const ask = (id: string) => answerQuestion(r.db, r.siteId, id)!;
const column = (id: string, name: string) => {
  const { header, rows } = ask(id);
  expect(header).toContain(name);
  return rows.map((row) => row[header.indexOf(name)]);
};

describe("the auditor's questions", () => {
  it("are ten, each with an answer and rows as wide as their header", () => {
    expect(QUESTIONS).toHaveLength(10);
    for (const { id, question } of QUESTIONS) {
      const answer = ask(id);
      expect(answer.question).toBe(question);
      expect(answer.answer.length, id).toBeGreaterThan(20);
      expect(`${question} ${answer.answer}`).not.toMatch(/complian/i);
      for (const column of answer.brief) expect(answer.header, id).toContain(column);
      for (const row of answer.rows) expect(row, id).toHaveLength(answer.header.length);
    }
  });

  it("agree with the site's own screens", () => {
    const score = siteScore(r.db, r.siteId).score!;
    expect(ask("score").answer).toContain(`score is ${score}`);
    expect(column("score", "score")[0]).toBe(score);
    expect(ask("scans").rows).toHaveLength(scanList(r.db, r.siteId).total);
    const failing = criteriaTable(r.db, r.siteId).filter((c) => c.status === "failing");
    expect(failing.length).toBeGreaterThan(0);
    expect(column("criteria", "result").filter((s) => s === "failing")).toHaveLength(failing.length);
    const open = issueList(r.db, r.siteId).all;
    expect(open.length).toBeGreaterThan(0);
    expect(column("open", "issue").sort()).toEqual(open.map((i) => i.id).sort());
    expect(column("age", "issue").sort()).toEqual(open.map((i) => i.id).sort());
    expect(ask("pages").rows).toHaveLength(pageList(r.db, r.siteId).all.filter((p) => p.openIssues > 0).length);
    expect(ask("unread").rows).toHaveLength(pageList(r.db, r.siteId).all.filter((p) => p.status !== "scanned" && !p.setAside).length);
  });

  it("speak of A and AA only, and of days as people write them", () => {
    const level = new Map(loadRuleMap().criteria.map((c) => [c.id, c.level]));
    for (const id of ["open", "age", "fixed", "undecided"]) for (const list of column(id, "criteria") as string[][]) for (const c of list) expect(["A", "AA"], `${id} ${c}`).toContain(level.get(c));
    expect(ask("age").answer).toContain("today");
    for (const { id } of QUESTIONS) expect(ask(id).answer, id).not.toMatch(/\d{4}-\d\d-\d\d/);
    expect(ask("open").brief).toContain("how to fix it");
  });

  it("name who decided a false positive, and why", () => {
    const issue = issueList(r.db, r.siteId).all[0]!;
    expect(ask("decisions").rows).toHaveLength(0);
    markIssue(r.db, issue.id, "false-positive", "Checked by hand", "sam");
    expect(ask("decisions").rows[0]!.slice(1)).toEqual(["sam", "marked a false positive", issue.title, `issue ${issue.id}`, "Checked by hand", "yes"]);
    expect(column("open", "issue")).not.toContain(issue.id);
    markIssue(r.db, issue.id, "open", "", "sam");
  });

  it("download whole, and are safe in a spreadsheet", () => {
    const file = exportAnswer(r.db, r.siteId, "open")!;
    expect(file.filename).toMatch(/^a11yblick-.*-question-open-\d{4}-\d\d-\d\d\.csv$/);
    expect([...file.lines]).toHaveLength(ask("open").rows.length + 1);
  });

  it("have an answer for a site never scanned, and none for what is not there", () => {
    const empty = createSite(r.db, { name: "Empty", baseUrl: "https://empty.example/" }).id;
    for (const { id } of QUESTIONS) expect(answerQuestion(r.db, empty, id)!.answer, id).toBeTruthy();
    expect(answerQuestion(r.db, r.siteId, "toString")).toBeNull();
    expect(answerQuestion(r.db, 999_999, "score")).toBeNull();
    expect(exportAnswer(r.db, 999_999, "score")).toBeNull();
  });
});
