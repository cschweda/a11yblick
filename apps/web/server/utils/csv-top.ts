import type { Csv } from "@a11yblick/db";

// The top of every CSV file (asked for by the owner, December 29, 2026):
// whoever opens it in a spreadsheet sees at once what made it, when it was
// downloaded, and where to ask. Then an empty line, which a spreadsheet takes
// as the start of the table, and the names of the columns.

const BOM = "\uFEFF";
const cell = (text: string) => `"${text.replaceAll('"', '""')}"`;

export function withTop(file: Csv, { now, timeZone, help, helpNote, note }: { now: Date; timeZone: string; help: string | null; helpNote: string; note: string }): Csv {
  const when = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "long", timeZone }).format(now);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(now).map((p) => [p.type, p.value]));
  const top = [
    "a11yblick: website accessibility results (automated tests, WCAG 2.1 A and AA)",
    `Downloaded from a11yblick on ${when}`,
    help ? `Questions about this file or its results: file a ticket with ${help}. ${helpNote}` : "Questions about this file or its results: ask whoever manages this a11yblick.",
    `${note} The last column of the table says more about this file.`,
  ];
  function* lines() {
    yield `${BOM}${top.map(cell).join("\r\n")}\r\n\r\n`;
    let first = true;
    for (const line of file.lines) {
      yield first ? line.replace(BOM, "") : line;
      first = false;
    }
  }
  // The day is the reader's, like the time at the top, and the time tells two downloads of one day apart.
  return { filename: file.filename.replace(/(-\d{4}-\d\d-\d\d)?\.csv$/, `-${parts.year}-${parts.month}-${parts.day}-${parts.hour}${parts.minute}.csv`), lines: lines() };
}
