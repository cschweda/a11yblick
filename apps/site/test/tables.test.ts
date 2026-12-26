import { expect, test } from "vitest";
import { numberRows } from "../src/tables.ts";

test("each row gets its number, and the header its name", () => {
  expect(numberRows('<table><thead><tr><th scope="col">A</th></tr></thead><tbody><tr class="go"><td>x</td></tr>\n<tr><td>y</td></tr></tbody></table>')).toBe(
    '<table><thead><tr><th scope="col" class="count">No.</th><th scope="col">A</th></tr></thead><tbody><tr class="go"><td class="count">1</td><td>x</td></tr>\n<tr><td class="count">2</td><td>y</td></tr></tbody></table>',
  );
});

test("each table begins at 1, and one that says why it has no numbers is left alone", () => {
  const one = "<table><tr><th>A</th></tr><tr><td>x</td></tr></table>";
  const figures = '<table data-uncounted="figures"><tr><th>A</th></tr><tr><td>99.5</td></tr></table>';
  expect(numberRows(one + figures + one)).toBe(numberRows(one) + figures + numberRows(one));
});
