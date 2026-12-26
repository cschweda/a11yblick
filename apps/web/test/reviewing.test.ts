import { expect, test } from "vitest";
import { countLeft, shownOf, turnFrom } from "../app/utils/reviewing.ts";

const rows = [11, 12, 13, 14].map((id) => ({ id }));

test("rows are numbered from the list's start, and a judged one gives its number up", () => {
  expect([...countLeft(rows, {}, 50, true)]).toEqual([[11, 51], [12, 52], [13, 53], [14, 54]]);
  expect([...countLeft(rows, { 12: {} }, 50, true)]).toEqual([[11, 51], [13, 52], [14, 53]]);
  // Shown with every verdict, a judged row stays on the list and keeps its number.
  expect([...countLeft(rows, { 12: {} }, 0, false)]).toEqual([[11, 1], [12, 2], [13, 3], [14, 4]]);
});

test("the list says which of those left it shows", () => {
  expect(turnFrom({ start: 0, shown: 50, total: 75, size: 50 })).toEqual({ from: 1, to: 50, previous: null, next: 50 });
  expect(turnFrom({ start: 50, shown: 25, total: 75, size: 50 })).toEqual({ from: 51, to: 75, previous: 0, next: null });
  expect(turnFrom({ start: 0, shown: 0, total: 0, size: 50 })).toEqual({ from: 0, to: 0, previous: null, next: null });
});

test("after ten were judged, the next list begins with the first one not shown yet", () => {
  // 75 less ten judged: 65 left, 40 of them on this list. Next begins at the 41st, not the 51st.
  expect(turnFrom({ start: 0, shown: 40, total: 65, size: 50 })).toEqual({ from: 1, to: 40, previous: null, next: 40 });
  // Every one here judged: what follows has moved up to this very place.
  expect(turnFrom({ start: 0, shown: 0, total: 25, size: 50 })).toEqual({ from: 0, to: 0, previous: null, next: 0 });
  // Back from a list that began at an uneven place.
  expect(turnFrom({ start: 40, shown: 25, total: 65, size: 50 })).toEqual({ from: 41, to: 65, previous: 0, next: null });
});

test("the line above a list, in words that fit one and many", () => {
  expect(shownOf(1, 50, 2527, "pages")).toBe("1–50 of 2,527 pages");
  expect(shownOf(51, 51, 51, "pages")).toBe("51 of 51 pages");
  expect(shownOf(1, 1, 1, "pages")).toBe("1 page");
  expect(shownOf(1, 1, 1, "elements left to judge")).toBe("1 element left to judge");
  expect(shownOf(0, 0, 0, "scans")).toBe("0 of 0 scans");
});
