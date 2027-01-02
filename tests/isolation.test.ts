import { beforeEach, describe, expect, test } from "vitest";
import { importContributors } from "@/app/actions/contributor-import";
import { createContributor, createGuest, deleteContributor, moveContributor, updateContributor } from "@/app/actions/contributors";
import { sendMessages, setNoReminders } from "@/app/actions/messages";
import { recordPayment, searchPayers, voidPayment } from "@/app/actions/payments";
import { visibleNav } from "@/components/event/nav";
import { visiblePayments, type PeopleList } from "@/lib/contributor-access";
import { CONTRIBUTOR_COLUMNS } from "@/lib/contributor-sort";
import { getDashboardFigures } from "@/lib/dashboard";
import { getEventContext, requireImportView, requirePaymentView, requirePeopleView, requireView } from "@/lib/event-context";
import { listImports } from "@/lib/imports";
import { messagesOf, pageOfMessages } from "@/lib/messages/sent";
import { pageOfPayments } from "@/lib/payment-list";
import { personFor } from "@/lib/payments";
import { readPeoplePage } from "@/lib/people-page";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

type User = { id: string };

/** Neema and Juma each have a guest and a contributor who paid. Viewer has only what a test gives them. */
async function setUp() {
  const { event, owner } = await createEvent();
  const neema = await addMember(event, "Chairperson");
  const juma = await addMember(event, "Committee");
  const viewer = await addMember(event, "Member");
  const person = (name: string, phone: string, pledgeAmount: number, collector: User) =>
    prisma.contributor.create({ data: { eventId: event.id, name, phone, pledgeAmount, collectorId: collector.id } });
  const pay = (contributorId: string, amount: number) =>
    prisma.payment.create({ data: { eventId: event.id, contributorId, amount, submissionId: crypto.randomUUID() } });
  const mine = await person("Neema Payer", "+255712000001", 50_000, neema);
  const myGuest = await person("Neema Guest", "+255712000002", 0, neema);
  const theirs = await person("Juma Payer", "+255712000003", 70_000, juma);
  const theirGuest = await person("Juma Guest", "+255712000004", 0, juma);
  const myPayment = await pay(mine.id, 10_000);
  const theirPayment = await pay(theirs.id, 20_000);
  return { event, owner, neema, juma, viewer, mine, myGuest, theirs, theirGuest, myPayment, theirPayment };
}

let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

const give = (user: User, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const orNone = <T>(page: Promise<T>) =>
  page.catch((error: { digest?: string }) => {
    if (error.digest?.includes("404")) return null;
    throw error;
  });

async function people(user: User, list: PeopleList, query: Record<string, string> = {}) {
  await signInAs(user);
  const context = await orNone(requirePeopleView(world.event.slug, list));
  if (!context) return null;
  const { event, me, scope: visible } = context;
  return readPeoplePage({ eventId: event.id, me, visible, list, path: "/x", columns: CONTRIBUTOR_COLUMNS, query });
}

/** The names on every page this user can open, or null for a page they have not. */
async function everything(user: User) {
  const names = async (list: PeopleList) => (await people(user, list))?.people.map((c) => c.name).sort() ?? null;
  const contributors = await names("contributors");
  const guests = await names("guests");
  const payments = await orNone(requirePaymentView(world.event.slug));
  const imports = await orNone(requireImportView(world.event.slug));
  const { me } = await getEventContext(world.event.slug);
  const { contributions } = await getDashboardFigures(world.event.id, me);
  return {
    contributors,
    guests,
    payments:
      payments &&
      (await pageOfPayments(world.event.id, payments.scope, { search: "", page: 1, pageSize: 10 })).payments
        .map((p) => p.contributor.name)
        .sort(),
    imports: imports && (await listImports(world.event.id, imports.importedById)).total,
    pledged: contributions?.totalPledged ?? null,
  };
}

const NOTHING = { contributors: null, guests: null, payments: null, imports: null, pledged: null };
const BOTH = ["Juma Payer", "Neema Payer"];

describe("what a member sees", () => {
  test("starts with their own, on every page, and the owner has everything", async () => {
    for (const user of [world.neema, world.juma]) {
      await signInAs(user);
      await importContributors(world.event.slug, `Imported\t0713 00000${user === world.neema ? 1 : 2}\t`);
    }
    expect(await everything(world.neema)).toEqual({
      contributors: ["Neema Payer"],
      guests: ["Imported", "Neema Guest"],
      payments: ["Neema Payer"],
      imports: 1,
      pledged: 50_000,
    });
    expect(await everything(world.viewer)).toEqual(NOTHING);
    expect(await everything(world.owner)).toMatchObject({ contributors: BOTH, payments: BOTH, imports: 2, pledged: 120_000 });
  });

  test.each<[Permission, Partial<typeof NOTHING> | object, string[]]>([
    ["see_all_contributors", { contributors: BOTH }, ["Contributors"]],
    ["see_all_guests", { guests: ["Juma Guest", "Neema Guest"] }, ["Guests"]],
    ["see_all_payments", { payments: BOTH }, ["Payments"]],
    ["see_all_imports", { imports: 0 }, []],
    ["see_budget", {}, ["Budget"]],
    ["see_budget_totals", {}, []],
    ["see_templates", {}, ["Messages"]],
    ["see_all_totals", { pledged: 120_000 }, []],
    ["see_group_totals", { pledged: 120_000 }, ["Groups"]],
    ["manage_groups", { contributors: BOTH, guests: ["Juma Guest", "Neema Guest"] }, ["Guests", "Contributors", "Groups"]],
    ["remove_members", {}, []],
  ])("%s opens its own module and no other", async (permission, opened, menu) => {
    await give(world.viewer, permission);
    expect(await everything(world.viewer)).toEqual({ ...NOTHING, ...opened });
    const { me } = await getEventContext(world.event.slug);
    expect(visibleNav(me).map((item) => item.title)).toEqual(["Dashboard", ...menu, "Committee"]);
  });

  test("someone else's person has no page, whichever list they are on", async () => {
    const page = async (user: User, id: string) => {
      await signInAs(user);
      return personFor((await getEventContext(world.event.slug)).me, world.event.id, id);
    };
    expect(await page(world.neema, world.mine.id)).toMatchObject({ list: "contributors", money: { paid: 10_000 } });
    for (const { id } of [world.theirs, world.theirGuest]) expect(await page(world.neema, id)).toBeNull();

    await give(world.viewer, "see_all_contributors");
    expect(await page(world.viewer, world.theirGuest.id)).toBeNull();
    // Their pledge, but not what they paid.
    const seen = await page(world.viewer, world.theirs.id);
    expect(seen).toMatchObject({ contributor: { pledgeAmount: 70_000 }, money: null });
    expect(JSON.stringify(seen)).not.toMatch(/"amount"|"paid"|"payments"/);
  });
});

test("messages: nobody at first, then to their own people, then to everyone", async () => {
  await prisma.message.createMany({
    data: [world.mine, world.theirs].map((person) => ({
      eventId: world.event.id,
      contributorId: person.id,
      templateKey: "general_announcement",
      language: "SW" as const,
      parts: 1,
    })),
  });
  const seen = async (user: User) => {
    await signInAs(user);
    const context = await orNone(requireView(world.event.slug, "see_own_messages"));
    if (!context) return null;
    const { event, me } = context;
    const page = await pageOfMessages(event.id, messagesOf(me), { search: "", page: 1, pageSize: 10 });
    expect(page.total).toBe(page.messages.length);
    return page.messages.map((m) => m.to?.name).sort();
  };
  expect(await seen(world.neema)).toBeNull();
  await give(world.neema, "see_own_messages");
  expect(await seen(world.neema)).toEqual(["Neema Payer"]);
  await give(world.neema, "see_all_messages");
  expect(await seen(world.neema)).toEqual(BOTH);
});

test("the history has no page without its permission, and then tells about everyone", async () => {
  const opens = async (user: User) => {
    await signInAs(user);
    return (await orNone(requireView(world.event.slug, "see_history"))) !== null;
  };
  for (const user of [world.neema, world.juma, world.viewer]) expect(await opens(user)).toBe(false);
  expect(await opens(world.owner)).toBe(true);
  await give(world.viewer, "see_history");
  expect(await opens(world.viewer)).toBe(true);
  expect(await everything(world.viewer)).toMatchObject({ contributors: BOTH, payments: BOTH });
});

describe("one module without the other", () => {
  test("contributors without payments tell nothing about what was paid, not even by their order", async () => {
    await give(world.viewer, "see_all_contributors");
    const page = (await people(world.viewer, "contributors", { sort: "balance" }))!;
    expect(page.people.map((c) => c.money)).toEqual([null, null]);
    expect(page).toMatchObject({ sort: null, seesMoney: false, sortsBalance: false, hasActions: false });
    expect(JSON.stringify(page.people)).not.toMatch(/10000|20000|paid/i);
  });

  test("with their own payments only, everyone's contributors show just their own amounts", async () => {
    await give(world.neema, "see_all_contributors");
    const page = (await people(world.neema, "contributors", { sort: "balance" }))!;
    expect(Object.fromEntries(page.people.map((c) => [c.name, c.money?.paid ?? null]))).toEqual({
      "Neema Payer": 10_000,
      "Juma Payer": null,
    });
    expect(page.sort).toBeNull();
    // Looking at only their own people, the order is no secret.
    expect((await people(world.neema, "contributors", { sort: "balance", member: world.neema.id }))!.sort).toMatchObject({ by: "balance" });
  });

  test("payments without contributors show names and amounts only", async () => {
    const list = (search: string, by: "pledged" | "received" = "received") =>
      pageOfPayments(
        world.event.id,
        "everyone",
        { search, page: 1, pageSize: 10 },
        { sort: { by, descending: false }, namesOnly: true },
      );
    const all = await list("");
    expect(all.payments).toMatchObject([
      { amount: 10_000, completesPledge: false, contributor: { name: "Neema Payer", phone: null, pledgeAmount: null } },
      { amount: 20_000, contributor: { name: "Juma Payer", phone: null, pledgeAmount: null } },
    ]);
    // The phone can't be guessed through the search, nor the pledges through the order.
    expect((await list("0712000003")).matches).toBe(0);
    expect((await list("juma")).matches).toBe(1);
    expect((await list("", "pledged")).payments.map((p) => p.amount)).toEqual([20_000, 10_000]);
  });
});

describe("called directly, for someone else's person", () => {
  const edit = (id: string) => updateContributor(world.event.slug, id, undefined, form({ name: "Changed", phone: "0719 000 000", reason: "Changed" }));
  const record = (id: string) => recordPayment(world.event.slug, id, crypto.randomUUID(), undefined, form({ amount: "5,000" }));
  const cancel = (id: string) => voidPayment(world.event.slug, id, undefined, form({ reason: "Not mine" }));
  const snapshot = async () => ({
    people: await prisma.contributor.findMany({ orderBy: { id: "asc" } }),
    payments: await prisma.payment.findMany({ orderBy: { id: "asc" } }),
  });

  test("a member with every permission for their own changes nothing", async () => {
    const before = await snapshot();
    await signInAs(world.neema);
    for (const { id } of [world.theirs, world.theirGuest]) {
      expect(await edit(id)).toMatchObject({ status: "error" });
      expect(await record(id)).toMatchObject({ status: "error", formError: expect.stringContaining("no longer") });
      await deleteContributor(world.event.slug, id);
      await expect(moveContributor(world.event.slug, id, world.neema.id)).rejects.toThrow("Not allowed");
    }
    expect(await cancel(world.theirPayment.id)).toMatchObject({ formError: "This payment could not be found." });
    await give(world.neema, "send_sms");
    expect(await sendMessages(world.event.slug, { contributorId: world.theirs.id, templateKey: "general_announcement" })).toHaveProperty("error");
    await setNoReminders(world.event.slug, world.theirs.id, true);
    expect(JSON.stringify(await searchPayers(world.event.slug, ""))).not.toContain("Juma");
    expect(await snapshot()).toEqual(before);
  });

  test("the same works for their own", async () => {
    await signInAs(world.neema);
    expect(await record(world.mine.id)).toMatchObject({ status: "saved" });
    expect(await record(world.myGuest.id)).toMatchObject({ status: "saved", movedTo: "contributors" });
    expect(await cancel(world.myPayment.id)).toMatchObject({ status: "saved" });
    expect(await edit(world.mine.id)).toMatchObject({ status: "saved" });
  });

  test("someone who only sees everyone changes nothing either", async () => {
    const before = await snapshot();
    await give(world.viewer, "see_all_contributors", "see_all_guests", "see_all_payments", "see_all_imports", "see_member_totals");
    await signInAs(world.viewer);
    const { slug } = world.event;
    for (const action of [
      () => edit(world.theirs.id),
      () => record(world.theirs.id),
      () => cancel(world.theirPayment.id),
      () => deleteContributor(slug, world.theirGuest.id),
      () => moveContributor(slug, world.theirs.id, null),
      () => searchPayers(slug, ""),
      () => importContributors(slug, "New\t0719 000 001\t"),
      () => createGuest(slug, undefined, form({ name: "New", phone: "0719 000 001" })),
      () => createContributor(slug, undefined, form({ name: "New", pledge: "1,000" })),
    ]) {
      await expect(action()).rejects.toThrow("Not allowed");
    }
    expect(await snapshot()).toEqual(before);
  });

  test("each permission works on its own list only", async () => {
    await give(world.viewer, "edit_all_guests", "delete_all_contributors");
    await signInAs(world.viewer);
    expect(await edit(world.theirs.id)).toMatchObject({ status: "error" });
    expect(await edit(world.theirGuest.id)).toMatchObject({ status: "saved" });
    await deleteContributor(world.event.slug, world.theirGuest.id);
    expect(await prisma.contributor.count({ where: { id: world.theirGuest.id } })).toBe(1);

    await give(world.viewer, "move_guests");
    expect(await moveContributor(world.event.slug, world.theirs.id, null)).toEqual({ error: expect.stringContaining("no longer") });
    expect(await moveContributor(world.event.slug, world.theirGuest.id, world.neema.id)).toBeUndefined();
  });

  test("everyone's payments can be recorded and voided with the permission", async () => {
    await give(world.viewer, "record_all_payments", "void_all_payments");
    await signInAs(world.viewer);
    expect(await record(world.theirs.id)).toMatchObject({ status: "saved" });
    expect(await cancel(world.theirPayment.id)).toMatchObject({ status: "saved" });
    // Guests weren't given, so they can't be found or paid for.
    expect(JSON.stringify(await searchPayers(world.event.slug, ""))).not.toContain("Guest");
    expect(await record(world.theirGuest.id)).toMatchObject({ status: "error" });
    expect(visiblePayments((await getEventContext(world.event.slug)).me)).toBe("everyone");
  });
});

test("a Treasurer sees everyone's people and payments, and records for them, but changes only their own", async () => {
  const treasurer = await addMember(world.event, "Treasurer");
  expect(await everything(treasurer)).toEqual({
    contributors: BOTH,
    guests: ["Juma Guest", "Neema Guest"],
    payments: BOTH,
    imports: 0,
    pledged: 0,
  });
  const { slug } = world.event;
  const change = { name: "Changed", phone: "0719 000 000" };
  expect(await updateContributor(slug, world.theirs.id, undefined, form(change))).toMatchObject({ status: "error" });
  await deleteContributor(slug, world.theirGuest.id);
  expect(await prisma.contributor.count({ where: { id: world.theirGuest.id } })).toBe(1);
  await expect(moveContributor(slug, world.theirs.id, null)).rejects.toThrow("Not allowed");
  expect(await voidPayment(slug, world.theirPayment.id, undefined, form({ reason: "Not mine" }))).toMatchObject({ status: "error" });

  const record = (id: string) => recordPayment(slug, id, crypto.randomUUID(), undefined, form({ amount: "5,000" }));
  expect(await record(world.theirs.id)).toMatchObject({ status: "saved" });
  expect(await record(world.theirGuest.id)).toMatchObject({ status: "saved", movedTo: "contributors" });
});

test("an import is kept without names, and one that changed nothing isn't", async () => {
  await signInAs(world.neema);
  const list = "New One\t0713000001\t\nNeema Guest\t0712000002\t9000\nJuma Payer\t0712000003\t1";
  expect(await importContributors(world.event.slug, list)).toEqual({ added: 1, filled: 1, updated: 0, left: 1 });
  expect(await importContributors(world.event.slug, list)).toEqual({ added: 0, filled: 0, updated: 0, left: 3 });
  expect(await prisma.import.findMany()).toMatchObject([
    { eventId: world.event.id, importedById: world.neema.id, added: 1, filled: 1, updated: 0, left: 1 },
  ]);
  expect((await listImports((await createEvent("Other")).event.id, undefined)).total).toBe(0);
});
