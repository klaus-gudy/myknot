import { compareNames, sortRows, type ListSort } from "@/lib/list-sort";

export const CONTRIBUTOR_COLUMNS = ["name", "pledged", "balance"] as const;
export type ContributorSort = ListSort<(typeof CONTRIBUTOR_COLUMNS)[number]>;

type Sortable = { name: string; pledgeAmount: number; owed: number; extra: number };

/** Puts people in this order. Those who are equal stay as they were. */
export function sortContributors<T extends Sortable>(people: T[], { by, descending }: ContributorSort): T[] {
  // Someone who paid extra comes after someone with nothing left to pay.
  const amount = (c: Sortable) => (by === "pledged" ? c.pledgeAmount : c.owed - c.extra);
  return sortRows(
    people,
    (a, b) => (by === "name" ? compareNames(a.name, b.name) : amount(a) - amount(b)),
    descending,
  );
}
