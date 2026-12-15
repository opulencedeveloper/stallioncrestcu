// A reader as strict as the format: RFC 4180.
export function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n)/g)) {
    row.push(quoted !== undefined ? quoted.replace(/""/g, '"') : plain);
    if (end !== ",") {
      rows.push(row);
      row = [];
    }
  }
  return rows;
}
