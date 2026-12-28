// Whose people the contributors page shows, for members who see everyone. Kept
// in the address, like the list's other settings.

export const NOT_ASSIGNED = "none";

/** The member whose people were asked for, or NOT_ASSIGNED. Undefined for everyone. */
export function readCollector({ member }: Record<string, string | string[] | undefined>): string | undefined {
  return typeof member === "string" && member ? member : undefined;
}

/** The address of one member's people, or without a member of everyone. */
export function contributorsHref(path: string, member?: string): string {
  return member ? `${path}?${new URLSearchParams({ member })}` : path;
}
