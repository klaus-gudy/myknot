import { contributorsIn, listOf, type PeopleList, type PeopleScope } from "@/lib/contributor-access";
import { UNREACHABLE_ERROR, checkContributor, type ContributorValues } from "@/lib/contributor-input";
import { normalizeEmail } from "@/lib/email";
import type { Prisma } from "@/lib/generated/prisma/client";
import { formatAmount } from "@/lib/money";
import { formatPhone, normalizePhone } from "@/lib/phone";

// Reads a list of contributors pasted from a spreadsheet or taken from a CSV
// file, and works out what importing it would do.

export const MAX_ROWS = 500;
export const MAX_TEXT = 200_000;

export type Column = "name" | "phone" | "pledge" | "group" | "email";
export type ImportValues = ContributorValues & { group: string };
/** Where each column is, counted from 0 or -1 if there is none, and whether titles stand above them. */
export type Layout = { columns: Record<Column, number>; hasTitles: boolean };

/** `group` is a name as written in the list. */
type NewContributor = NonNullable<ReturnType<typeof checkContributor>["data"]> & { group: string };

const MAX_COLUMN = 200;
const MAX_GROUP = 60;

/** The layout a browser asked for, or undefined if it is none. */
export function readLayout(asked: unknown): Layout | undefined {
  const { columns, hasTitles } = (asked ?? {}) as Partial<Layout>;
  if (typeof columns !== "object" || columns === null) return undefined;
  const at = (column: Column) => {
    const index = columns[column];
    return Number.isInteger(index) && index >= 0 && index < MAX_COLUMN ? index : -1;
  };
  return {
    columns: { name: at("name"), phone: at("phone"), pledge: at("pledge"), group: at("group"), email: at("email") },
    hasTitles: hasTitles === true,
  };
}

/** Column titles we understand, in English and Swahili. Earlier ones win if a list has several. */
const TITLES: Record<Column, string[]> = {
  name: ["name", "full name", "names", "contributor", "jina", "jina kamili", "majina"],
  phone: ["phone", "phone number", "phone no", "mobile", "mobile number", "tel", "telephone", "simu", "namba ya simu", "namba"],
  pledge: ["pledge", "pledge amount", "pledged", "ahadi", "amount", "kiasi"],
  group: ["group", "category", "kundi", "kikundi", "family", "familia"],
  email: ["email", "e mail", "email address", "mail", "barua pepe"],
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
  return { name: find("name"), phone: find("phone"), pledge: find("pledge"), group: find("group"), email: find("email") };
}

/** "B" for the second column, as spreadsheets call them. */
const letterOf = (index: number): string =>
  (index >= 26 ? letterOf(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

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

/** A contact from a phone can have several numbers or addresses, split by "|". The first valid one counts. */
function firstValid(text: string, isValid: (one: string) => unknown) {
  const all = text.split("|").map((one) => one.trim());
  return all.find(isValid) ?? all[0];
}

export type ImportRow = { row: number; values: ImportValues } & (
  | { data: NewContributor; problem: null }
  | { data: null; problem: string }
);
/** How the columns were read, and what each is called, so that someone can choose others. */
type Read = { layout: Layout; labels: string[] };
export type ImportList = Read & { rows: ImportRow[]; ignored: string[] };

/**
 * Reads the list, or says why it can't be read at all. Rows are numbered as in
 * the spreadsheet. Without column titles, the order is name, phone, pledge.
 * `asked` says where the columns are instead. `ignored` are titles of columns that
 * aren't used.
 */
export function readImport(input: string, asked?: Layout): ImportList | ({ error: string } & Partial<Read>) {
  const text = input.replace(/^\uFEFF/, "");
  if (text.length > MAX_TEXT) return { error: "This list is too long. Import it in smaller parts." };
  if (text.startsWith("PK\u0003\u0004") || text.includes("\0")) {
    return { error: "This file can't be read. Open it in Excel, copy the rows and paste them here." };
  }

  const separator = separatorOf(text);
  const cells = splitCells(text, separator);
  if (!cells) return { error: 'There is a quote mark (") that never closes. Remove it and try again.' };
  const filled = cells.map((row, i) => ({ row: i + 1, cells: row })).filter((r) => r.cells.some(Boolean));

  let columns: Record<Column, number> = { name: 0, phone: 1, pledge: 2, group: -1, email: -1 };
  let width = 3;
  let ignored: string[] = [];
  // Column titles may sit below a heading such as "Family list".
  const known = filled.slice(0, 5).map((r) => findColumns(r.cells));
  const matches = known.map((c) => Object.values(c).filter((index) => index >= 0).length);
  const likely = matches[0] ? 0 : matches.findIndex((count) => count >= 2);
  const titleRow = !asked ? likely : asked.hasTitles ? Math.max(0, likely) : -1;
  const titles = filled[titleRow]?.cells;
  const example = filled[titleRow + 1]?.cells ?? [];
  const labels = Array.from({ length: Math.min(MAX_COLUMN, Math.max(titles?.length ?? 0, example.length)) }, (_, i) => {
    const hint = (titles?.[i] || example[i] || "").slice(0, 30);
    return `${letterOf(i)}${hint && `: ${hint}`}`;
  });
  const read = (): Read => ({ layout: { columns, hasTitles: titleRow >= 0 }, labels });
  if (asked) columns = asked.columns;
  else if (titleRow >= 0) columns = known[titleRow];
  if (columns.name < 0) {
    return { error: asked ? "Choose which column has the names." : 'There is no "Name" column. Choose which one has the names.', ...read() };
  }
  if (titles) {
    filled.splice(0, titleRow + 1);
    width = titles.length;
    ignored = titles.filter((title, i) => title && !Object.values(columns).includes(i));
  } else if (asked) width = MAX_COLUMN;

  if (filled.length === 0) return { error: "There are no people in this list." };
  if (filled.length > MAX_ROWS) {
    return { error: `This list has ${filled.length} people. Import at most ${MAX_ROWS} at a time.` };
  }

  const rows = filled.map(({ row, cells }): ImportRow => {
    const values: ImportValues = {
      name: cells[columns.name] ?? "",
      phone: firstValid(cells[columns.phone] ?? "", normalizePhone),
      pledge: plainAmount(cells[columns.pledge] ?? ""),
      group: cells[columns.group] ?? "",
      email: firstValid(cells[columns.email] ?? "", normalizeEmail),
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

    if (values.group.length > MAX_GROUP) return bad(`A group's name can have up to ${MAX_GROUP} characters.`);

    const { fieldErrors, data } = checkContributor(values);
    return data ? { row, values, data: { ...data, group: values.group }, problem: null } : bad(Object.values(fieldErrors).join(" "));
  });
  return { rows, ignored, ...read() };
}

/**
 * What happens with someone who may already be there: nothing, they get the
 * pledge they lacked, they become what the list says, or they are added as
 * another person.
 */
export const CHOICES = ["skip", "fill", "update", "add"] as const;
export type Choice = (typeof CHOICES)[number];

export type PlannedRow = {
  row: number;
  /** Ready to show: as understood, or as typed if something is wrong. */
  values: ImportValues;
  /** "fix" is something wrong with the row. */
  result: Choice | "fix";
  /** What else could happen with a possible duplicate. Empty if there is nothing to choose. */
  options: Choice[];
  reason: string | null;
  /** The page someone who is added will be on. */
  list?: PeopleList;
};

/** What changes about someone already there. What isn't named stays. */
export type PlannedUpdate = {
  id: string;
  name?: string;
  phone?: string;
  email?: string;
  pledgeAmount?: number;
  group?: string;
  /** Their pledge as the plan saw it. By another one the update is off. */
  pledgeBefore: number;
  nameBefore: string;
  groupBefore: string | null;
};

const nameKey = (name: string) => name.toLowerCase();

/**
 * Decides for each row what happens. Nobody already in the event changes unless
 * `choices`, by row, says so, except that a pledge in the list is filled in for
 * someone without one. `visible` is whom the member may see: anyone else is only
 * said to be in the event, not whose they are. `editable` is whom they may
 * change, and `addsGroups` whether they may make a group that isn't there.
 */
export async function planImport(
  db: Prisma.TransactionClient,
  eventId: string,
  { visible, editable, addsGroups }: { visible: PeopleScope; editable: PeopleScope; addsGroups: boolean },
  rows: ImportRow[],
  choices: Map<number, Choice> = new Map(),
) {
  const phones = rows.flatMap((r) => r.data?.phone ?? []);
  const [taken, known, changeable, groups] = await Promise.all([
    db.contributor.findMany({ where: { eventId, phone: { in: phones } }, select: { phone: true } }),
    db.contributor.findMany({
      where: contributorsIn(eventId, visible),
      select: { id: true, phone: true, email: true, name: true, pledgeAmount: true, group: { select: { name: true } } },
    }),
    db.contributor.findMany({ where: contributorsIn(eventId, editable), select: { id: true } }),
    db.group.findMany({ where: { eventId }, select: { name: true } }),
  ]);
  type Known = (typeof known)[number];
  const mayChange = new Set(changeable.map((c) => c.id));
  const takenPhones = new Set(taken.map((c) => c.phone));
  const byPhone = new Map(known.flatMap((c) => (c.phone ? [[c.phone, c]] : [])));
  const byName = Map.groupBy(known, (c) => nameKey(c.name));
  const byEmail = Map.groupBy(known.filter((c) => c.email), (c) => c.email);
  const groupNames = new Map(groups.map((g) => [nameKey(g.name), g.name]));

  const add: NewContributor[] = [];
  const updates: PlannedUpdate[] = [];
  const phoneRows = new Map<string, number>();
  const nameRows = new Map<string, number>();
  const updateRows = new Map<string, number>();

  /** The group's name as the event writes it, or none if it isn't there and can't be made. */
  const groupFor = (typed: string) => {
    if (!typed) return "";
    const key = nameKey(typed);
    if (!groupNames.has(key) && addsGroups) groupNames.set(key, typed);
    return groupNames.get(key) ?? "";
  };

  const planned = rows.map(({ row, values: typed, data: typedData, problem }): PlannedRow => {
    if (!typedData) return { row, values: typed, result: "fix", options: [], reason: problem };
    const data = { ...typedData, group: groupFor(typedData.group) };
    const lostGroup = typedData.group && !data.group ? `There is no group “${typedData.group}”, so they get none.` : null;
    const values: ImportValues = {
      name: data.name,
      phone: data.phone ? formatPhone(data.phone) : "",
      pledge: data.pledgeAmount > 0 ? formatAmount(data.pledgeAmount) : "",
      group: data.group,
      email: data.email ?? "",
    };
    const skip = (reason: string): PlannedRow => ({ row, values, result: "skip", options: [], reason });
    const addThem = (reason: string | null, options: Choice[] = []): PlannedRow => {
      if (data.phone) phoneRows.set(data.phone, row);
      if (!nameRows.has(name)) nameRows.set(name, row);
      add.push(data);
      const said = [reason, lostGroup].filter(Boolean).join(" ") || null;
      return { row, values, result: "add", options, reason: said, list: listOf({ pledgeAmount: data.pledgeAmount, paid: 0 }) };
    };

    /** Decides about someone who is, or may be, already there. `standard` happens unless something else is chosen. */
    const decide = (there: Known | undefined, reason: string, standard: Choice, canAdd: boolean): PlannedRow => {
      const before = there && updateRows.get(there.id);
      if (before) return skip(`Same person as row ${before}.`);
      const change = there && mayChange.has(there.id) ? changeTo(there, data) : null;
      const canFill = change !== null && there!.pledgeAmount === 0 && change.pledgeAmount !== undefined;
      const fits: Record<Choice, boolean> = {
        skip: true,
        // Without anything else to change, updating them would be the same.
        fill: canFill,
        update: change !== null && !(canFill && Object.keys(differencesOf(change)).length === 1),
        add: canAdd,
      };
      const options = CHOICES.filter((choice) => fits[choice]);
      const asked = choices.get(row);
      const choice = asked && fits[asked] ? asked : fits[standard] ? standard : "skip";
      const offered = options.length > 1 ? options : [];
      if (choice === "add") return addThem(reason, offered);
      if (choice === "skip") return { ...skip(reason), options: offered };
      const { id, name, pledgeAmount: pledgeBefore, group } = there!;
      const about = { id, pledgeBefore, nameBefore: name, groupBefore: group?.name ?? null };
      updateRows.set(id, row);
      if (data.phone) phoneRows.set(data.phone, row);
      if (choice === "fill") {
        updates.push({ ...about, pledgeAmount: data.pledgeAmount });
        return { row, values: { ...values, name }, result: "fill", options: offered, reason: "Already on the list, without a pledge." };
      }
      updates.push({ ...about, ...differencesOf(change!) });
      return { row, values, result: "update", options: offered, reason: inWords(there!, change!) };
    };

    const name = nameKey(data.name);
    const sameName = byName.get(name) ?? [];
    // A family may share an address, so like a name it is only a sign.
    const alike = [...new Set([...sameName, ...((data.email && byEmail.get(data.email)) || [])])];
    const isThere = `Someone with this ${sameName.length > 0 ? "name" : "email address"} is already on the list.`;
    if (data.phone) {
      const first = phoneRows.get(data.phone);
      if (first) return skip(`Same phone as row ${first}.`);
      const there = byPhone.get(data.phone);
      if (there) return decide(there, "Already on the list.", "fill", false);
      if (takenPhones.has(data.phone)) return skip("Already in the event, but not with your people.");
      // Two people can share a name, but it may also be someone whose number wasn't known.
      if (alike.length > 0) {
        const one = alike.length === 1 && !alike[0].phone ? alike[0] : undefined;
        return decide(one, isThere, "add", true);
      }
      return addThem(null);
    }
    if (data.pledgeAmount === 0) return { row, values, result: "fix", options: [], reason: UNREACHABLE_ERROR };
    // Only the name tells them apart, so importing a list twice must not add everyone again.
    const tellApart = "Add a phone number to tell them apart.";
    if (alike.length > 0) {
      const one = alike.length === 1 ? alike[0] : undefined;
      return decide(one, `${isThere} ${tellApart}`, "skip", true);
    }
    const first = nameRows.get(name);
    if (first) return decide(undefined, `Same name as row ${first}. ${tellApart}`, "skip", true);
    return addThem(null);
  });
  return { planned, add, updates };
}

type Change = Pick<PlannedUpdate, "name" | "phone" | "email" | "pledgeAmount" | "group">;

/** Only what is really given. */
const differencesOf = (change: Change): Change =>
  Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));

/** What the list says about someone that is new, or null if nothing is. What it leaves empty is not taken away. */
function changeTo(
  there: { name: string; phone: string | null; email: string | null; pledgeAmount: number; group: { name: string } | null },
  data: NewContributor,
): Change | null {
  const change = differencesOf({
    name: data.name !== there.name ? data.name : undefined,
    phone: data.phone && !there.phone ? data.phone : undefined,
    email: data.email && !there.email ? data.email : undefined,
    pledgeAmount: data.pledgeAmount > 0 && data.pledgeAmount !== there.pledgeAmount ? data.pledgeAmount : undefined,
    group: data.group && data.group !== there.group?.name ? data.group : undefined,
  });
  return Object.keys(change).length > 0 ? change : null;
}

const inWords = (there: Parameters<typeof changeTo>[0], { name, phone, email, pledgeAmount, group }: Change) =>
  [
    name && `${there.name} becomes ${name}`,
    phone && "gets this phone number",
    email && "gets this email address",
    pledgeAmount && `pledge from ${there.pledgeAmount > 0 ? formatAmount(there.pledgeAmount) : "nothing"} to ${formatAmount(pledgeAmount)}`,
    group && `group from ${there.group?.name ?? "none"} to ${group}`,
  ]
    .filter(Boolean)
    .join(", ");
