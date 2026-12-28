// The order of the contributors list, kept in the address as sort=balance, or
// sort=-balance for the largest first. Without it the newest come first.

const COLUMNS = ["name", "pledged", "balance"] as const;
export type SortColumn = (typeof COLUMNS)[number];
export type ContributorSort = { by: SortColumn; descending: boolean };

/** Reads the order from an address. Null, for newest first, if there is none or it is invalid. */
export function readContributorSort(params: Record<string, string | string[] | undefined>): ContributorSort | null {
  const { sort } = params;
  if (typeof sort !== "string") return null;
  const descending = sort.startsWith("-");
  const by = COLUMNS.find((column) => column === (descending ? sort.slice(1) : sort));
  return by ? { by, descending } : null;
}

/** The address of the list at `path`, which has no order yet, in this one. Its other settings are kept. */
export function sortedHref(path: string, sort: ContributorSort | null): string {
  if (!sort) return path;
  return `${path}${path.includes("?") ? "&" : "?"}sort=${sort.descending ? "-" : ""}${sort.by}`;
}

/** What pressing a column does: names from A and amounts from the largest, then the other way round, then newest first again. */
export function nextSort(current: ContributorSort | null, by: SortColumn): ContributorSort | null {
  const first = { by, descending: by !== "name" };
  if (current?.by !== by) return first;
  return current.descending === first.descending ? { by, descending: !first.descending } : null;
}

type Sortable = { name: string; pledgeAmount: number; owed: number; extra: number };

/** Puts people in this order. Those who are equal stay as they were. */
export function sortContributors<T extends Sortable>(people: T[], { by, descending }: ContributorSort): T[] {
  // Someone who paid extra comes after someone with nothing left to pay.
  const amount = (c: Sortable) => (by === "pledged" ? c.pledgeAmount : c.owed - c.extra);
  const compare = (a: Sortable, b: Sortable) =>
    by === "name" ? a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }) : amount(a) - amount(b);
  return [...people].sort((a, b) => (descending ? compare(b, a) : compare(a, b)));
}
