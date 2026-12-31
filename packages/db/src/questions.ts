import { stored, storedTexts } from "./stored.ts";
import type { Db } from "./open.ts";
import { loadRuleMap } from "@a11yblick/scan-core/light";
import { faultHelp } from "./help.ts";
import { criteriaTable, csv, failureOf, fixedFacts, isAA, issueList, pageList, scanList, scoreHistory, scoreShown, titleOf } from "./views.ts";
import type { Csv } from "./views.ts";

// Ten questions an auditor, counsel or a manager asks about one site
// (Admin, Answers for auditors). Each is answered in a sentence and in rows,
// read from the database when it is asked. Only what counts toward WCAG 2.1
// A and AA is in them. Times are UTC, as they are stored.

type Cell = string | number | null | string[];

export interface Answer {
  id: string;
  question: string;
  /** the answer in a sentence or two */
  answer: string;
  header: string[];
  /** the columns shown on screen and on paper; a file has them all */
  brief: string[];
  rows: Cell[][];
}

const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
/** A date as people write it, in the instance's own time zone. */
const day = (at: string | null | undefined) => (at ? new Date(at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "an unknown date");
const LEVEL = new Map(loadRuleMap().criteria.map((c) => [c.id, c.level]));
/** The A and AA criteria among these: an A or AA failure can touch an AAA criterion too, and that is not what is asked. */
const aa = (criteria: string[]) => criteria.filter((c) => LEVEL.get(c) === "A" || LEVEL.get(c) === "AA");
const DAY_MS = 86_400_000;

interface Asked {
  question: string;
  ask(db: Db, siteId: number, now: Date): Omit<Answer, "id" | "question">;
}

const asked: Record<string, Asked> = {
  score: {
    question: "What is the site’s score, and how has it changed?",
    ask(db, siteId) {
      const now = scoreShown(db, siteId);
      const history = scoreHistory(db, siteId, 1_000_000);
      const first = history.find((h) => h.score !== null);
      const step = history.findLast((h) => h.byRule);
      return {
        answer:
          now.score === null
            ? "There is no score yet: no page has been scanned with a result."
            : `The automated WCAG 2.1 AA score is ${now.score}, from ${n(now.pagesIncluded, "page")}.${first ? ` The first score on record is ${first.score}, on ${day(first.at)}.` : ""}${step ? ` The way the score is worked out changed on ${day(step.at)}, which made it ${step.score}: a figure from before that day cannot be compared with one from after it.` : ""} It is the result of automated testing, not a statement of conformance.`,
        brief: ["when (UTC)", "score", "pages counted", "pages not read", "because of", "what changed in the tool"],
        header: ["when (UTC)", "score", "pages counted", "pages not read", "provisional", "because of", "scan", "what changed in the tool", "note", "checks waiting for a person"],
        rows: history.reverse().map((h) => [h.at, h.score, h.pagesIncluded, h.pagesNotRead, h.provisional ? "yes" : "no", h.cause === "scan" ? "a scan" : h.byRule ? "a change in how the score is worked out" : "a reviewer’s decision", h.scanId, h.versionChange ?? "", h.note ?? "", h.waiting ?? "not kept"]),
      };
    },
  },
  scans: {
    question: "How often is the site tested, and when was the last time?",
    ask(db, siteId) {
      const rows: ReturnType<typeof scanList>["rows"] = [];
      for (let offset = 0; ; offset += 200) {
        const part = scanList(db, siteId, { limit: 200, offset }).rows;
        rows.push(...part);
        if (part.length < 200) break;
      }
      const done = rows.filter((s) => s.state === "completed");
      return {
        answer: done.length ? `${n(done.length, "scan")} completed since ${day(done.at(-1)!.finishedAt)}. The last one finished on ${day(done[0]!.finishedAt)}.` : "No scan has been completed yet.",
        brief: ["scan", "started (UTC)", "finished (UTC)", "kind", "result", "pages read", "score after"],
        header: ["scan", "started (UTC)", "finished (UTC)", "kind", "started by", "result", "pages read", "score after", "engines"],
        rows: rows.map((s) => [s.id, s.startedAt, s.finishedAt, s.type, s.trigger, s.state, s.pagesRead, s.score, s.engines]),
      };
    },
  },
  criteria: {
    question: "Which WCAG 2.1 A and AA requirements does it fail?",
    ask(db, siteId) {
      const table = criteriaTable(db, siteId);
      const count = (status: string) => table.filter((c) => c.status === status).length;
      const untested = table.filter((c) => !c.automated).length;
      const order = ["failing", "needs review", "passing", "settled by a person", "not applicable", "not testable automatically"];
      return {
        answer: `Of the ${table.length} level A and AA success criteria, automated tests found failures of ${count("failing")}. No automated rule covers ${n(untested, "criterion", "criteria")}, and a person must check ${untested === 1 ? "it" : "them"}.`,
        brief: ["criterion", "name", "level", "result", "pages failing", "open issues"],
        header: ["criterion", "name", "level", "result", "pages failing", "pages passing", "pages waiting for a person", "pages settled by a person", "open issues", "W3C explanation"],
        rows: [...table].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.pagesFailing - a.pagesFailing).map((c) => [c.id, c.title, c.level, c.status, c.pagesFailing, c.pagesPassing, c.pagesWaiting, c.pagesSettled, c.issues, c.understanding]),
      };
    },
  },
  open: {
    question: "What is wrong now, and how is it fixed?",
    ask(db, siteId) {
      const { all } = issueList(db, siteId);
      const others = all.filter((i) => i.embedded.length).length;
      return {
        answer: all.length ? `${n(all.length, "issue")} open, on ${n(pageList(db, siteId).all.filter((p) => p.openIssues > 0).length, "page")}. Those whose repair would raise the score most come first.${others ? ` ${n(others, "issue")} of these ${others === 1 ? "is" : "are"} only inside content embedded from another address, such as a map or a chart. Only whoever made or supplies that content can fix ${others === 1 ? "it" : "them"}.` : ""}` : "No A or AA failure found by automated testing is open.",
        brief: ["issue", "what is wrong", "how to fix it", "criteria", "pages", "places"],
        header: ["issue", "what is wrong", "how to fix it", "criteria", "level", "severity", "whose", "pages", "places", "first seen (UTC)", "last seen (UTC)"],
        rows: all.map((i) => {
          const help = faultHelp(i.check, i.title);
          return [i.id, help.wrong || i.title, help.fix, aa(i.criteria), i.level, i.severity, i.embedded.length ? `third party: ${i.embedded.map((e) => e.name ?? e.host).join(", ")}` : i.owner, i.pages, i.openOccurrences, i.firstSeen, i.lastSeen];
        }),
      };
    },
  },
  pages: {
    question: "Which pages have the most problems?",
    ask(db, siteId) {
      const rows = pageList(db, siteId, { sort: "issues" }).all.filter((p) => !p.setAside);
      const bad = rows.filter((p) => p.openIssues > 0);
      return {
        answer: `${n(bad.length, "page")} of ${rows.length.toLocaleString("en-US")} ${bad.length === 1 ? "has" : "have"} an open A or AA issue.`,
        brief: ["page", "open issues", "criteria failed", "waiting for a person", "last read (UTC)"],
        header: ["page", "open issues", "criteria failed", "waiting for a person", "last read (UTC)"],
        rows: bad.map((p) => [p.url, p.openIssues, p.failedCriteria, p.needsReview, p.lastScanned]),
      };
    },
  },
  fixed: {
    question: "What has been fixed, and when?",
    ask(db, siteId) {
      const rows = issueList(db, siteId, { state: "fixed" })
        .all.map((issue) => ({ issue, fact: fixedFacts(db, issue.id) }))
        .sort((a, b) => (b.fact?.at ?? "").localeCompare(a.fact?.at ?? "") || b.issue.id - a.issue.id);
      const unsure = issueList(db, siteId, { state: "not-reported" }).total;
      return {
        answer: `${rows.length ? `${n(rows.length, "issue")} fixed.` : "No issue has been recorded as fixed yet."} An issue counts as fixed only when a later scan reads its pages again and no longer finds it.${unsure ? ` ${unsure} more ${unsure === 1 ? "issue is" : "issues are"} no longer reported, but between the two scans a11yblick’s own tests changed, or a dialog box in front of the page covered or uncovered it, which may be why. Those are not recorded as fixed and are not listed here.` : ""}`,
        brief: ["issue", "what was wrong", "criteria", "first seen (UTC)", "found fixed (UTC)", "pages", "shown by scan"],
        header: ["issue", "what was wrong", "criteria", "level", "first seen (UTC)", "found fixed (UTC)", "pages", "places", "shown by scan", "ledger entry", "hash of that entry"],
        rows: rows.map(({ issue, fact }) => [issue.id, issue.title, aa(issue.criteria), issue.level, issue.firstSeen, fact?.at ?? null, fact?.pages ?? null, fact?.elements ?? null, fact?.scanId ?? null, fact?.ledger?.seq ?? null, fact?.ledger?.hash ?? null]),
      };
    },
  },
  age: {
    question: "How long have the open problems been known?",
    ask(db, siteId, now) {
      const rows = issueList(db, siteId, { sort: "points" })
        .all.map((issue) => ({ issue, days: Math.max(0, Math.floor((now.getTime() - Date.parse(issue.firstSeen)) / DAY_MS)) }))
        .sort((a, b) => b.days - a.days || b.issue.pages - a.issue.pages || a.issue.id - b.issue.id);
      return {
        answer: rows.length ? `The oldest open issue was first seen on ${day(rows[0]!.issue.firstSeen)}, ${rows[0]!.days ? `${n(rows[0]!.days, "day")} ago` : "today"}. A problem may be older than the first scan that saw it.` : "No A or AA failure found by automated testing is open.",
        brief: ["issue", "what is wrong", "criteria", "days known", "first seen (UTC)", "pages"],
        header: ["issue", "what is wrong", "criteria", "days known", "first seen (UTC)", "last seen (UTC)", "severity", "whose", "pages"],
        rows: rows.map(({ issue, days }) => [issue.id, issue.title, aa(issue.criteria), days, issue.firstSeen, issue.lastSeen, issue.severity, issue.owner, issue.pages]),
      };
    },
  },
  unread: {
    question: "Which pages could not be tested, and why?",
    ask(db, siteId) {
      const list = pageList(db, siteId, { sort: "url" });
      const all = list.all.filter((p) => !p.setAside);
      const besides = list.leftOut ? ` ${n(list.leftOut, "further address", "further addresses")} that scans leave out, such as a second spelling of a page, or that lead to no web page of the site any more, ${list.leftOut === 1 ? "is" : "are"} not counted here.` : "";
      const rows = all.filter((p) => p.status !== "scanned");
      return {
        answer: (rows.length ? `${n(rows.length, "page")} of ${all.length.toLocaleString("en-US")} ${rows.length === 1 ? "was" : "were"} not read at the last try. Nothing is concluded from such a try: problems already known on the page stay open.` : `All ${n(all.length, "page")} on record were read at the last try.`) + besides,
        brief: ["page", "result of the last try", "reason", "tried (UTC)", "last read (UTC)"],
        header: ["page", "result of the last try", "reason", "HTTP status", "tried (UTC)", "last read (UTC)", "an earlier result counts in the score"],
        rows: rows.map((p) => [p.url, p.status ?? "not scanned", p.reason, p.httpStatus, p.triedAt, p.lastScanned, p.included ? "yes" : "no"]),
      };
    },
  },
  decisions: {
    question: "Which results did a person decide, who, and why?",
    ask(db, siteId) {
      const issues = db.prepare("select i.id, i.check_id, c.name, i.reason, i.decided_by, i.decided_at from issues i left join checks c on c.id = i.check_id where i.site_id = ? and i.state = 'false-positive' and i.scored = 1").all(siteId) as { id: number; check_id: string; name: string | null; reason: string | null; decided_by: string | null; decided_at: string | null }[];
      const verdicts = db
        .prepare(`select r.check_id, c.name, p.url, r.node_path, r.verdict, r.reviewer, r.reviewed_at, r.note, r.basis from review_items r join pages p on p.id = r.page_id left join checks c on c.id = r.check_id where r.site_id = ? and r.verdict <> 'unreviewed' and ${isAA("r.criteria")}`)
        .all(siteId) as { check_id: string; name: string | null; url: string; node_path: string | null; verdict: string; reviewer: string | null; reviewed_at: string | null; note: string | null; basis: string | null }[];
      const aside = pageList(db, siteId).all.filter((p) => p.setAside);
      const rows: Cell[][] = [
        ...issues.map((i): Cell[] => [i.decided_at, i.decided_by, "marked a false positive", failureOf(i.check_id, i.name), `issue ${i.id}`, i.reason, "yes"]),
        ...aside.map((p): Cell[] => [p.setAside!.at, p.setAside!.by, "page set aside", "", p.url, p.setAside!.reason, "yes"]),
        ...verdicts.map((v): Cell[] => [v.reviewed_at, v.reviewer, v.verdict === "fail" ? "judged a failure" : "judged a pass", titleOf(v.check_id, v.name), v.node_path ? `${v.url} ${v.node_path}` : v.url, v.note ?? (v.basis === "measured" ? "its measured contrast meets the ratio" : v.basis === "symbol" ? "it shows only a symbol" : v.basis === "focus" ? "in pictures, it changed clearly when it got keyboard focus" : v.basis === "alike" || v.basis === "cross" ? "judged together with elements built the same way" : v.basis === "picture" ? "seen in a picture, beside other images the scanner could not read" : null), "yes"]),
      ];
      return {
        answer: rows.length ? `${n(issues.length, "issue")} marked a false positive, ${n(aside.length, "page")} set aside, and ${n(verdicts.length, "uncertain result")} judged. Marking a false positive takes the failure out of the score. The check then counts as passed only where an engine passed it elsewhere on the page. Judging an uncertain result never makes a check fail. A check counts as passed only when every question about it is judged a pass. A page set aside is in no figure, and the score says so.` : "None. Every result is as the engines gave it.",
        brief: ["when (UTC)", "who", "decision", "what is checked", "where", "reason"],
        header: ["when (UTC)", "who", "decision", "what is checked", "where", "reason", "can change the score"],
        rows: rows.sort((a, b) => String(b[0] ?? "").localeCompare(String(a[0] ?? ""))),
      };
    },
  },
  undecided: {
    question: "What does a person still need to check?",
    ask(db, siteId) {
      const rows = db
        .prepare(`select r.check_id, c.name, r.criteria, count(*) as items, count(distinct r.page_id) as pages from review_items r left join checks c on c.id = r.check_id where r.site_id = ? and r.present = 1 and r.verdict = 'unreviewed' and ${isAA("r.criteria")} group by r.check_id, r.criteria order by items desc, r.check_id`)
        .all(siteId) as { check_id: string; name: string | null; criteria: string; items: number; pages: number }[];
      const items = rows.reduce((sum, r) => sum + r.items, 0);
      return {
        answer: items ? `${n(items, "result")} ${items === 1 ? "is" : "are"} waiting for a person. None is counted as a failure. The checks concerned are counted as not yet passed, unless another result makes them fail, so the score is lower until they are settled.` : "No question is waiting for a person. Criteria a machine cannot test still need a person.",
        brief: ["what is checked", "criteria", "places", "pages"],
        header: ["what is checked", "criteria", "places", "pages"],
        rows: rows.map((r) => [titleOf(r.check_id, r.name), aa(storedTexts(stored(r.criteria))), r.items, r.pages]),
      };
    },
  },
};

/** The questions, in the order they are shown. */
export const QUESTIONS: { id: string; question: string }[] = Object.entries(asked).map(([id, { question }]) => ({ id, question }));

/** Null when there is no such question or no such site. */
export function answerQuestion(db: Db, siteId: number, id: string, now: Date = new Date()): Answer | null {
  if (!Object.hasOwn(asked, id) || !db.prepare("select 1 from sites where id = ?").get(siteId)) return null;
  const { question, ask } = asked[id]!;
  return { id, question, ...ask(db, siteId, now) };
}

/** Every row of an answer, for a spreadsheet. */
export function exportAnswer(db: Db, siteId: number, id: string, now: Date = new Date()): Csv | null {
  const answer = answerQuestion(db, siteId, id, now);
  return answer && csv(db, siteId, `question-${id}`, answer.header, answer.rows, now);
}
