import { describe, expect, test } from "vitest";
import {
  createContributor,
  deleteContributor,
  updateContributor,
} from "@/app/actions/contributors";
import { visibleNav } from "@/components/event/nav";
import { listContributors } from "@/lib/contributors";
import { requirePeopleView } from "@/lib/event-context";
import { DEFAULT_ROLES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addOverseer, addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

type Values = { name?: string; phone?: string; pledge?: string; reason?: string };

function formWith(values: Values) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: "Asha Juma", ...values })) form.set(key, value);
  return form;
}

/** These call the actions the way a request would, with no help from the interface. */
const add = (event: { slug: string }, values: Values) =>
  createContributor(event.slug, undefined, formWith(values));
const edit = (event: { slug: string }, id: string, values: Values) =>
  updateContributor(event.slug, id, undefined, formWith({ reason: "Changed", ...values }));

/** An event with one contributor, Asha, who pledged 50,000. */
async function eventWithAsha(name?: string) {
  const { event, owner } = await createEvent(name);
  const asha = await prisma.contributor.create({
    data: { eventId: event.id, name: "Asha Juma", phone: "+255712345678", pledgeAmount: 50_000 },
  });
  return { event, owner, asha };
}

describe("adding a contributor", () => {
  test("a Treasurer can, and it shows in the list and total", async () => {
    const { event } = await createEvent();
    const treasurer = await addOverseer(event);
    await signInAs(treasurer);

    expect(await add(event, { phone: "0712 345 678", pledge: "50,000" })).toEqual({ status: "saved" });
    expect(await add(event, { name: "Baraka", pledge: "25000" })).toEqual({ status: "saved" });

    const { contributors, totalPledged } = await listContributors(event.id, "everyone");
    expect(contributors).toMatchObject([
      { name: "Baraka", phone: null, pledgeAmount: 25_000 },
      { name: "Asha Juma", phone: "+255712345678", pledgeAmount: 50_000 },
    ]);
    expect(totalPledged).toBe(75_000);
    expect(await prisma.contributor.count({ where: { createdById: treasurer.id } })).toBe(2);
  });

  test("the phone can be left empty, for more than one person", async () => {
    const { event, owner } = await createEvent();
    await signInAs(owner);
    await add(event, { name: "First", phone: "", pledge: "1,000" });
    await add(event, { name: "Second", phone: "", pledge: "1,000" });

    const { contributors, totalPledged } = await listContributors(event.id, "everyone");
    expect(contributors).toHaveLength(2);
    expect(totalPledged).toBe(2_000);
  });

  test.each([
    ["name", { name: " A " }],
    ["name", { name: "x".repeat(81) }],
    ["phone", { phone: "12" }],
    ["pledge", { pledge: "-5" }],
    ["pledge", { pledge: "50.5" }],
    ["pledge", { pledge: "lots" }],
    ["pledge", { pledge: "9,999,999,999" }],
  ])("a bad %s is refused and what was typed is kept: %j", async (field, bad) => {
    const { event, owner } = await createEvent();
    await signInAs(owner);
    const typed = { name: "Asha Juma", phone: "0712 345 678", pledge: "50,000", ...bad };
    const result = await add(event, typed);

    if (result?.status !== "error") throw new Error("Expected an error");
    expect(Object.keys(result.fieldErrors)).toEqual([field]);
    expect(result.values).toEqual({ ...typed, email: "", name: typed.name.trim() });
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("the same phone is refused in one event, however it is typed, and allowed in another", async () => {
    const { event, owner } = await createEvent("First");
    const other = await createEvent("Second");
    await signInAs(owner);
    await add(event, { phone: "0712 345 678", pledge: "1,000" });

    expect(await add(event, { name: "Again", phone: "+255 712-345-678", pledge: "1,000" })).toMatchObject({
      status: "error",
      fieldErrors: { phone: expect.stringContaining("already on the list") },
      values: { name: "Again", phone: "+255 712-345-678", pledge: "1,000" },
    });

    await signInAs(other.owner);
    expect(await add(other.event, { phone: "0712 345 678", pledge: "1,000" })).toEqual({ status: "saved" });
    expect((await listContributors(event.id, "everyone")).contributors).toHaveLength(1);
    expect((await listContributors(other.event.id, "everyone")).contributors).toHaveLength(1);
  });

  test.each(["Secretary", "Member"])("a %s cannot", async (roleName) => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, roleName));
    await expect(add(event, {})).rejects.toThrow("Not allowed");
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("the owner of another event, a suspended Treasurer and a visitor cannot", async () => {
    const { event } = await createEvent("First");
    const other = await createEvent("Second");
    await signInAs(other.owner);
    await expect(add(event, {})).rejects.toThrow("Not a member");

    await signInAs(await addMember(event, "Treasurer", "SUSPENDED"));
    await expect(add(event, {})).rejects.toThrow("Not a member");

    signOut();
    expect(await redirectOf(add(event, {}))).toBe("/login");
    expect(await prisma.contributor.count()).toBe(0);
  });
});

describe("editing and deleting a contributor", () => {
  test("a Treasurer can edit, and the total follows", async () => {
    const { event, asha } = await eventWithAsha();
    await signInAs(await addOverseer(event));

    const values = { name: "Asha J.", phone: "0713 000 111", pledge: "80,000" };
    expect(await edit(event, asha.id, values)).toEqual({ status: "saved" });
    expect(await listContributors(event.id, "everyone")).toEqual({
      contributors: [
        {
          id: asha.id,
          name: "Asha J.",
          phone: "+255713000111",
          pledgeAmount: 80_000,
          collectorId: null,
          email: null,
          language: null,
          groupId: null,
          inactiveAt: null,
          collector: null,
          paid: 0,
          owed: 80_000,
          extra: 0,
        },
      ],
      guests: 0,
      totalPledged: 80_000,
      totalReceived: 0,
      totalOwed: 80_000,
      receivedThisWeek: 0,
      pledgedBy: 1,
      owedBy: 1,
    });
  });

  test("saving without changing the phone is not a duplicate", async () => {
    const { event, owner, asha } = await eventWithAsha();
    await signInAs(owner);
    expect(await edit(event, asha.id, { phone: "+255712345678", pledge: "1" })).toEqual({ status: "saved" });
  });

  test("a phone already used by someone else, or a bad amount, changes nothing", async () => {
    const { event, owner, asha } = await eventWithAsha();
    await signInAs(owner);
    await add(event, { name: "Baraka", phone: "0713 000 111", pledge: "1,000" });

    expect(await edit(event, asha.id, { phone: "0713000111" })).toMatchObject({
      fieldErrors: { phone: expect.stringContaining("already on the list") },
    });
    expect(await edit(event, asha.id, { pledge: "-1" })).toMatchObject({
      fieldErrors: { pledge: expect.any(String) },
      values: { pledge: "-1" },
    });
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toEqual(asha);
  });

  test("a Treasurer can delete, and only that person goes", async () => {
    const { event, asha } = await eventWithAsha();
    await signInAs(await addOverseer(event));
    await add(event, { name: "Baraka", pledge: "25,000" });

    await deleteContributor(event.slug, asha.id);
    const { contributors, totalPledged } = await listContributors(event.id, "everyone");
    expect(contributors.map((c) => c.name)).toEqual(["Baraka"]);
    expect(totalPledged).toBe(25_000);
  });

  test("editing someone who was just deleted says so; deleting them again is harmless", async () => {
    const { event, owner, asha } = await eventWithAsha();
    await signInAs(owner);
    await deleteContributor(event.slug, asha.id);

    expect(await edit(event, asha.id, {})).toMatchObject({
      status: "error",
      formError: expect.stringContaining("no longer on the list"),
    });
    await deleteContributor(event.slug, asha.id);
    expect(await prisma.contributor.count()).toBe(0);
  });

  test.each(["Secretary", "Member"])("a %s can do neither", async (roleName) => {
    const { event, asha } = await eventWithAsha();
    await signInAs(await addMember(event, roleName));

    await expect(edit(event, asha.id, { name: "Changed" })).rejects.toThrow("Not allowed");
    await expect(deleteContributor(event.slug, asha.id)).rejects.toThrow("Not allowed");
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toEqual(asha);
  });

  test("the owner of another event can do neither, through either event", async () => {
    const { event, asha } = await eventWithAsha("First");
    const other = await createEvent("Second");
    await signInAs(other.owner);

    await expect(edit(event, asha.id, { name: "Changed" })).rejects.toThrow("Not a member");
    await expect(deleteContributor(event.slug, asha.id)).rejects.toThrow("Not a member");
    // Allowed in their own event, but the id belongs to another one.
    expect(await edit(other.event, asha.id, { name: "Changed" })).toMatchObject({ status: "error" });
    await deleteContributor(other.event.slug, asha.id);
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toEqual(asha);
  });

  test("a query object sent in place of an id is refused", async () => {
    const { event, owner, asha } = await eventWithAsha();
    await signInAs(owner);
    const everyone = { not: "" } as unknown as string;

    await expect(edit(event, everyone, { name: "Changed" })).rejects.toThrow("Invalid contributor id");
    await expect(deleteContributor(event.slug, everyone)).rejects.toThrow("Invalid contributor id");
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toEqual(asha);
  });
});

describe("seeing contributors", () => {
  const SEES = { Chairperson: true, Secretary: false, Treasurer: true, Committee: true, Member: false };

  test.each(Object.entries(SEES))("%s: %s", async (roleName, sees) => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, roleName));
    const opening = requirePeopleView(event.slug, "contributors");

    if (sees) expect((await opening).event.id).toBe(event.id);
    else await expect(opening).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });

    const { permissions } = DEFAULT_ROLES.find((role) => role.name === roleName)!;
    const links = visibleNav({ isOwner: false, permissions }).map((item) => item.title);
    expect(links.includes("Contributors")).toBe(sees);
    expect(links.includes("Guests")).toBe(sees);
    expect(links).toEqual(expect.arrayContaining(["Dashboard", "Committee"]));
  });

  test("the owner can, whatever their role allows", async () => {
    const { event, owner } = await createEvent();
    await prisma.role.updateMany({ where: { eventId: event.id }, data: { permissions: [] } });
    await signInAs(owner);
    expect((await requirePeopleView(event.slug, "contributors")).isOwner).toBe(true);
  });
});
