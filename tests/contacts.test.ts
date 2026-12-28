import { afterEach, describe, expect, test, vi } from "vitest";
import { importContributors, previewImport } from "@/app/actions/contributor-import";
import { canPickContacts, contactsToList, pickContacts, type PickedContact } from "@/lib/contacts";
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
    expect(await importContributors(event.slug, list)).toEqual({ added: 1, left: 1 });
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
