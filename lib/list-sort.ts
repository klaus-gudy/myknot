// The order of a list, kept in the address as sort=balance, or sort=-balance for
// the largest first. Without it the newest come first.

/** `By` is a column of the list. The one called "name" holds text, the others amounts. */
export type ListSort<By extends string = string> = { by: By; descending: boolean };

/** Reads the order from an address. Null, for newest first, if there is none or it isn't one of these columns. */
export function readSort<By extends string>(
  params: Record<string, string | string[] | undefined>,
  columns: readonly By[],
): ListSort<By> | null {
  const { sort } = params;
  if (typeof sort !== "string") return null;
  const descending = sort.startsWith("-");
  const by = columns.find((column) => column === (descending ? sort.slice(1) : sort));
  return by ? { by, descending } : null;
}

/** The address of the list at `path`, which has no order yet, in this one. Its other settings are kept. */
export function sortedHref(path: string, sort: ListSort | null): string {
  if (!sort) return path;
  return `${path}${path.includes("?") ? "&" : "?"}sort=${sort.descending ? "-" : ""}${sort.by}`;
}

/** What pressing a column does: names from A and amounts from the largest, then the other way round, then newest first again. */
export function nextSort<By extends string>(current: ListSort<By> | null, by: By): ListSort<By> | null {
  const first = { by, descending: by !== "name" };
  if (current?.by !== by) return first;
  return current.descending === first.descending ? { by, descending: !first.descending } : null;
}

export function compareNames(a: string, b: string) {
  return a.localeCompare(b, "en", { sensitivity: "base", numeric: true });
}

/** The rows in this order. Those that are equal stay as they were. */
export function sortRows<T>(rows: T[], compare: (a: T, b: T) => number, descending: boolean): T[] {
  return [...rows].sort((a, b) => (descending ? compare(b, a) : compare(a, b)));
}
