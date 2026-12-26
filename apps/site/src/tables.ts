const TAG = (name: string) => new RegExp(`<${name}((?:\\s+[^\\s"'>=]+(?:="[^"]*")?)*)\\s*>`, "g");

/**
 * Every table of a page, with the number of each row in its first column, as
 * in the app. A table is left alone when it says `data-uncounted`: "figures"
 * for a few fixed rows of figures, where a row number would read as one more
 * figure, and "numbered" where the first column already is a number.
 */
export function numberRows(html: string): string {
  return html.replace(/<table([^>]*)>([\s\S]*?)<\/table>/g, (whole, attributes: string, inside: string) => {
    if (attributes.includes("data-uncounted=")) return whole;
    let row = -1;
    const numbered = inside.replace(TAG("tr"), (tag) => {
      row++;
      return row === 0 ? `${tag}<th scope="col" class="count">No.</th>` : `${tag}<td class="count">${row}</td>`;
    });
    return `<table${attributes}>${numbered}</table>`;
  });
}
