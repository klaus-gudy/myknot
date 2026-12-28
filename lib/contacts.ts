// The phone's own contact picker, which only some browsers have: Chrome on
// Android, over HTTPS or on localhost. The website gets the contacts someone
// ticks and never sees the others.

/** What the picker gives for one contact. Either list can be empty. */
export type PickedContact = { name?: string[]; tel?: string[] };

type ContactPicker = {
  select(properties: ("name" | "tel")[], options: { multiple: boolean }): Promise<PickedContact[]>;
};

function contactPicker(): ContactPicker | null {
  if (typeof window === "undefined" || !("ContactsManager" in window) || !("contacts" in navigator)) return null;
  return navigator.contacts as ContactPicker;
}

export const canPickContacts = () => contactPicker() !== null;

/**
 * Opens the picker, and gives the chosen contacts, or none if it was closed.
 * Call it straight from a click: browsers refuse it otherwise. Throws if the
 * phone doesn't allow it.
 */
export async function pickContacts(): Promise<PickedContact[]> {
  // Only what a contributor needs. Never ask for email, address or photo.
  return (await contactPicker()?.select(["name", "tel"], { multiple: true })) ?? [];
}

const quoted = (text: string) => `"${text.replaceAll('"', '""')}"`;

/** Writes contacts as a list that `readImport` understands, with all numbers of a contact in one cell. */
export function contactsToList(contacts: PickedContact[]): string {
  const rows = contacts.map(({ name = [], tel = [] }) => {
    const numbers = tel.map((number) => number.replaceAll("|", " ").trim()).filter(Boolean);
    return [name.find((n) => n.trim()) ?? "", [...new Set(numbers)].join("|")].map(quoted).join("\t");
  });
  // With titles, a contact called "Phone" can't be mistaken for one.
  return ["Name\tPhone", ...rows].join("\n");
}
