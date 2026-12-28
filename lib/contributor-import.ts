import { contributorsIn, listOf, type PeopleList, type PeopleScope } from "@/lib/contributor-access";
import { UNREACHABLE_ERROR, checkContributor, type ContributorValues } from "@/lib/contributor-input";
import type { Prisma } from "@/lib/generated/prisma/client";
import { formatAmount } from "@/lib/money";
import { formatPhone, normalizePhone } from "@/lib/phone";

// Reads a list of contributors pasted from a spreadsheet or taken from a CSV
// file, and works out what importing it would do.

export const MAX_ROWS = 500;
export const MAX_TEXT = 200_000;

type Column = keyof ContributorValues;
type NewContributor = NonNullable<ReturnType<typeof checkContributor>["data"]>;

/** Column titles we understand, in English and Swahili. Earlier ones win if a list has several. */
const TITLES: Record<Column, string[]> = {
  name: ["name", "full name", "names", "contributor", "jina", "jina kamili", "majina"],
  phone: ["phone", "phone number", "phone no", "mobile", "mobile number", "tel", "telephone", "simu", "namba ya simu", "namba"],
  pledge: ["pledge", "pledge amount", "pledged", "ahadi", "amount", "kiasi"],
};
const titleOf = (cell: string) =>
  cell
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, " ")
    .trim()
    .replace(/ (tzs|tshs?|shillings?)$/, "");

/** Where each column is according to a row of titles, or -1. */
function findColumns(cells: string[]): Record<Column, number> {
  const titles = cells.map(titleOf);
  const find = (column: Column) =>
    titles.indexOf(TITLES[column].find((title) => titles.includes(title)) ?? "no such title");
  return { name: find("name"), phone: find("phone"), pledge: find("pledge") };
}

/** Tabs come from a spreadsheet. A CSV file uses commas, or semicolons in some countries. */
function separatorOf(text: string) {
  if (text.includes("\t")) return "\t";
  return text.split(";").length > text.split(",").length ? ";" : ",";
}

/** Splits text into rows of cells. Cells in "quotes" may hold separators and line breaks. Null if a quote never closes. */
function splitCells(text: string, separator: string): string[][] | null {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    rows.at(-1)!.push(cell.replace(/[\s\p{Cc}]+/gu, " ").trim());
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[i++];
      else quoted = false;
    } else if (char === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (char === separator) endCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endCell();
      rows.push([]);
    } else cell += char;
  }
  if (quoted) return null;
  endCell();
  return rows;
}

/** Amounts as spreadsheets show them: "TZS 50,000", "50,000.00", "50,000/=" or "-" for nothing. */
const plainAmount = (text: string) =>
  text
    .replace(/^(tzs|tshs?|tsh)\.?\s*/i, "")
    .replace(/\s*(tzs|tshs?|\/[=-]?)$/i, "")
    .replace(/\.0{1,2}$/, "")
    .replace(/^-$/, "");

/** A contact from a phone can have several numbers, split by "|". The first valid one counts. */
function onePhone(text: string) {
  const numbers = text.split("|").map((number) => number.trim());
  return numbers.find(normalizePhone) ?? numbers[0];
}

export type ImportRow = { row: number; values: ContributorValues } & (
  | { data: NewContributor; problem: null }
  | { data: null; problem: string }
);
export type ImportList = { rows: ImportRow[]; ignored: string[] };

/**
 * Reads the list, or says why it can't be read at all. Rows are numbered as in
 * the spreadsheet. Without column titles, the order is name, phone, pledge.
 * `ignored` are titles of columns that aren't used.
 */
export function readImport(input: string): ImportList | { error: string } {
  const text = input.replace(/^\uFEFF/, "");
  if (text.length > MAX_TEXT) return { error: "This list is too long. Import it in smaller parts." };
  if (text.startsWith("PK\u0003\u0004") || text.includes("\0")) {
    return { error: "This file can't be read. Open it in Excel, copy the rows and paste them here." };
  }

  const separator = separatorOf(text);
  const cells = splitCells(text, separator);
  if (!cells) return { error: 'There is a quote mark (") that never closes. Remove it and try again.' };
  const filled = cells.map((row, i) => ({ row: i + 1, cells: row })).filter((r) => r.cells.some(Boolean));

  let columns: Record<Column, number> = { name: 0, phone: 1, pledge: 2 };
  let width = 3;
  let ignored: string[] = [];
  // Column titles may sit below a heading such as "Family list".
  const known = filled.slice(0, 5).map((r) => findColumns(r.cells));
  const matches = known.map((c) => Object.values(c).filter((index) => index >= 0).length);
  const titleRow = matches[0] ? 0 : matches.findIndex((count) => count >= 2);
  if (titleRow >= 0) {
    const found = known[titleRow];
    if (found.name < 0) return { error: 'There is no "Name" column. Add that title above the names.' };
    const header = filled[titleRow].cells;
    filled.splice(0, titleRow + 1);
    columns = found;
    width = header.length;
    ignored = header.filter((title, i) => title && !Object.values(found).includes(i));
  }

  if (filled.length === 0) return { error: "There are no people in this list." };
  if (filled.length > MAX_ROWS) {
    return { error: `This list has ${filled.length} people. Import at most ${MAX_ROWS} at a time.` };
  }

  const rows = filled.map(({ row, cells }): ImportRow => {
    const values: ContributorValues = {
      name: cells[columns.name] ?? "",
      phone: onePhone(cells[columns.phone] ?? ""),
      pledge: plainAmount(cells[columns.pledge] ?? ""),
    };
    const bad = (problem: string): ImportRow => ({ row, values, data: null, problem });

    // An amount like 50,000 without quotes falls apart in a CSV file. Reading it as 50 would be wrong.
    const splitAmount =
      separator === "," &&
      /^\d{1,3}$/.test(cells[columns.pledge] ?? "") &&
      /^\d{3}$/.test(cells[columns.pledge + 1] ?? "");
    if (splitAmount) return bad("The comma in the amount splits it in two. Write it as 50000.");
    if (cells.slice(width).some(Boolean)) {
      return bad("This row has too many columns. Use name, phone and pledge, or add titles above them.");
    }
    if (values.name.includes("\uFFFD")) return bad("Some letters can't be read. Save the file as “CSV UTF-8”.");
    if (!/\p{L}/u.test(values.name)) return bad(values.name ? "This doesn't look like a name." : "The name is missing.");

    if (/^(grand )?totals?$|^jumla( kuu)?$/.test(titleOf(values.name))) return bad("This looks like a total, not a person.");

    const { fieldErrors, data } = checkContributor(values);
    return data ? { row, values, data, problem: null } : bad(Object.values(fieldErrors).join(" "));
  });
  return { rows, ignored };
}

export type PlannedRow = {
  row: number;
  /** Ready to show: as understood, or as typed if something is wrong. */
  values: ContributorValues;
  /** "fix" is something wrong with the row; "skip" is someone already there, and "fill" one who gets the pledge they lacked. */
  result: "add" | "fill" | "skip" | "fix";
  reason: string | null;
  /** The page someone who is added will be on. */
  list?: PeopleList;
};

const nameKey = (name: string) => name.toLowerCase();

/**
 * Decides for each row whether it can be added. People already in the event are
 * skipped, except that a pledge in the list is filled in for someone without
 * one. Nothing they have is ever replaced. `visible` is whom the member may see:
 * anyone else is only said to be in the event, not whose they are. `editable` is
 * whom they may change.
 */
export async function planImport(
  db: Prisma.TransactionClient,
  eventId: string,
  { visible, editable }: { visible: PeopleScope; editable: PeopleScope },
  rows: ImportRow[],
) {
  const phones = rows.flatMap((r) => r.data?.phone ?? []);
  const needsNames = rows.some((r) => r.data && !r.data.phone);
  const taken = await db.contributor.findMany({ where: { eventId, phone: { in: phones } }, select: { phone: true } });
  const known = await db.contributor.findMany({
    where: { AND: [contributorsIn(eventId, visible), needsNames ? {} : { phone: { in: phones } }] },
    select: { phone: true, name: true, pledgeAmount: true },
  });
  const changeable = await db.contributor.findMany({
    where: { AND: [contributorsIn(eventId, editable), { phone: { in: phones } }] },
    select: { phone: true },
  });
  const changeablePhones = new Set(changeable.map((c) => c.phone));
  const takenPhones = new Set(taken.map((c) => c.phone));
  const byPhone = new Map(known.map((c) => [c.phone, c]));
  const knownNames = new Set(known.map((c) => nameKey(c.name)));

  const add: NewContributor[] = [];
  const fill: { phone: string; pledgeAmount: number }[] = [];
  const phoneRows = new Map<string, number>();
  const nameRows = new Map<string, number>();

  const planned = rows.map(({ row, values: typed, data, problem }): PlannedRow => {
    if (!data) return { row, values: typed, result: "fix", reason: problem };
    const values: ContributorValues = {
      name: data.name,
      phone: data.phone ? formatPhone(data.phone) : "",
      pledge: data.pledgeAmount > 0 ? formatAmount(data.pledgeAmount) : "",
    };
    const skip = (reason: string): PlannedRow => ({ row, values, result: "skip", reason });

    const name = nameKey(data.name);
    if (data.phone) {
      const first = phoneRows.get(data.phone);
      if (first) return skip(`Same phone as row ${first}.`);
      const there = byPhone.get(data.phone);
      if (there) {
        const mayChange = changeablePhones.has(data.phone);
        if (there.pledgeAmount > 0 || data.pledgeAmount === 0 || !mayChange) return skip("Already on the list.");
        phoneRows.set(data.phone, row);
        fill.push({ phone: data.phone, pledgeAmount: data.pledgeAmount });
        return { row, values: { ...values, name: there.name }, result: "fill", reason: "Already on the list, without a pledge." };
      }
      if (takenPhones.has(data.phone)) return skip("Already in the event, but not with your people.");
      phoneRows.set(data.phone, row);
    } else if (data.pledgeAmount === 0) {
      return { row, values, result: "fix", reason: UNREACHABLE_ERROR };
    } else {
      // Only the name tells them apart, so importing a list twice must not add everyone again.
      if (knownNames.has(name)) return skip("Someone with this name is already on the list. Add a phone number to tell them apart.");
      const first = nameRows.get(name);
      if (first) return skip(`Same name as row ${first}. Add a phone number to tell them apart.`);
    }
    if (!nameRows.has(name)) nameRows.set(name, row);
    add.push(data);
    return { row, values, result: "add", reason: null, list: listOf({ pledgeAmount: data.pledgeAmount, paid: 0 }) };
  });
  return { planned, add, fill };
}
