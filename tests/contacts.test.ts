import { afterEach, describe, expect, test, vi } from "vitest";
import { importContributors, previewImport } from "@/app/actions/contributor-import";
import {
  canPickContacts,
  contactsToList,
  isContactsFile,
  pickContacts,
  readContactsFile,
  type PickedContact,
} from "@/lib/contacts";
import { MAX_ROWS, readImport } from "@/lib/contributor-import";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

/** What the server reads from these contacts: name and phone, or the problem. */
function read(...contacts: PickedContact[]) {
  const list = readImport(contactsToList(contacts));
  if ("error" in list) return list.error;
  return list.rows.map(({ data, problem }) => (data ? [data.name, data.phone] : problem));
}

describe("contacts as a list", () => {
  test.each(["Asha, Mama Juma", "Asha\tJuma", 'Asha "Mama" Juma', '"Asha"', "Asha\nJuma", "Asha; Juma", "Asha | Juma", "Phone"])(
    "keeps %j one person",
    (name) =>
      expect(read({ name: [name], tel: ["0712345678"] }, { name: ["Baraka"], tel: [] })).toEqual([
        [name.replace(/\s+/g, " "), "+255712345678"],
        ["Baraka", null],
      ]),
  );

  test.each([
    [["0712 345 678", "0713 000 111"], "+255712345678"],
    [["100", "+255 713-000-111"], "+255713000111"],
    [["", "0712345678"], "+255712345678"],
    [["+254 712 345678"], "+254712345678"],
    [[], null],
  ])("of the numbers %j takes the first valid one", (tel, phone) => {
    expect(read({ name: ["Asha"], tel })).toEqual([["Asha", phone]]);
  });

  test("explains a contact that can't be added", () => {
    expect(read({ name: ["Voda"], tel: ["100", "101"] }, { name: [], tel: ["0712345678"] }, { tel: ["0713000111"] })).toEqual([
      expect.stringContaining("Enter a number"),
      "The name is missing.",
      "The name is missing.",
    ]);
  });

  test("refuses more people than a list may have", () => {
    expect(read(...Array.from({ length: MAX_ROWS + 1 }, (_, i) => ({ name: [`Person ${i}`] })))).toContain(`at most ${MAX_ROWS}`);
  });
});

describe("a contacts file", () => {
  const card = (...lines: string[]) => ["BEGIN:VCARD", "VERSION:3.0", ...lines, "END:VCARD", ""].join("\r\n");
  const people = (file: string) => read(...readContactsFile(file));

  test("from an iPhone gives every person, and nothing but names and numbers", () => {
    const file =
      card(
        "PRODID:-//Apple Inc.//iPhone OS 18.1//EN",
        "N:Juma;Asha;;;",
        "FN:Asha Juma",
        "item1.EMAIL;type=INTERNET:asha@example.com",
        "TEL;type=CELL;type=VOICE;type=pref:\u202A0712\u00A0345\u00A0678\u202C",
        "item2.TEL:+255 713 000 111",
        "item1.ADR;type=HOME:;;1 Secret Street;Dar es Salaam;;;Tanzania",
        "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQ",
        " TEL:0799999999AAAA",
        " AAAA==",
      ) + card("N:Ali;Baraka;;;", "FN:Baraka Ali");
    expect(isContactsFile(file)).toBe(true);
    expect(people(file)).toEqual([["Asha Juma", "+255712345678"], ["Baraka Ali", null]]);
    expect(contactsToList(readContactsFile(file))).not.toMatch(/example|Secret|JPEG|0799/);
  });

  test("from an older Android phone keeps special letters, also across cut lines", () => {
    const file = [
      "BEGIN:VCARD",
      "VERSION:2.1",
      "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=5A=6F=C3=AB=20=4D=61=6D=",
      "=61;;;",
      "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=5A=6F=C3=AB=20=4D=61=6D=",
      "=61",
      "TEL;CELL;PREF:0712345678",
      "END:VCARD",
    ].join("\n");
    expect(people(file)).toEqual([["Zoë Mama", "+255712345678"]]);
  });

  test.each([
    ["version 4 numbers", card("FN:Asha", 'TEL;VALUE=uri;TYPE="voice,cell":tel:+255-712-345-678;ext=5'), ["Asha", "+255712345678"]],
    ["marked commas and semicolons", card("FN:Asha\\, Mama Juma\\; Dar"), ["Asha, Mama Juma; Dar", null]],
    ["a long name on two lines", card("FN:Asha Ju", " ma"), ["Asha Juma", null]],
    ["only name parts", card("N:Juma;Asha;Neema;Dr;", "FN:"), ["Asha Neema Juma", null]],
    ["small letters and a hidden mark", "\uFEFFbegin:vcard\nfn:Asha\ntel:0712345678\nend:vcard", ["Asha", "+255712345678"]],
  ])("understands %s", (_, file, person) => {
    expect(isContactsFile(file)).toBe(true);
    expect(people(file)).toEqual([person]);
  });

  test("without contacts gives none, and a pasted list is not one", () => {
    expect(readContactsFile("hello\nFN:Nobody")).toEqual([]);
    expect(isContactsFile("Name,Phone\nAsha,0712345678")).toBe(false);
  });

  test("with many photos is read quickly", () => {
    const photo = Array.from({ length: 700 }, () => ` ${"A".repeat(74)}`);
    const file = Array.from({ length: 400 }, (_, i) => card(`FN:Person ${i}`, "PHOTO;ENCODING=b:", ...photo)).join("");
    const start = performance.now();
    expect(readContactsFile(file)).toHaveLength(400);
    expect(performance.now() - start).toBeLessThan(3_000);
  });
});

describe("the picker", () => {
  afterEach(() => vi.unstubAllGlobals());
  function phoneWith(select: (...args: unknown[]) => Promise<PickedContact[]>) {
    vi.stubGlobal("window", { ContactsManager: class {} });
    vi.stubGlobal("navigator", { contacts: { select } });
  }

  test("is asked for names and numbers only", async () => {
    const select = vi.fn(async () => [{ name: ["Asha"], tel: [] }]);
    phoneWith(select);
    expect(canPickContacts()).toBe(true);
    expect(await pickContacts()).toEqual([{ name: ["Asha"], tel: [] }]);
    expect(select).toHaveBeenCalledExactlyOnceWith(["name", "tel"], { multiple: true });
  });

  test("is not offered where the browser has none", () => {
    expect(canPickContacts()).toBe(false);
    vi.stubGlobal("window", {});
    expect(canPickContacts()).toBe(false);
  });
});

describe("importing contacts", () => {
  test("adds them as the member's own people, and leaves someone already there unchanged", async () => {
    const { event } = await createEvent();
    const neema = await addMember(event, "Committee");
    const known = await prisma.contributor.create({
      data: { eventId: event.id, name: "Asha", phone: "+255712345678", pledgeAmount: 50_000 },
    });
    await signInAs(neema);
    const list = contactsToList([
      { name: ["Mama Asha"], tel: ["00255 712 345 678"] },
      { name: ["Baraka"], tel: ["100", "0713 000 111"] },
    ]);

    expect(await previewImport(event.slug, list)).toMatchObject({ rows: [{ result: "skip" }, { result: "add", values: { phone: "0713 000 111" } }] });
    expect(await prisma.contributor.count()).toBe(1);
    expect(await importContributors(event.slug, list)).toEqual({ added: 1, filled: 0, updated: 0, left: 1 });
    expect(await prisma.contributor.findUnique({ where: { id: known.id } })).toEqual(known);
    expect(await prisma.contributor.findFirst({ where: { name: "Baraka" } })).toMatchObject({
      phone: "+255713000111",
      pledgeAmount: 0,
      collectorId: neema.id,
    });
  });

  test.each(["Secretary", "Member"])("a %s cannot", async (role) => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, role));
    const list = contactsToList([{ name: ["Asha"], tel: ["0712345678"] }]);
    await expect(previewImport(event.slug, list)).rejects.toThrow("Not allowed");
    await expect(importContributors(event.slug, list)).rejects.toThrow("Not allowed");
    expect(await prisma.contributor.count()).toBe(0);
  });
});
