import { elsewhereList, elsewhereName } from "./elsewhere.ts";
import { createHash } from "node:crypto";
import { loadRuleMap } from "@a11yblick/scan-core/light";
import { checkHelp, faultHelp } from "./help.ts";
import type { NewNote, Note, NoteAbout } from "./notes.ts";
import type { Db } from "./open.ts";
import { othersReport } from "./others.ts";
import { issueShown } from "./views.ts";

// What a note is about (design §10.7), read from the scan database: put into
// words when the note is written, so that the note can be read when what it
// is about is gone, and looked up again for the report, which says how the
// matter stands now.

/** `number` is the issue's own, which notes from before 1.0.42 were kept under */
type Subject = NewNote["about"] & { number?: string };

/**
 * An entry in Needs review is dropped and made again as scans come and go, and
 * its number can be given to another. So a note on one is kept under what the
 * element is: the same check, place and HTML, as the list itself decides which
 * entries are the same.
 */
export function reviewNoteId(row: { check: string; nodePath: string | null; snippet: string | null; pageId: number }): string {
  return createHash("sha256").update(JSON.stringify([row.check, row.nodePath, row.snippet, row.nodePath === null ? row.pageId : null])).digest("hex").slice(0, 32);
}

const ruleTitle = (check: string) => loadRuleMap().checks[check]?.title ?? check;
/** A failure is named for what is wrong ("Form field has no label"), a question for what the check asks. */
const faultTitle = (check: string) => faultHelp(check, ruleTitle(check)).title;

/** What a note on this would be about, or null when the site has no such thing (or does not show it). */
export function noteSubject(db: Db, siteId: number, kind: NoteAbout, id: string, root: string): Subject | null {
  if (kind === "site") return { kind, id: "", what: "The site as a whole", check: null, pageUrl: null, foundAt: null };
  if (kind === "supplier") {
    if (id.includes("/")) {
      // One item published on another service (design §10.9): known by its own address.
      const item = elsewhereList(db, siteId).find((c) => c.url === id);
      return item ? { kind, id, what: `${elsewhereName(item)}, ${item.url}`, check: null, pageUrl: null, foundAt: null } : null;
    }
    const report = othersReport(db, siteId, root);
    const source = report.sources.find((s) => s.host === id) ?? report.noFailure.find((s) => s.host === id);
    return source ? { kind, id, what: `Content supplied by ${source.name ? `${source.name} (${source.host})` : source.host}`, check: null, pageUrl: null, foundAt: null } : null;
  }
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  if (kind === "page") {
    const page = db.prepare("select url from pages where id = ? and site_id = ?").get(Number(id), siteId) as { url: string } | undefined;
    return page ? { kind, id: page.url, what: "The page", check: null, pageUrl: page.url, foundAt: null } : null;
  }
  if (kind === "issue") {
    const issue = db.prepare("select i.check_id, i.fingerprint, s.started_at from issues i join scans s on s.id = i.first_seen_scan where i.id = ? and i.site_id = ?").get(Number(id), siteId) as { check_id: string; fingerprint: string; started_at: string } | undefined;
    if (!issue || !issueShown(db, Number(id))) return null;
    const urls = db.prepare("select distinct p.url from occurrences o join pages p on p.id = o.page_id where o.issue_id = ? limit 2").all(Number(id)) as { url: string }[];
    return { kind, id: issue.fingerprint, number: id, what: faultTitle(issue.check_id), check: issue.check_id, pageUrl: urls.length === 1 ? urls[0]!.url : null, foundAt: issue.started_at };
  }
  const row = db.prepare("select r.check_id, r.node_path, r.snippet, r.page_id, p.url, s.started_at from review_items r join pages p on p.id = r.page_id join scans s on s.id = r.first_seen_scan where r.id = ? and r.site_id = ?").get(Number(id), siteId) as
    | { check_id: string; node_path: string | null; snippet: string | null; page_id: number; url: string; started_at: string }
    | undefined;
  if (!row) return null;
  const key = reviewNoteId({ check: row.check_id, nodePath: row.node_path, snippet: row.snippet, pageId: row.page_id });
  return { kind, id: key, what: `Referred to a person: ${checkHelp(row.check_id, ruleTitle(row.check_id)).title}, at ${row.node_path ?? "the page as a whole"}`, check: row.check_id, pageUrl: row.url, foundAt: row.started_at };
}

/** One thing that notes are about, with all of them, oldest first. */
export interface NotedMatter {
  kind: NoteAbout;
  /** the page's or the issue's number now, a supplier's host; null when it is gone */
  id: string | null;
  what: string;
  pageUrl: string | null;
  foundAt: string | null;
  /** what is wrong and how to fix it, when it is about one check */
  help: { wrong: string; fix: string } | null;
  /** an issue's state now; null when it is not an issue, or is gone */
  state: string | null;
  /** WCAG 2.1 A and AA failures open now on the page, or in the supplier's content */
  open: string[];
  notes: Note[];
}

/** A site's notes for the report, by what they are about, the matter noted first at the top. */
export function notedMatters(db: Db, siteId: number, notes: Note[], root: string): NotedMatter[] {
  const by = new Map<string, NotedMatter>();
  const issueNow = db.prepare("select i.id from issues i join scans s on s.id = i.first_seen_scan where i.site_id = ? and (i.fingerprint = ? or (i.id = ? and i.check_id = ? and s.started_at = ?))");
  const pageNow = db.prepare("select id from pages where site_id = ? and url = ?");
  /** What the note is about, as it is numbered now. Never by a number alone: after a restore it can be another's. */
  const nowOf = (n: Note): string | null => {
    if (n.aboutKind === "issue") return (issueNow.get(siteId, n.aboutId, /^\d{1,15}$/.test(n.aboutId) ? Number(n.aboutId) : null, n.checkId, n.foundAt) as { id: number } | undefined)?.id.toString() ?? null;
    if (n.aboutKind === "page") return (pageNow.get(siteId, n.pageUrl) as { id: number } | undefined)?.id.toString() ?? null;
    return n.aboutId;
  };
  for (const note of notes) {
    const id = nowOf(note);
    const key = JSON.stringify(id === null ? [note.aboutKind, note.aboutId, note.checkId, note.pageUrl, note.foundAt] : [note.aboutKind, id]);
    let matter = by.get(key);
    if (!matter) {
      const help = note.checkId ? checkHelp(note.checkId, ruleTitle(note.checkId)) : null;
      by.set(key, (matter = { kind: note.aboutKind, id, what: note.about, pageUrl: note.pageUrl, foundAt: note.foundAt, help: help && { wrong: help.wrong, fix: help.fix }, state: null, open: [], notes: [] }));
    }
    matter.notes.push(note);
  }
  let sources: ReturnType<typeof othersReport>["sources"] | null = null;
  for (const m of by.values()) {
    if (m.id === null) continue;
    if (m.kind === "issue") m.state = (db.prepare("select state from issues where id = ? and site_id = ?").get(Number(m.id), siteId) as { state: string } | undefined)?.state ?? null;
    if (m.kind === "page") m.open = (db.prepare("select distinct i.check_id as c from occurrences o join issues i on i.id = o.issue_id where o.page_id = ? and i.site_id = ? and o.state = 'open' and i.scored = 1 and i.state in ('open', 'acknowledged') order by 1").all(Number(m.id), siteId) as { c: string }[]).map((r) => faultTitle(r.c));
    if (m.kind === "supplier") {
      sources ??= othersReport(db, siteId, root).sources;
      m.open = [...new Set((sources.find((s) => s.host === m.id)?.pages ?? []).flatMap((p) => p.failures.map((f) => f.title)))];
    }
  }
  return [...by.values()];
}
