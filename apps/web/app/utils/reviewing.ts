// Needs review: the number beside each element, and which of those left a list
// shows. A judged row stays in its place until the list is read again, so the
// rows on the screen are not the same as the rows still to do.

/** Row id to number. When a verdict takes a row off the list (`leaves`), it has none, and those below move up by one. */
export function countLeft(rows: readonly { id: number }[], judged: Readonly<Record<number, unknown>>, start: number, leaves: boolean): Map<number, number> {
  const numbers = new Map<number, number>();
  for (const row of rows) if (!leaves || !(row.id in judged)) numbers.set(row.id, start + numbers.size + 1);
  return numbers;
}

/** "1–50 of 75 pages", "51 of 51 pages", "1 page": `what` is the plural, its first word the thing counted. */
export function shownOf(from: number, to: number, total: number, what: string): string {
  const n = (v: number) => v.toLocaleString("en-US");
  if (total === 1) return `1 ${what.replace(/s\b/, "")}`;
  return `${from === to ? n(from) : `${n(from)}–${n(to)}`} of ${n(total)} ${what}`;
}

/** What a list shows, and where the lists before and after it begin. `shown` counts only the rows still to do. */
export function turnFrom({ start, shown, total, size }: { start: number; shown: number; total: number; size: number }): { from: number; to: number; previous: number | null; next: number | null } {
  const end = start + shown;
  return { from: shown ? start + 1 : 0, to: shown ? end : 0, previous: start > 0 ? Math.max(0, start - size) : null, next: end < total ? end : null };
}
