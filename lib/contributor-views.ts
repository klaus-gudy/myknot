// Whose people the contributors page shows, for members who see everyone. Kept
// in the address, like the list's other settings.

export const NOT_ASSIGNED = "none";

/** The member whose people were asked for, or NOT_ASSIGNED. Undefined for everyone. */
export function readCollector({ member }: Record<string, string | string[] | undefined>): string | undefined {
  return typeof member === "string" && member ? member : undefined;
}

export const NO_GROUP = "none";

/** What a list can be narrowed to besides the collector and the group. Inactive people show nowhere else. */
export const STATES = {
  contributors: { owing: "Still owes", unpaid: "Not paid", partial: "Partly paid", paid: "Paid", inactive: "Inactive" },
  guests: { uninvited: "Not invited yet", invited: "Invited", quiet: "Don't want messages", inactive: "Inactive" },
} as const;

export type PeopleState = { [List in keyof typeof STATES]: keyof (typeof STATES)[List] }[keyof typeof STATES];
/** `group` is an id, or NO_GROUP. */
export type Narrowing = { group?: string; state?: PeopleState };

/** The state asked for in the address, if it is one of this list's. */
export function readState({ status }: Record<string, string | string[] | undefined>, list: keyof typeof STATES) {
  return typeof status === "string" && Object.hasOwn(STATES[list], status) ? (status as PeopleState) : undefined;
}

/** The address of one member's people, or without a member of everyone, narrowed or not. */
export function contributorsHref(path: string, member?: string, { group, state }: Narrowing = {}): string {
  const query = new URLSearchParams(Object.entries({ member, group, status: state }).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  return query.size > 0 ? `${path}?${query}` : path;
}
