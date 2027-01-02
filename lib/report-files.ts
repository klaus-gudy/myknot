import { strToU8, zipSync } from "fflate";
import { localTime } from "@/lib/dates";
import type { Cell, Column, Report } from "@/lib/reports";

// Reports as files. Both hold: the event and the report's name, what it was
// narrowed by, the single figures, then the table with its totals.

type About = { event: string; narrowed: string; made: Date };
type Row = { cells: { value: Cell; kind: Column["kind"] }[]; bold?: boolean };

function rowsOf({ title, facts, columns, rows, totals }: Report, { event, narrowed, made }: About): Row[] {
  const plain = (...values: Cell[]): Row => ({
    cells: values.map((value) => ({ value, kind: typeof value === "number" ? "amount" : "text" })),
  });
  const inColumns = (cells: Cell[]): Row => ({ cells: cells.map((value, i) => ({ value, kind: columns[i].kind })) });
  return [
    { ...plain(`${event}: ${title}`), bold: true },
    plain([`Made ${localTime(made)}`, "amounts in TZS", narrowed].filter(Boolean).join(", ")),
    ...facts.map(({ label, value }) => plain(label, value)),
    plain(),
    { ...plain(...columns.map((column) => column.title)), bold: true },
    ...rows.map(inColumns),
    ...(totals ? [{ ...inColumns(totals), bold: true }] : []),
  ];
}

const day = (value: Date, kind: Column["kind"]) => localTime(value).slice(0, kind === "day" ? 10 : 16);

/** For any spreadsheet. The mark at the start tells Excel that it is UTF-8. */
export function toCsv(report: Report, about: About): string {
  const write = ({ value, kind }: Row["cells"][number]) => {
    if (typeof value === "number") return String(value);
    let text = value instanceof Date ? day(value, kind) : (value ?? "");
    // A spreadsheet would run a name like "=1+1" as a formula.
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return `\uFEFF${rowsOf(report, about).map(({ cells }) => cells.map(write).join(",")).join("\r\n")}\r\n`;
}

const xml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const letter = (index: number): string =>
  (index >= 26 ? letter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** How each kind looks, by its place in `STYLES`. Bold is one further. */
const STYLE: Record<Column["kind"], number> = { text: 0, amount: 2, count: 2, day: 4, time: 6 };
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8">${[0, 3, 164, 165]
  .flatMap((format) => [0, 1].map((font) => `<xf numFmtId="${format}" fontId="${font}" applyNumberFormat="1" applyFont="1"/>`))
  .join("")}</cellXfs></styleSheet>`;

const DAY = 24 * 60 * 60 * 1000;
/** Days since the end of 1899, which is how Excel keeps a moment. It knows no time zones. */
const serial = (moment: Date) => Date.parse(`${localTime(moment).replace(" ", "T")}Z`) / DAY + 25569;

/** An Excel file with one sheet, in which amounts are numbers and dates are dates. */
export function toExcel(report: Report, about: About): Uint8Array<ArrayBuffer> {
  const rows = rowsOf(report, about);
  const sheetRows = rows.map(({ cells, bold }, r) => {
    const written = cells.map(({ value, kind }, c) => {
      if (value === null || value === "") return "";
      const at = `r="${letter(c)}${r + 1}" s="${STYLE[kind] + (bold ? 1 : 0)}"`;
      if (typeof value === "string") return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
      return `<c ${at}><v>${value instanceof Date ? serial(value) : value}</v></c>`;
    });
    return `<row r="${r + 1}">${written.join("")}</row>`;
  });
  const widths = report.columns.map((column, c) => {
    const longest = Math.max(column.title.length, ...report.rows.map((row) => (typeof row[c] === "string" ? row[c].length : 0)));
    return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(40, Math.max(14, longest + 2))}" customWidth="1"/>`;
  });
  const files = {
    "[Content_Types].xml": `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    "_rels/.rels": `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${xml(report.title)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": STYLES,
    "xl/worksheets/sheet1.xml": `${HEAD}<worksheet xmlns="${MAIN}"><cols>${widths.join("")}</cols><sheetData>${sheetRows.join("")}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, strToU8(content)])));
}
