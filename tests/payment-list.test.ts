import { beforeEach, describe, expect, test } from "vitest";
import { recordPayment, searchPayers, voidPayment } from "@/app/actions/payments";
import { pageOfContributors } from "@/lib/contributors";
import { visibleNav } from "@/components/event/nav";
import { getDashboardFigures } from "@/lib/dashboard";
import { requirePeopleView } from "@/lib/event-context";
import { getEventForMember } from "@/lib/events";
import { getContributorWithPayments } from "@/lib/payments";
import { listRecorders, pageOfPayments, pledgeStanding, type PaymentSort } from "@/lib/payment-list";
import { prisma } from "@/lib/prisma";
import { SEES_EVERYONES, addOverseer, addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

type Paid = { amount: number; day: string };

async function addPerson(
  event: { id: string },
  person: { name: string; phone?: string; pledgeAmount: number; collectorId?: string },
  paid: Paid[],
  recordedById?: string,
) {
  return prisma.contributor.create({
    data: {
      ...person,
      eventId: event.id,
      payments: {
        create: paid.map(({ amount, day }) => ({
          eventId: event.id,
          amount,
          recordedById,
          createdAt: new Date(day),
          submissionId: crypto.randomUUID(),
        })),
      },
    },
  });
}

/** Two collectors side by side, someone not assigned, and another event with a payment of its own. */
async function sideBySide() {
  const { event, owner } = await createEvent();
  const treasurer = await addOverseer(event);
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const asha = await addPerson(
    event,
    { name: "Asha Ali", phone: "+255712000001", pledgeAmount: 50_000, collectorId: neema.id },
    [
      { amount: 10_000, day: "2026-12-01" },
      { amount: 15_000, day: "2026-12-10" },
    ],
    treasurer.id,
  );
  const baraka = await addPerson(
    event,
    { name: "Baraka Ali", phone: "+255713000002", pledgeAmount: 20_000, collectorId: juma.id },
    [{ amount: 25_000, day: "2026-12-05" }],
  );
  const zawadi = await addPerson(event, { name: "Zawadi", pledgeAmount: 0 }, [{ amount: 7_000, day: "2026-12-03" }]);
  const other = await createEvent("Other");
  await addPerson(other.event, { name: "Asha Other", phone: "+255712000001", pledgeAmount: 0 }, [
    { amount: 99_000, day: "2026-12-11" },
  ]);
  return { event, owner, treasurer, neema, juma, asha, baraka, zawadi, other };
}

let world: Awaited<ReturnType<typeof sideBySide>>;
beforeEach(async () => void (world = await sideBySide()));

/** What the Payments page shows this user. */
async function pageFor(user: { id: string }, search = "", page = 1, pageSize = 10) {
  await signInAs(user);
  const { event, scope } = await requirePeopleView(world.event.slug, "contributors");
  return pageOfPayments(event.id, scope, { search, page, pageSize });
}
const amounts = (found: { payments: { amount: number }[] }) => found.payments.map((p) => p.amount);

describe("the payments page", () => {
  test("shows a Treasurer every payment of this event, latest first, with its details", async () => {
    const found = await pageFor(world.treasurer);
    expect(amounts(found)).toEqual([15_000, 25_000, 7_000, 10_000]);
    expect(found).toMatchObject({ total: 4, matches: 4, page: 1, pageCount: 1 });
    expect(found.payments[3]).toMatchObject({
      createdAt: new Date("2026-12-01"),
      recordedBy: { name: "Treasurer" },
      contributor: { id: world.asha.id, name: "Asha Ali", phone: "+255712000001", pledgeAmount: 50_000 },
    });
  });

  test("pages through many payments of one moment, showing each once", async () => {
    const moments = ["2026-12-21T10:00:00Z", "2026-12-21T11:00:00Z"];
    await addPerson(
      world.event,
      { name: "Many", pledgeAmount: 0 },
      Array.from({ length: 21 }, (_, i) => ({ amount: 100 + i, day: moments[i % 2] })),
    );
    const pages = await Promise.all([1, 2, 3].map((page) => pageOfPayments(world.event.id, "everyone", { search: "", page, pageSize: 10 })));
    const all = pages.flatMap((p) => p.payments);
    expect(new Set(all.map((p) => p.id)).size).toBe(25);
    expect(all.slice(0, 10).every((p) => p.createdAt.toISOString().includes("T11"))).toBe(true);
    expect(await pageFor(world.treasurer, "", 99)).toMatchObject({ page: 3, pageCount: 3, payments: { length: 5 } });
  });

  test.each([
    ["ali", [15_000, 25_000, 10_000]],
    ["ali asha", [15_000, 10_000]],
    ["0712000001", [15_000, 10_000]],
    ["255712000001", [15_000, 10_000]],
    ["+255 712 000 001", [15_000, 10_000]],
    // Typed as text, not as the database's wildcard for any letter.
    ["_", []],
    ["%", []],
    ["nobody", []],
  ])("searching %j", async (search, expected) => {
    const found = await pageFor(world.treasurer, search);
    expect(amounts(found)).toEqual(expected);
    expect(found).toMatchObject({ matches: expected.length, total: 4 });
  });

  test("keeps a voided payment, with who and why, and stops counting it", async () => {
    await signInAs(world.treasurer);
    const payment = await prisma.payment.findFirstOrThrow({ where: { contributorId: world.asha.id, amount: 15_000 } });
    const form = new FormData();
    form.set("reason", "Typed twice");
    expect(await voidPayment(world.event.slug, payment.id, undefined, form)).toEqual({ status: "saved" });
    const { payments, total } = await pageFor(world.treasurer);
    expect(total).toBe(4);
    expect(payments[0]).toMatchObject({
      voidedAt: expect.any(Date),
      voidReason: "Typed twice",
      voidedBy: { name: "Treasurer" },
    });
    expect((await getContributorWithPayments(world.event.id, "everyone", world.asha.id))?.paid).toBe(10_000);
  });

  test("agrees with each person's own page and the dashboard", async () => {
    const { payments } = await pageFor(world.treasurer);
    const paid = new Map<string, number>();
    for (const { contributor, amount } of payments) paid.set(contributor.id, (paid.get(contributor.id) ?? 0) + amount);
    for (const [id, amount] of paid) {
      expect((await getContributorWithPayments(world.event.id, "everyone", id))?.paid).toBe(amount);
    }
    const access = await getEventForMember(world.event.slug, world.treasurer.id);
    const { contributions } = await getDashboardFigures(world.event.id, access!.me);
    expect(contributions?.totalReceived).toBe([...paid.values()].reduce((a, b) => a + b, 0));
  });
});

describe("sorting and filtering payments", () => {
  const ALL = { search: "", page: 1, pageSize: 10 };

  // Amounts tell the payments apart. Equal ones stay latest first: Asha's 15,000 before her 10,000.
  test.each([
    ["name", false, [15_000, 10_000, 25_000, 7_000]],
    ["name", true, [7_000, 25_000, 15_000, 10_000]],
    ["pledged", true, [15_000, 10_000, 25_000, 7_000]],
    ["pledged", false, [7_000, 25_000, 15_000, 10_000]],
    ["received", true, [25_000, 15_000, 10_000, 7_000]],
    ["received", false, [7_000, 10_000, 15_000, 25_000]],
  ] as const)("by %s, descending: %s", async (by, descending, expected) => {
    const sort: PaymentSort = { by, descending };
    expect(amounts(await pageOfPayments(world.event.id, "everyone", ALL, { sort }))).toEqual(expected);
    const second = await pageOfPayments(world.event.id, "everyone", { ...ALL, page: 2, pageSize: 3 }, { sort });
    expect(amounts(second)).toEqual(expected.slice(3));
  });

  test("shows what one member recorded, also with a search and an order", async () => {
    await addPerson(world.event, { name: "Chuma Ali", pledgeAmount: 0 }, [{ amount: 3_000, day: "2026-12-12" }], world.owner.id);
    const by = (recordedById: string, search = "") =>
      pageOfPayments(world.event.id, "everyone", { ...ALL, search }, { recordedById, sort: { by: "received", descending: false } });
    expect(amounts(await by(world.treasurer.id))).toEqual([10_000, 15_000]);
    expect(await by(world.owner.id, "ali")).toMatchObject({ total: 1, matches: 1, payments: [{ amount: 3_000 }] });
    expect(await by(world.other.owner.id)).toMatchObject({ total: 0 });
  });

  test("offers only those who recorded a payment the member can see", async () => {
    const names = async (eventId: string, scope: Parameters<typeof listRecorders>[1]) =>
      (await listRecorders(eventId, scope)).map((r) => r.name);
    expect(await names(world.event.id, "everyone")).toEqual(["Treasurer"]);
    expect(await names(world.event.id, { collectorId: world.neema.id })).toEqual(["Treasurer"]);
    expect(await names(world.event.id, { collectorId: world.juma.id })).toEqual([]);
    expect(await names(world.other.event.id, "everyone")).toEqual([]);
  });

  test("never reaches past the member's own people", async () => {
    const found = await pageOfPayments(world.event.id, { collectorId: world.juma.id }, ALL, { recordedById: world.treasurer.id });
    expect(found.total).toBe(0);
  });
});

describe("who sees which payments", () => {
  test("a collector sees, searches and counts only their own people's", async () => {
    const found = await pageFor(world.neema);
    expect(amounts(found)).toEqual([15_000, 10_000]);
    expect(found).toMatchObject({ total: 2, matches: 2 });
    for (const search of ["ali", "713000002", "Baraka", "Zawadi"]) {
      const { payments, total } = await pageFor(world.neema, search);
      expect(payments.every((p) => p.contributor.id === world.asha.id)).toBe(true);
      expect(total).toBe(2);
    }
    expect(await pageFor(world.neema, "Baraka")).toMatchObject({ matches: 0 });
    expect(amounts(await pageFor(world.juma))).toEqual([25_000]);
  });

  test("a payment follows its person when they move to another member", async () => {
    await prisma.contributor.update({ where: { id: world.asha.id }, data: { collectorId: world.juma.id } });
    expect((await pageFor(world.neema)).total).toBe(0);
    expect((await pageFor(world.juma)).total).toBe(3);
  });

  test("a collector cannot void, even for their own person", async () => {
    await signInAs(world.neema);
    const payment = await prisma.payment.findFirstOrThrow({ where: { contributorId: world.asha.id } });
    const form = new FormData();
    form.set("reason", "Not mine to void");
    await expect(voidPayment(world.event.slug, payment.id, undefined, form)).rejects.toThrow("Not allowed");
  });

  test.each(["Secretary", "Member"])("a %s has no page and no menu item", async (roleName) => {
    const user = await addMember(world.event, roleName);
    await expect(pageFor(user)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    const access = await getEventForMember(world.event.slug, user.id);
    expect(visibleNav(access!.me).map((item) => item.title)).toEqual(["Dashboard", "Committee"]);
  });

  test("another event's owner has no page, and sees only their own event's payments", async () => {
    await expect(pageFor(world.other.owner)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    const found = await pageOfPayments(world.other.event.id, "everyone", { search: "", page: 1, pageSize: 10 });
    expect(amounts(found)).toEqual([99_000]);
  });
});

describe("recording from the lists", () => {
  const find = (search: string) => searchPayers(world.event.slug, search);
  function pay(contributorId: string, submissionId = crypto.randomUUID() as string) {
    const form = new FormData();
    form.set("amount", "5,000");
    return recordPayment(world.event.slug, contributorId, submissionId, undefined, form);
  }

  test("a Treasurer finds a person with enough to tell them apart, records once, and every screen shows it", async () => {
    await signInAs(world.treasurer);
    const { people, matches } = await find("0712 000 001");
    expect(matches).toBe(1);
    expect(people).toEqual([
      { id: world.asha.id, name: "Asha Ali", phone: "0712 000 001", standing: "TZS 25,000 of 50,000 paid", owed: 25_000 },
    ]);
    // The same form twice, also at the same moment.
    await Promise.all([pay(people[0].id, "one-form"), pay(people[0].id, "one-form")]);

    expect((await find("asha")).people[0]).toMatchObject({ standing: "TZS 30,000 of 50,000 paid", owed: 20_000 });
    expect(amounts(await pageFor(world.treasurer, "asha"))).toEqual([5_000, 15_000, 10_000]);
    const own = await getContributorWithPayments(world.event.id, "everyone", world.asha.id);
    expect(own).toMatchObject({ paid: 30_000, owed: 20_000 });
  });

  test("what each person paid is the same on the contributors list, and adds up to the dashboard", async () => {
    await prisma.payment.updateMany({ where: { amount: 10_000 }, data: { voidedAt: new Date(), voidReason: "Wrong" } });
    const { contributors } = await pageOfContributors(world.event.id, "everyone", { search: "", page: 1, pageSize: 10 });
    expect(Object.fromEntries(contributors.map((c) => [c.name, c.paid]))).toEqual({
      "Asha Ali": 15_000,
      "Baraka Ali": 25_000,
      Zawadi: 7_000,
    });
    const access = await getEventForMember(world.event.slug, world.treasurer.id);
    expect((await getDashboardFigures(world.event.id, access!.me)).contributions?.totalReceived).toBe(47_000);
  });

  test("the search shows a few, counts all, and stays in this event", async () => {
    await prisma.contributor.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({ eventId: world.event.id, name: `Extra ${i}` })),
    });
    await signInAs(world.treasurer);
    expect(await find("  ")).toMatchObject({ matches: 13, people: { length: 8 } });
    expect(await find("Other")).toEqual({ people: [], matches: 0 });
    await expect(searchPayers(world.event.slug, { not: "text" } as unknown as string)).rejects.toThrow("Invalid search");
  });

  test("collectors, viewers and everyone else can neither search nor record", async () => {
    const viewer = await addMember(world.event, "Member");
    await prisma.membership.updateMany({ where: { userId: viewer.id }, data: { extraPermissions: SEES_EVERYONES } });
    for (const user of [world.neema, viewer, await addMember(world.event, "Secretary"), await addMember(world.event, "Member")]) {
      await signInAs(user);
      await expect(find("")).rejects.toThrow("Not allowed");
      await expect(pay(world.asha.id)).rejects.toThrow("Not allowed");
    }
    await signInAs(world.other.owner);
    await expect(find("")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(find(""))).toBe("/login");
    expect(await prisma.payment.count({ where: { eventId: world.event.id } })).toBe(4);
  });
});

test.each([
  [200_000, 150_000, "TZS 150,000 of 200,000 paid"],
  [200_000, 0, "TZS 0 of 200,000 paid"],
  [200_000, 200_000, "Paid in full"],
  [200_000, 220_000, "Paid in full, TZS 20,000 extra"],
  [0, 5_000, "No pledge"],
])("a pledge of %i with %i paid", (pledged, paid, text) => {
  expect(pledgeStanding(pledged, paid)).toBe(text);
});
