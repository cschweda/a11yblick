// "How this was built": the words of the page, once, for the app (pages/built.vue)
// and for a11yblick.com (apps/site/src/build.ts). It answers how one developer
// can offer this, and says plainly what was made by others, what is not covered
// and that an AI assistant helped to write the software. Decided December 27, 2026.
//
// No number is typed here: they are handed in, from rule-map/proof.json.
// Links are written [label](address); an address that begins with / is on the same site.
// Siteimprove's sentences were read at the addresses given on December 27, 2026.

export interface BuiltCounts {
  countedOn: string;
  engines: { alfa: string; axe: string; ibm?: string };
  tests: { total: number; passed: number };
  act: { run: number; alfa: BuiltEngine; axe: BuiltEngine };
  traps: { total: number; held: number };
  recorded: { pages: number; runsEach: number; identical: number };
}
interface BuiltEngine {
  cases: number;
  correct: number;
  couldNotTell: number;
  missed: number;
  falsePositives: number;
}
export interface BuiltSection {
  id: string;
  title: string;
  paragraphs?: string[];
  table?: { caption: string; head: [string, string, string]; rows: [string, string, string][] };
  list?: string[];
  /** steps, in order */
  steps?: string[];
  after?: string[];
}

export const BUILT_TITLE = "How this was built";
export const BUILT_LEDE = "a11yblick was written by one developer, around testing engines that Siteimprove, Deque and IBM develop and publish. It tests web pages against WCAG 2.1 A and AA, and keeps a record of the results. The files that those pages link to are graded by a second program, written by the same developer, and are never in the score.";

const int = (n: number) => n.toLocaleString("en-US");
const engine = (name: string, e: BuiltEngine) => `**${name}** gave the published answer on ${int(e.correct)} of the ${int(e.cases)} cases its rules cover. It could not tell on ${int(e.couldNotTell)}, missed a failure on ${int(e.missed)}, and reported a failure that is not one on ${int(e.falsePositives)}.`;

export function built(p: BuiltCounts, day: (iso: string) => string): BuiltSection[] {
  return [
    {
      id: "parts",
      title: "Who made which part",
      paragraphs: ["The rules that decide whether a page element fails were written by Siteimprove and Deque, which publish them as open source. a11yblick uses those rules without changing them. What it adds is everything around them."],
      table: {
        caption: "The parts of a11yblick, and who made each",
        head: ["Part", "Made by", "What it does"],
        rows: [
          ["[Alfa](https://github.com/Siteimprove/alfa)", "Siteimprove", "Tests every page. Its failures count in the score."],
          ["[axe-core](https://github.com/dequelabs/axe-core)", "Deque", "Tests every page. Its failures count in the score."],
          ["[Equal Access Checker](https://github.com/IBMa/equal-access)", "IBM", "Tests each page again as a cross-check. What only it reports goes to a person."],
          ["[Tesseract](https://github.com/tesseract-ocr/tesseract)", "The Tesseract project", "Reads the words in large images, by comparing letter shapes."],
          ["[Chromium](https://www.chromium.org/)", "Google and the Chromium project", "The browser that opens each page."],
          ["[WCAG 2.1](https://www.w3.org/TR/WCAG21/), and test cases for it", "The W3C", "The standard itself, and pages with known answers for checking the engines."],
          ["[File Accessibility Audit](https://github.com/ICJIA/file-accessibility-audit)", "The same developer as a11yblick", "Grades PDF, Word, Excel and PowerPoint files, where an installation of it is connected. Its grades are shown beside the score, and are never in it."],
          ["a11yblick", "One developer", "Finds the pages of a website, runs the engines on them, combines their results, refers open questions to a person, calculates the score, lists the files that pages link to, and keeps the history and the records."],
        ],
      },
      after: ["Two checks that count in the score are a11yblick’s own: an image fails when its description is only a file name, and a page fails when it sets only one of text color and background color. They follow failures [F30](https://www.w3.org/WAI/WCAG21/Techniques/failures/F30) and [F24](https://www.w3.org/WAI/WCAG21/Techniques/failures/F24), published by the W3C."],
    },
    {
      id: "files",
      title: "How files are graded",
      paragraphs: [
        "Web pages and files are tested by two separate programs. a11yblick tests the pages. It also lists the PDF, Word, Excel and PowerPoint files that the pages visibly link to, and can send the address of each file to the [File Accessibility Audit](https://github.com/ICJIA/file-accessibility-audit). That program opens the file, tests it, and returns a letter grade and a score out of 100, with a report.",
        "The File Accessibility Audit is open source under the MIT license. Its rules for grading are its own. It reads PDF files with two open-source programs, [QPDF](https://github.com/qpdf/qpdf) and [PDF.js](https://github.com/mozilla/pdf.js), and can also run [veraPDF](https://verapdf.org/), which tests a PDF against the PDF/UA standard. It reads the contents of Word, Excel and PowerPoint files directly.",
      ],
      list: [
        "**Never in the score.** No grade, and no number of files, changes the score of a website.",
        "**Only where it is connected.** An installation of a11yblick without a File Accessibility Audit lists the files and does not grade them.",
        "**Not every file gets a grade.** The formats that are graded are .pdf, .docx, .xlsx and .pptx. A file in an older format, such as .doc, or one that cannot be opened, is listed with the reason it has no grade.",
        "**An automated grade is not a full review.** Some requirements for files can only be judged by a person.",
      ],
      after: ["One file can be tested without a11yblick at [audit.icjia.app](https://audit.icjia.app/)."],
    },
    {
      id: "siteimprove",
      title: "What it shares with Siteimprove, and what it does not",
      paragraphs: [
        `Siteimprove says of Alfa: “It powers the Siteimprove Accessibility product” ([source](https://alfa.siteimprove.com/code-checker/faq)). a11yblick runs Alfa as Siteimprove publishes it, version ${p.engines.alfa}, with all of its rules. A failure that it reports for WCAG 2.1 A or AA counts, with [two published exceptions](/trust). Alfa’s own result is shown beside the combined score.`,
        "a11yblick is not a copy of Siteimprove’s product, and is not affiliated with Siteimprove. No systematic comparison of the two has been made. Their results can differ, because Siteimprove’s product may use another version of Alfa, other settings, or checks beyond it.",
        "a11yblick does not include:",
      ],
      list: ["Tests of files within the program itself. PDF, Word, Excel and PowerPoint files are graded by [a separate program](#files), where one is connected.", "Scans of pages that need a sign-in.", "Tests of search-engine optimization.", "Tests of content quality, such as spelling and readability, or of performance. Both are planned, and neither is built yet.", "A support contract."],
    },
    {
      id: "check",
      title: "How to check it independently",
      paragraphs: ["The results can be tested without relying on a11yblick or its developer."],
      steps: [
        "Open [Proof](/proof). It shows test pages with a known fault, and what each engine and a11yblick reported on each.",
        "Choose any page that a11yblick has scanned, and test it with [Siteimprove’s free browser extension](https://help.siteimprove.com/support/solutions/articles/80000448491). Siteimprove says that the extension uses the same checking engine as its platform.",
        "Test the same page with [IBM’s free checker](https://www.ibm.com/able/toolkit/tools/).",
        "Compare the lists of Level A and AA failures, not the scores: each product calculates its score differently. A page that has changed since it was scanned, or that is shown at another width, can give other results.",
      ],
      after: ["The [source code](https://github.com/cschweda/a11yblick) is public, and so is every rule for combining the results."],
    },
    {
      id: "tested",
      title: "How the software itself is tested",
      paragraphs: [`These figures were recorded on ${day(p.countedOn)}. They include what the engines got wrong.`],
      list: [
        `The W3C publishes test pages with known answers. The engines are run on ${int(p.act.run)} of them.`,
        engine("Alfa", p.act.alfa),
        engine("axe-core", p.act.axe),
        `Of ${int(p.traps.total)} pages built with a known condition, a11yblick gave the expected result on ${int(p.traps.held)}.`,
        `Of ${int(p.recorded.pages)} recorded real pages, each scanned ${int(p.recorded.runsEach)} times, ${int(p.recorded.identical)} gave the same result every time.`,
        `Of ${int(p.tests.total)} automated tests of the software, ${int(p.tests.passed)} passed.`,
      ],
    },
    {
      id: "ai",
      title: "The use of AI",
      paragraphs: [
        "The software was written by one developer with the help of an AI coding assistant. No AI is used to test pages, grade files or decide results. Every check is a fixed, published rule.",
        "The figures above are measured on the finished software. They do not depend on how it was written.",
      ],
    },
    {
      id: "one",
      title: "What it means to have one developer",
      paragraphs: ["The software has one maintainer. That is a limit, and an organization that relies on it should plan for it."],
      list: [
        "**No outside audit.** No outside organization has audited the software. Its security audits were made within the project, and are published with every finding.",
        "**If the developer stops.** An installed copy runs on the organization’s own server and continues to work. It receives no corrections or newer engines until someone else maintains it.",
        "**Who may take over.** Anyone. The source code is public under the MIT license, and there are written instructions for [when the maintainer is unavailable](https://github.com/cschweda/a11yblick/blob/main/docs/if-the-maintainer-is-unavailable.md).",
        "**The records.** They stay on the organization’s server, and findings can be exported as CSV files.",
      ],
    },
  ];
}

export interface BuiltPiece {
  text: string;
  strong?: boolean;
  href?: string;
}
/** A paragraph in pieces: plain, **strong**, and [linked](address). */
export function builtPieces(text: string): BuiltPiece[] {
  const out: BuiltPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(/\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push(m[1] ? { text: m[1], strong: true } : { text: m[2]!, href: m[3]! });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
