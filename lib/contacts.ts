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
    // Phones add invisible marks around numbers, which would make them look invalid.
    const numbers = tel.map((number) => number.replace(/[|\p{Cf}]/gu, " ").trim()).filter(Boolean);
    return [name.find((n) => n.trim()) ?? "", [...new Set(numbers)].join("|")].map(quoted).join("\t");
  });
  // With titles, a contact called "Phone" can't be mistaken for one.
  return ["Name\tPhone", ...rows].join("\n");
}

// A contacts file (.vcf) holds one or many contacts as lines such as
// "FN:Asha Juma" and "TEL;TYPE=CELL:0712 345 678". iPhones write version 3 and
// older Android phones version 2.1, which encodes letters like é differently.

export const isContactsFile = (text: string) => /^\uFEFF?\s*BEGIN:VCARD/i.test(text);

/** Joins lines that were cut because they were too long. */
function wholeLines(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.split(/\r\n|\n|\r/)) {
    const last = lines.length - 1;
    if (last >= 0 && /^[ \t]/.test(line)) lines[last] += line.slice(1);
    else if (last >= 0 && lines[last].endsWith("=") && /^[^:]*QUOTED-PRINTABLE/i.test(lines[last])) {
      lines[last] = lines[last].slice(0, -1) + line;
    } else lines.push(line);
  }
  return lines;
}

/** Turns "Zo=C3=AB" into "Zoë". */
function decodeQuotedPrintable(text: string, charset = "utf-8"): string {
  const bytes = [...text.matchAll(/=([0-9A-F]{2})|([^])/gi)].flatMap(([, hex, char]) =>
    hex ? [parseInt(hex, 16)] : [...new TextEncoder().encode(char)],
  );
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    // An encoding the browser doesn't know.
    return new TextDecoder().decode(new Uint8Array(bytes));
  }
}

const plain = (text: string) => text.replace(/\\(.)/g, (_, char) => (/n/i.test(char) ? " " : char)).trim();

/** The names and numbers in a contacts file. Everything else in it, such as photos and addresses, is left behind. */
export function readContactsFile(text: string): PickedContact[] {
  const contacts: { name: string; parts: string; tel: string[] }[] = [];
  for (const line of wholeLines(text.replace(/^\uFEFF/, ""))) {
    // A line can start with a group: "item1.TEL;type=pref:0712 345 678".
    const found = /^\s*(?:[\w-]+\.)?(BEGIN|FN|N|TEL)((?:;(?:"[^"]*"|[^":])*)?):([^]*)$/i.exec(line);
    if (!found) continue;
    const [, property, settings, written] = found;
    const value = /QUOTED-PRINTABLE/i.test(settings)
      ? decodeQuotedPrintable(written, /CHARSET="?([\w-]+)/i.exec(settings)?.[1])
      : written;
    if (property.toUpperCase() === "BEGIN") {
      if (/^\s*VCARD\s*$/i.test(value)) contacts.push({ name: "", parts: "", tel: [] });
      continue;
    }
    const contact = contacts.at(-1);
    if (!contact) continue;
    if (property.toUpperCase() === "FN") contact.name ||= plain(value);
    else if (property.toUpperCase() === "TEL") contact.tel.push(plain(value).replace(/^tel:/i, "").replace(/;.*$/, ""));
    else {
      // Family name; first name; other names; title; suffix.
      const [family = "", first = "", other = ""] = value.split(/(?<!\\);/).map(plain);
      contact.parts = [first, other, family].filter(Boolean).join(" ");
    }
  }
  return contacts.map(({ name, parts, tel }) => ({ name: [name || parts], tel }));
}
