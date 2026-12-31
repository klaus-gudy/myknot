// Excel files are read in the browser, and only the cells are sent, as text.

export type Sheet = { name: string; list: string };

/** A cell as text. Days come as midnight UTC. */
const textOf = (cell: unknown) => (cell instanceof Date ? cell.toISOString().slice(0, 10) : cell === null || cell === undefined ? "" : String(cell));

/** Writes rows as a list that `readImport` understands. */
export const rowsToList = (rows: unknown[][]) =>
  rows
    .map((row) =>
      row
        .map(textOf)
        .map((text) => (/[\t\n\r"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text))
        .join("\t"),
    )
    .join("\n");

/** The sheets of an .xlsx file that have something in them. Throws if it isn't one. */
export async function readExcel(file: File): Promise<Sheet[]> {
  // Loaded only when someone chooses such a file.
  const { default: readSheets } = await import("read-excel-file/browser");
  return (await readSheets(file))
    .filter(({ data }) => data.some((row) => row.some((cell) => cell !== null)))
    .map(({ sheet, data }) => ({ name: sheet, list: rowsToList(data) }));
}
