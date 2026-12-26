import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { visibleNav } from "@/components/event/nav";
import { listContributors } from "@/lib/contributors";
import { requireEventPermission } from "@/lib/event-context";
import { DEFAULT_ROLES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

type Values = { name?: string; phone?: string; pledge?: string };

/** Calls the action the way a request would, with no help from the interface. */
function add(event: { slug: string }, values: Values) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: "Asha Juma", ...values })) form.set(key, value);
  return createContributor(event.slug, undefined, form);
}

describe("adding a contributor", () => {
  test("a Treasurer can, and it shows in the list and total", async () => {
    const { event } = await createEvent();
    const treasurer = await addMember(event, "Treasurer");
    await signInAs(treasurer);

    expect(await add(event, { phone: "0712 345 678", pledge: "50,000" })).toEqual({ status: "saved" });
    expect(await add(event, { name: "Baraka", pledge: "25000" })).toEqual({ status: "saved" });

    const { contributors, totalPledged } = await listContributors(event.id);
    expect(contributors).toMatchObject([
      { name: "Baraka", phone: null, pledgeAmount: 25_000 },
      { name: "Asha Juma", phone: "+255712345678", pledgeAmount: 50_000 },
    ]);
    expect(totalPledged).toBe(75_000);
    expect(await prisma.contributor.count({ where: { createdById: treasurer.id } })).toBe(2);
  });

  test("phone and pledge can be left empty, for more than one person", async () => {
    const { event, owner } = await createEvent();
    await signInAs(owner);
    await add(event, { name: "First", phone: "", pledge: "" });
    await add(event, { name: "Second", phone: "", pledge: "" });

    const { contributors, totalPledged } = await listContributors(event.id);
    expect(contributors).toHaveLength(2);
    expect(totalPledged).toBe(0);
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
    expect(result.values).toEqual({ ...typed, name: typed.name.trim() });
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("the same phone is refused in one event, however it is typed, and allowed in another", async () => {
    const { event, owner } = await createEvent("First");
    const other = await createEvent("Second");
    await signInAs(owner);
    await add(event, { phone: "0712 345 678" });

    expect(await add(event, { name: "Again", phone: "+255 712-345-678" })).toMatchObject({
      status: "error",
      fieldErrors: { phone: expect.stringContaining("already on the list") },
      values: { name: "Again", phone: "+255 712-345-678" },
    });

    await signInAs(other.owner);
    expect(await add(other.event, { phone: "0712 345 678" })).toEqual({ status: "saved" });
    expect((await listContributors(event.id)).contributors).toHaveLength(1);
    expect((await listContributors(other.event.id)).contributors).toHaveLength(1);
  });

  test.each(["Committee", "Secretary", "Member"])("a %s cannot", async (roleName) => {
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

describe("seeing contributors", () => {
  const SEES = { Chairperson: true, Secretary: false, Treasurer: true, Committee: true, Member: false };

  test.each(Object.entries(SEES))("%s: %s", async (roleName, sees) => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, roleName));
    const opening = requireEventPermission(event.slug, "contributions.view");

    if (sees) expect((await opening).event.id).toBe(event.id);
    else await expect(opening).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });

    const { permissions } = DEFAULT_ROLES.find((role) => role.name === roleName)!;
    const links = visibleNav({ isOwner: false, permissions }).map((item) => item.title);
    expect(links.includes("Contributors")).toBe(sees);
    expect(links).toEqual(expect.arrayContaining(["Dashboard", "Committee"]));
  });

  test("the owner can, whatever their role allows", async () => {
    const { event, owner } = await createEvent();
    await prisma.role.updateMany({ where: { eventId: event.id }, data: { permissions: [] } });
    await signInAs(owner);
    expect((await requireEventPermission(event.slug, "contributions.view")).isOwner).toBe(true);
  });
});
