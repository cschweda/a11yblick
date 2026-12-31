// Writes the pages that come from the repository's own documents, so that
// docs/*.md stays the one source of them. Run by `npm run build` and `dev`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const REPO = "https://github.com/cschweda/a11yblick";

interface Page { to: string; from: string; title: string; description: string; /** the numbered sections it takes; all when left out */ only?: number[]; before?: string }
const DC = "Commands are run on the server, in the folder `a11yblick` was cloned to. `dc` stands for `docker compose --project-directory deploy -f deploy/<your compose file>`.\n";
export const PAGES: Page[] = [
  { to: "use/for-editors", from: "guide-for-editors", title: "For content editors", description: "What the number means, how to find what is yours to fix, and how to see that a fix worked." },
  { to: "develop/pull-requests", from: "ci", title: "Check a pull request", description: "Compare a preview with the live site and list only the accessibility failures that are new." },
  { to: "run/install", from: "install", title: "Install", description: "Set up your own a11yblick on a Linux server with Docker." },
  { to: "run/updating", from: "operations", only: [1, 4], title: "Update", description: "How to update an instance, and what to do when an update goes wrong.", before: DC },
  { to: "run/backups", from: "operations", only: [2, 3], title: "Back up and restore", description: "The nightly backup, the encrypted off-site copy, and how to restore either.", before: DC },
  { to: "run/firewalls", from: "operations", only: [5], title: "Sites behind a firewall", description: "What to ask for when a firewall blocks the scanner." },
  { to: "run/upkeep", from: "operations", only: [6, 7, 8, 9], title: "Upkeep", description: "The weekly self-test, what is kept and for how long, logs, and moving to another server.", before: DC },
  { to: "run/monitoring", from: "operations", only: [10], title: "Watch it from outside", description: "How to set up an uptime monitor for an instance." },
  { to: "run/troubleshooting", from: "runbook", title: "Troubleshooting", description: "What each thing that can go wrong looks like, what it means, and what to do." },
  { to: "run/without-the-maintainer", from: "if-the-maintainer-is-unavailable", title: "If the maintainer is unavailable", description: "One page for someone who has to look after an instance and does not know how it is built." },
];

/** Where a document's section is on this site. */
export function linkTo(doc: string, section?: number): string {
  const page = PAGES.find((p) => p.from === doc && (section === undefined || !p.only || p.only.includes(section))) ?? PAGES.find((p) => p.from === doc);
  return page ? `/${page.to}/` : `${REPO}/blob/main/docs/${doc}.md`;
}

export function render(page: Page, source: string): string {
  // Links first, while the section numbers they name are still there.
  let text = source
    .replace(/\[([\w-]+)\.md\]\(\1\.md\)(?:, section (\d+))?/g, (_, doc: string, n?: string) => {
      const to = linkTo(doc, n ? Number(n) : undefined);
      return `[${PAGES.find((p) => `/${p.to}/` === to)?.title ?? `${doc}.md`}](${to})`;
    })
    .replace(/`docs\/([\w-]+)\.md`/g, (whole, doc: string) => (PAGES.some((p) => p.from === doc) ? `[${PAGES.find((p) => p.from === doc)!.title}](${linkTo(doc)})` : whole));
  // The title is the page's own, and so is the list of contents.
  text = text.replace(/^# .*\n/, "").replace(/^## Contents\n[\s\S]*?(?=^## )/m, "");
  const [intro, ...sections] = text.split(/^(?=## )/m);
  const number = (s: string) => Number(/^## (\d+)\. /.exec(s)?.[1] ?? 0);
  const wanted = page.only ? sections.filter((s) => page.only!.includes(number(s))) : sections;
  if (page.only && wanted.length !== page.only.length) throw new Error(`${page.from}.md: a section of ${page.to} is missing.`);
  // What a page of its own is about needs no heading that repeats its title.
  const body = [page.only ? (page.before ?? "") : intro!, ...wanted].join("\n").replace(/^## \d+\. /gm, "## ")
    // "(section 8)" and "as in section 3" point within the same document.
    .replace(/section (\d+)/g, (whole, n: string) => { const s = sections.find((x) => number(x) === Number(n)); if (!s) return whole; const name = /^## \d+\. (.*)$/m.exec(s)![1]!; return `[${name}](${linkTo(page.from, Number(n))}#${slug(name)})`; });
  return `---\ntitle: ${JSON.stringify(page.title)}\ndescription: ${JSON.stringify(page.description)}\neditUrl: ${REPO}/edit/main/docs/${page.from}.md\n---\n\n${body.trim()}\n`;
}
const slug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const page of PAGES) {
    const file = at(`../src/content/docs/${page.to}.md`);
    mkdirSync(file.replace(/\/[^/]*$/, ""), { recursive: true });
    writeFileSync(file, render(page, readFileSync(at(`../../docs/${page.from}.md`), "utf8")));
  }
  console.log(`${PAGES.length} pages written from docs/.`);
}
