import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { createContributor, deleteContributor, updateContributor } from "@/app/actions/contributors";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { pageOfContributors } from "@/lib/contributors";
import { getDashboardFigures } from "@/lib/dashboard";
import { requirePeopleView } from "@/lib/event-context";
import { getContributorWithPayments } from "@/lib/payments";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { EVERYONES, SEES_EVERYONES, addMember, createEvent, joinAs, signInAs } from "./helpers";

type User = { id: string };

/**
 * One event with two collectors side by side: Neema collects from Asha, Juma
 * from Baraka. Zawadi is not assigned to anyone. All have paid something.
 */
async function sideBySide() {
  const { event, owner } = await createEvent();
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const person = (name: string, phone: string, pledgeAmount: number, paid: number, collectorId?: string) =>
    prisma.contributor.create({
      data: {
        eventId: event.id,
        name,
        phone,
        pledgeAmount,
        collectorId,
        payments: {
          create: {
            eventId: event.id,
            amount: paid,
            submissionId: name,
          },
        },
      },
    });
  const asha = await person("Asha Juma", "+255712000001", 50_000, 10_000, neema.id);
  const baraka = await person("Baraka Juma", "+255712000002", 70_000, 20_000, juma.id);
  const zawadi = await person("Zawadi Juma", "+255712000003", 90_000, 30_000);
  return { event, owner, neema, juma, asha, baraka, zawadi };
}

let world: Awaited<ReturnType<typeof sideBySide>>;
beforeEach(async () => void (world = await sideBySide()));

/** What the contributors page shows this user for a search. */
async function listFor(user: User, search = "") {
  await signInAs(user);
  const { event, scope } = await requirePeopleView(world.event.slug, "contributors");
  const { contributors, total, matches } = await pageOfContributors(event.id, scope, { search, page: 1, pageSize: 10 });
  return { names: contributors.map((c) => c.name).sort(), total, matches };
}

/** What a contributor's own page shows this user. */
async function openAs(user: User, contributorId: string) {
  await signInAs(user);
  const { event, scope } = await requirePeopleView(world.event.slug, "contributors");
  return getContributorWithPayments(event.id, scope, contributorId);
}

async function dashboardFor(user: User) {
  await signInAs(user);
  const { event, me } = await requirePeopleView(world.event.slug, "contributors");
  return (await getDashboardFigures(event.id, me)).contributions;
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}
const add = (values: Record<string, string>) =>
  createContributor(world.event.slug, undefined, form({ name: "New Person", pledge: "1,000", ...values }));
const edit = (id: string, values: Record<string, string>) =>
  updateContributor(world.event.slug, id, undefined, form({ name: "Changed", reason: "Changed", ...values }));
const stored = (id: string) => prisma.contributor.findUnique({ where: { id } });
const giveExtra = (user: User, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

describe("a collector", () => {
  test("lists and counts only their own people", async () => {
    expect(await listFor(world.neema)).toEqual({ names: ["Asha Juma"], total: 1, matches: 1 });
    expect(await listFor(world.juma)).toEqual({ names: ["Baraka Juma"], total: 1, matches: 1 });
  });

  test.each([
    ["Juma", ["Asha Juma"]],
    ["Baraka", []],
    ["Zawadi", []],
    ["0712000002", []],
    ["712", ["Asha Juma"]],
  ])("searching %j finds only their own people", async (search, names) => {
    expect(await listFor(world.neema, search)).toEqual({ names, total: 1, matches: names.length });
  });

  test("opens their own person, with payments, and nobody else's", async () => {
    expect(await openAs(world.neema, world.asha.id)).toMatchObject({ paid: 10_000, owed: 40_000 });
    expect(await openAs(world.neema, world.baraka.id)).toBeNull();
    expect(await openAs(world.neema, world.zawadi.id)).toBeNull();
  });

  test("gets dashboard figures for their own people only", async () => {
    expect(await dashboardFor(world.neema)).toEqual({
      onlyOwn: true,
      count: 1,
      guests: 0,
      totalPledged: 50_000,
      totalReceived: 10_000,
      totalOwed: 40_000,
      receivedThisWeek: 10_000,
      pledgedBy: 1,
      owedBy: 1,
      byMember: null,
      byGroup: null,
    });
  });

  test("adds people of their own, and can edit and delete them", async () => {
    await signInAs(world.neema);
    expect(await add({ phone: "0712 000 009", pledge: "5,000" })).toEqual({ status: "saved" });
    const added = await prisma.contributor.findFirstOrThrow({ where: { name: "New Person" } });
    expect(added).toMatchObject({ collectorId: world.neema.id, createdById: world.neema.id });

    expect(await edit(added.id, { pledge: "6,000" })).toEqual({ status: "saved" });
    expect(await stored(added.id)).toMatchObject({ name: "Changed", pledgeAmount: 6_000, collectorId: world.neema.id });
    await deleteContributor(world.event.slug, added.id);
    expect(await stored(added.id)).toBeNull();
  });

  test("cannot edit or delete anyone else's", async () => {
    // Without payments, so only the access rule stands in the way of deleting.
    await prisma.payment.deleteMany();
    await signInAs(world.neema);
    for (const other of [world.baraka, world.zawadi]) {
      expect(await edit(other.id, {})).toMatchObject({ status: "error" });
      await deleteContributor(world.event.slug, other.id);
      expect(await stored(other.id)).toEqual(other);
    }
  });

  test("cannot record or void a payment, even for their own person", async () => {
    await signInAs(world.neema);
    const payment = form({ amount: "1,000", reason: "Wrong amount" });
    await expect(recordPayment(world.event.slug, world.asha.id, "form", undefined, payment)).rejects.toThrow("Not allowed");
    const { id } = await prisma.payment.findFirstOrThrow({ where: { contributorId: world.asha.id } });
    await expect(voidPayment(world.event.slug, id, undefined, payment)).rejects.toThrow("Not allowed");
    expect(await prisma.payment.count({ where: { voidedAt: null } })).toBe(3);
  });

  test("is told when a phone is taken, without learning whose person it is", async () => {
    await signInAs(world.neema);
    const elsewhere = await add({ phone: "0712 000 002" });
    expect(elsewhere).toMatchObject({ fieldErrors: { phone: expect.stringContaining("not with your people") } });
    expect(JSON.stringify(elsewhere)).not.toMatch(/Baraka|Committee/);
    expect(await edit(world.asha.id, { phone: "0712 000 002" })).toMatchObject({
      fieldErrors: { phone: expect.stringContaining("not with your people") },
    });
    expect(await add({ phone: "0712 000 001" })).toMatchObject({
      fieldErrors: { phone: expect.stringContaining("already on the list") },
    });
  });
});

describe("who sees everyone", () => {
  const EVERYONE = ["Asha Juma", "Baraka Juma", "Zawadi Juma"];

  test.each(["Chairperson", "Committee"])("a %s doesn't until it is given to them", async (roleName) => {
    const user = await addMember(world.event, roleName);
    expect((await listFor(user)).names).toEqual([]);
    expect(await dashboardFor(user)).toMatchObject({ onlyOwn: true, count: 0, totalPledged: 0 });
    await giveExtra(user, ...EVERYONES);
    expect((await listFor(user)).names).toEqual(EVERYONE);
    expect(await dashboardFor(user)).toMatchObject({ onlyOwn: false, count: 3, totalPledged: 210_000 });
    await add({ phone: "0712 000 009" });
    expect(await prisma.contributor.findFirst({ where: { name: "New Person" } })).toMatchObject({ collectorId: user.id });
  });

  test("a collector allowed to see everyone still changes only their own", async () => {
    await giveExtra(world.neema, ...SEES_EVERYONES);
    expect((await listFor(world.neema)).names).toEqual(EVERYONE);
    expect(await edit(world.baraka.id, {})).toMatchObject({ status: "error" });
    expect(await edit(world.asha.id, {})).toEqual({ status: "saved" });
  });

  test("someone who only sees cannot add, and whoever adds someone is their collector", async () => {
    const member = await addMember(world.event, "Member");
    await giveExtra(member, ...SEES_EVERYONES);
    await signInAs(member);
    await expect(add({})).rejects.toThrow("Not allowed");

    await giveExtra(member, "add_contributors", "edit_all_contributors");
    expect(await add({})).toEqual({ status: "saved" });
    expect(await prisma.contributor.findFirst({ where: { name: "New Person" } })).toMatchObject({ collectorId: member.id });
    // Editing someone else's person doesn't take them over.
    await edit(world.baraka.id, { phone: "0712000002" });
    expect(await stored(world.baraka.id)).toMatchObject({ name: "Changed", collectorId: world.juma.id });
  });

  test("collecting can be given to one person without changing their role", async () => {
    const secretary = await addMember(world.event, "Secretary");
    await signInAs(secretary);
    await expect(requirePeopleView(world.event.slug, "contributors")).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    await giveExtra(secretary, "see_own_contributors");
    expect(await listFor(secretary)).toEqual({ names: [], total: 0, matches: 0 });
  });
});

test("a collector in one event sees nothing through another", async () => {
  const other = await createEvent("Other");
  await joinAs(other.event, world.neema, "Committee");
  await signInAs(world.neema);
  const { event, scope } = await requirePeopleView(other.event.slug, "contributors");
  expect(await pageOfContributors(event.id, scope, { search: "", page: 1, pageSize: 10 })).toMatchObject({ total: 0 });
  expect(await getContributorWithPayments(event.id, scope, world.asha.id)).toBeNull();
});

test("the migration updates untouched default roles, and leaves changed ones alone", async () => {
  // It ran before permissions became tags, so it knows them by their old names.
  const contributions = ["contributions.view", "contributions.record", "budget.manage"];
  const chair = ["event.view", "event.settings", "members.invite", "members.manage", "roles.manage", "tasks.manage"];
  const OLD: Record<string, string[]> = {
    Chairperson: [...chair, ...contributions],
    // Saved in another order, but still the old default.
    Treasurer: ["budget.manage", "contributions.record", "event.view", "contributions.view"],
    Committee: ["event.view", "tasks.manage", "contributions.view"],
  };
  const { event: changed } = await createEvent("Changed");
  for (const [name, permissions] of Object.entries(OLD)) {
    await prisma.role.updateMany({ where: { eventId: world.event.id, name }, data: { permissions } });
    await prisma.role.updateMany({
      where: { eventId: changed.id, name },
      data: { permissions: name === "Committee" ? ["event.view"] : [...permissions, "members.invite", "tasks.manage"].slice(1) },
    });
  }
  const rolesOf = async (eventId: string) =>
    Object.fromEntries((await prisma.role.findMany({ where: { eventId } })).map((r) => [r.name, r.permissions]));
  const before = await rolesOf(changed.id);

  const folder = readdirSync("prisma/migrations").find((name) => name.endsWith("_add_contributor_collector"));
  const sql = readFileSync(`prisma/migrations/${folder}/migration.sql`, "utf8");
  const updates = sql.replace(/^--.*$/gm, "").split(";").filter((statement) => statement.includes("UPDATE \"Role\""));
  expect(updates).toHaveLength(3);
  for (const statement of updates) await prisma.$executeRawUnsafe(statement);

  expect(await rolesOf(world.event.id)).toMatchObject({
    Chairperson: [...chair, "contributions.collect", ...contributions],
    Treasurer: ["event.view", "contributions.collect", ...contributions],
    Committee: ["event.view", "tasks.manage", "contributions.collect"],
  });
  expect(await rolesOf(changed.id)).toEqual(before);
});
