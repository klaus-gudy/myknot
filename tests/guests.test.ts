import { beforeEach, describe, expect, test } from "vitest";
import { importContributors, previewImport } from "@/app/actions/contributor-import";
import { createContributor, createGuest, deleteContributor, updateContributor } from "@/app/actions/contributors";
import { recordPayment, searchPayers, voidPayment } from "@/app/actions/payments";
import { submitPledge } from "@/app/actions/pledges";
import type { PeopleList } from "@/lib/contributor-access";
import { listOf } from "@/lib/contributor-access";
import { listContributors, pageOfContributors } from "@/lib/contributors";
import { getDashboardFigures } from "@/lib/dashboard";
import { requirePeopleView } from "@/lib/event-context";
import { readPeoplePage } from "@/lib/people-page";
import { generateLinkCode } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { SEES_EVERYONES, addOverseer, addMember, createEvent, signInAs, signOut } from "./helpers";

type User = { id: string };

/** Lea is a guest of Neema's, Juma's guest is Musa, and Asha pledged to Neema. The owner is signed in. */
async function setUp() {
  const { event, owner } = await createEvent();
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const add = (name: string, phone: string | null, collectorId: string, pledgeAmount = 0) =>
    prisma.contributor.create({ data: { eventId: event.id, name, phone, collectorId, pledgeAmount } });
  const lea = await add("Lea", "+255712000001", neema.id);
  const musa = await add("Musa", "+255712000002", juma.id);
  const asha = await add("Asha", "+255712000003", neema.id, 50_000);
  await signInAs(owner);
  return { event, owner, neema, juma, lea, musa, asha };
}
let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
async function on(list: PeopleList) {
  const page = { search: "", page: 1, pageSize: 100 };
  const found = await pageOfContributors(world.event.id, "everyone", page, null, list);
  expect(found.total).toBe(found.contributors.length);
  return found.contributors.map((c) => c.name).sort();
}
/** Who is on each page. Everybody must be on exactly one. */
async function pages() {
  const [contributors, guests] = [await on("contributors"), await on("guests")];
  const everyone = await prisma.contributor.findMany({ where: { eventId: world.event.id }, include: { payments: true } });
  expect([...contributors, ...guests].sort()).toEqual(everyone.map((c) => c.name).sort());
  // The rule for the database and the one for someone already loaded must agree.
  for (const c of everyone) {
    const paid = c.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
    expect(listOf({ pledgeAmount: c.pledgeAmount, paid })).toBe(guests.includes(c.name) ? "guests" : "contributors");
  }
  return { contributors, guests };
}
const edit = (person: { id: string }, values: Record<string, string>) =>
  updateContributor(world.event.slug, person.id, undefined, form({ reason: "Changed", ...values }));
const pay = (person: { id: string }, amount = "1,000") =>
  recordPayment(world.event.slug, person.id, crypto.randomUUID(), undefined, form({ amount }));
const guest = (values: Record<string, string>) => createGuest(world.event.slug, undefined, form(values));

const START = { contributors: ["Asha"], guests: ["Lea", "Musa"] };
const LEA_MOVED = { contributors: ["Asha", "Lea"], guests: ["Musa"] };

describe("guests become contributors, and back", () => {
  test("by a pledge typed in, and by removing it", async () => {
    expect(await pages()).toEqual(START);
    const lea = { name: "Lea", phone: "0712 000 001" };
    expect(await edit(world.lea, { ...lea, pledge: "5,000" })).toEqual({ status: "saved", movedTo: "contributors" });
    expect(await pages()).toEqual(LEA_MOVED);
    expect(await edit(world.lea, { ...lea, pledge: "6,000" })).toEqual({ status: "saved" });
    expect(await edit(world.lea, { ...lea, pledge: "" })).toEqual({ status: "saved", movedTo: "guests" });
    expect(await pages()).toEqual(START);
  });

  test("by a payment without a pledge, and by voiding the only one", async () => {
    expect(await pay(world.lea)).toEqual({ status: "saved", movedTo: "contributors" });
    expect(await pay(world.lea, "2,000")).toEqual({ status: "saved" });
    expect(await pages()).toEqual(LEA_MOVED);

    const payments = await prisma.payment.findMany();
    const undo = (id: string) => voidPayment(world.event.slug, id, undefined, form({ reason: "Wrong person" }));
    expect(await undo(payments[0].id)).toEqual({ status: "saved" });
    expect(await pages()).toEqual(LEA_MOVED);
    expect(await undo(payments[1].id)).toEqual({ status: "saved", movedTo: "guests" });
    expect(await pages()).toEqual(START);
  });

  test("removing the pledge of someone who paid keeps them", async () => {
    await pay(world.asha);
    expect(await edit(world.asha, { name: "Asha", phone: "0712 000 003", pledge: "" })).toEqual({ status: "saved" });
    expect(await pages()).toEqual(START);
  });

  test("by a pledge through any member's link with the same phone, keeping their name and collector", async () => {
    const code = generateLinkCode();
    await prisma.pledgeLink.create({ data: { eventId: world.event.id, userId: world.juma.id, code } });
    signOut();
    await submitPledge(code, undefined, form({ name: "Mama Lea", phone: "+255 712 000 001", amount: "7,000" }));
    expect(await pages()).toEqual(LEA_MOVED);
    expect(await prisma.contributor.findUnique({ where: { id: world.lea.id } })).toMatchObject({
      name: "Lea",
      pledgeAmount: 7_000,
      collectorId: world.neema.id,
    });
  });
});

describe("adding", () => {
  test("a guest needs a phone, and a pledge sent along is not used", async () => {
    expect(await guest({ name: "Zawadi", phone: "" })).toMatchObject({
      status: "error",
      fieldErrors: { phone: expect.stringContaining("connects them") },
      values: { name: "Zawadi" },
    });
    expect(await guest({ name: "Zawadi", phone: "0712 000 009", pledge: "5,000" })).toEqual({ status: "saved" });
    expect(await pages()).toEqual({ ...START, guests: ["Lea", "Musa", "Zawadi"] });
  });

  test.each(["", "0"])("a contributor needs a pledge: %j", async (pledge) => {
    const values = { name: "Zawadi", phone: "0712 000 009", pledge };
    expect(await createContributor(world.event.slug, undefined, form(values))).toMatchObject({
      status: "error",
      fieldErrors: { pledge: expect.stringContaining("Guests") },
      values,
    });
    expect(await pages()).toEqual(START);
  });

  test("a phone that is already there says on which page", async () => {
    expect(await guest({ name: "Again", phone: "0712 000 001" })).toMatchObject({
      fieldErrors: { phone: expect.stringContaining("list of guests") },
    });
    expect(await guest({ name: "Again", phone: "0712 000 003" })).toMatchObject({
      fieldErrors: { phone: expect.stringContaining("A contributor with this number") },
    });
  });

  test("nobody can be left without both a phone and a pledge, except those who already were", async () => {
    const refused = { status: "error", fieldErrors: { phone: expect.stringContaining("Enter a phone number, or") } };
    expect(await edit(world.lea, { name: "Lea" })).toMatchObject(refused);
    expect(await edit(world.asha, { name: "Asha" })).toMatchObject(refused);
    expect(await prisma.contributor.findUnique({ where: { id: world.lea.id } })).toEqual(world.lea);

    const old = await prisma.contributor.create({ data: { eventId: world.event.id, name: "Old" } });
    expect(await edit(old, { name: "Old Friend" })).toEqual({ status: "saved" });
  });

  test.each(["Secretary", "Member"])("a %s cannot, and doesn't see the page", async (role) => {
    await signInAs(await addMember(world.event, role));
    await expect(guest({ name: "Zawadi", phone: "0712 000 009" })).rejects.toThrow("Not allowed");
    await expect(importContributors(world.event.slug, "Zawadi\t0712000009")).rejects.toThrow("Not allowed");
    await expect(requirePeopleView(world.event.slug, "contributors")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(await pages()).toEqual(START);
  });

  test("the owner of another event cannot", async () => {
    await signInAs((await createEvent("Other")).owner);
    await expect(guest({ name: "Zawadi", phone: "0712 000 009" })).rejects.toThrow("Not a member");
  });
});

describe("importing", () => {
  const LIST = ["New Guest\t0712000004", "New Pledge\t0712000005\t5000", "Other Name\t0712000001\t9000", "Asha\t0712000003\t9000"].join("\n");

  test("puts everyone on the right page, and fills in a pledge only where there is none", async () => {
    const preview = await previewImport(world.event.slug, LIST);
    expect(preview).toMatchObject({
      rows: [{ result: "add", list: "guests" }, { result: "add", list: "contributors" }, { result: "fill", values: { name: "Lea" } }, { result: "skip" }],
    });
    expect(await pages()).toEqual(START);

    expect(await importContributors(world.event.slug, LIST)).toEqual({ added: 2, filled: 1, updated: 0, left: 1 });
    expect(await pages()).toEqual({ contributors: ["Asha", "Lea", "New Pledge"], guests: ["Musa", "New Guest"] });
    expect(await prisma.contributor.findUnique({ where: { id: world.lea.id } })).toMatchObject({
      name: "Lea",
      pledgeAmount: 9_000,
      collectorId: world.neema.id,
    });
    expect(await prisma.contributor.findUnique({ where: { id: world.asha.id } })).toEqual(world.asha);
    // Again changes nothing.
    expect(await importContributors(world.event.slug, LIST)).toEqual({ added: 0, filled: 0, updated: 0, left: 4 });
  });

  test("the first pledge for a phone counts when the list has it twice", async () => {
    const list = "Lea\t0712000001\t9000\nLea\t0712000001\t8000";
    expect(await importContributors(world.event.slug, list)).toEqual({ added: 0, filled: 1, updated: 0, left: 1 });
    expect(await prisma.contributor.findUnique({ where: { id: world.lea.id } })).toMatchObject({ pledgeAmount: 9_000 });
  });

  test("marks the payment that already covers the pledge filled in", async () => {
    await pay(world.lea, "9,000");
    await importContributors(world.event.slug, LIST);
    expect(await prisma.payment.findMany()).toMatchObject([{ completesPledge: true }]);
  });

  test("a collector fills in only their own people's, even when they see everyone", async () => {
    const list = "Lea\t0712000001\t9000\nMusa\t0712000002\t9000";
    await signInAs(world.neema);
    expect(await previewImport(world.event.slug, list)).toMatchObject({
      rows: [{ result: "fill" }, { result: "skip", reason: expect.stringContaining("not with your people") }],
    });
    await prisma.membership.updateMany({
      where: { userId: world.neema.id },
      data: { extraPermissions: SEES_EVERYONES },
    });
    expect(await importContributors(world.event.slug, list)).toEqual({ added: 0, filled: 1, updated: 0, left: 1 });
    expect(await prisma.contributor.findUnique({ where: { id: world.musa.id } })).toEqual(world.musa);
  });

  test("never touches the same phone in another event", async () => {
    const other = await createEvent("Other");
    const theirs = await prisma.contributor.create({
      data: { eventId: other.event.id, name: "Lea Elsewhere", phone: "+255712000001" },
    });
    await importContributors(world.event.slug, LIST);
    expect(await prisma.contributor.findUnique({ where: { id: theirs.id } })).toEqual(theirs);
  });
});

describe("the guests page", () => {
  async function pageFor(user: User, query: Record<string, string> = {}, list: PeopleList = "guests") {
    await signInAs(user);
    const { event, me, scope: visible } = await requirePeopleView(world.event.slug, "contributors");
    const columns = ["name"] as const;
    return readPeoplePage({ eventId: event.id, me, visible, list, path: "/guests", columns, query });
  }
  const names = (page: Awaited<ReturnType<typeof pageFor>>) => page.people.map((c) => c.name);

  test("shows a collector only their own, whatever the address asks for", async () => {
    const page = await pageFor(world.neema, { member: world.juma.id });
    expect(names(page)).toEqual(["Lea"]);
    expect(page).toMatchObject({ collectedBy: null, moveTo: undefined, isMine: true, total: 1 });
    // Nor can they change another member's.
    expect(await edit(world.musa, { name: "Changed", phone: "0712 000 002" })).toMatchObject({ status: "error" });
    await deleteContributor(world.event.slug, world.musa.id);
    expect(await prisma.contributor.findUnique({ where: { id: world.musa.id } })).toEqual(world.musa);
  });

  test("filters, sorts and searches for those who see everyone", async () => {
    const treasurer = await addOverseer(world.event);
    expect(names(await pageFor(treasurer, { sort: "-name" }))).toEqual(["Musa", "Lea"]);
    expect(names(await pageFor(treasurer, { member: world.juma.id }))).toEqual(["Musa"]);
    expect(names(await pageFor(treasurer, { q: "Asha" }))).toEqual([]);
    expect(names(await pageFor(treasurer, {}, "contributors"))).toEqual(["Asha"]);
  });
});

test("money totals are the same with and without guests, and only contributors are counted", async () => {
  await pay(world.asha, "20,000");
  const me = { userId: world.owner.id, isOwner: true, permissions: [] };
  const before = (await getDashboardFigures(world.event.id, me)).contributions!;
  expect(before).toMatchObject({ count: 1, guests: 2, totalPledged: 50_000, totalReceived: 20_000, totalOwed: 30_000 });
  expect(before.byMember!.reduce((sum, row) => sum + row.people, 0)).toBe(1);

  await prisma.contributor.deleteMany({ where: { pledgeAmount: 0 } });
  expect((await getDashboardFigures(world.event.id, me)).contributions).toEqual({ ...before, guests: 0 });
  expect((await listContributors(world.event.id, { collectorId: world.juma.id })).contributors).toEqual([]);
});

test("recording a payment finds guests too", async () => {
  const found = await searchPayers(world.event.slug, "0712 000");
  expect(JSON.stringify(found)).toMatch(/Lea/);
  expect(JSON.stringify(found)).toMatch(/Asha/);
});
