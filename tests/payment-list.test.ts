import { beforeEach, describe, expect, test } from "vitest";
import { voidPayment } from "@/app/actions/payments";
import { visibleNav } from "@/components/event/nav";
import { getDashboardFigures } from "@/lib/dashboard";
import { requireContributorView } from "@/lib/event-context";
import { getEventForMember } from "@/lib/events";
import { getContributorWithPayments } from "@/lib/payments";
import { pageOfPayments, pledgeStanding } from "@/lib/payment-list";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

type Paid = { amount: number; day: string; reference?: string; at?: string };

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
        create: paid.map(({ amount, day, reference, at }) => ({
          eventId: event.id,
          amount,
          reference,
          recordedById,
          receivedOn: new Date(day),
          createdAt: new Date(at ?? "2026-12-20T10:00:00Z"),
          method: "MOBILE_MONEY" as const,
          submissionId: crypto.randomUUID(),
        })),
      },
    },
  });
}

/** Two collectors side by side, someone not assigned, and another event with a payment of its own. */
async function sideBySide() {
  const { event, owner } = await createEvent();
  const treasurer = await addMember(event, "Treasurer");
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const asha = await addPerson(
    event,
    { name: "Asha Ali", phone: "+255712000001", pledgeAmount: 50_000, collectorId: neema.id },
    [
      { amount: 10_000, day: "2026-12-01", reference: "QX12ABC" },
      { amount: 15_000, day: "2026-12-10" },
    ],
    treasurer.id,
  );
  const baraka = await addPerson(
    event,
    { name: "Baraka Ali", phone: "+255713000002", pledgeAmount: 20_000, collectorId: juma.id },
    [{ amount: 25_000, day: "2026-12-05", reference: "QX99_ZZ" }],
  );
  const zawadi = await addPerson(event, { name: "Zawadi", pledgeAmount: 0 }, [{ amount: 7_000, day: "2026-12-03" }]);
  const other = await createEvent("Other");
  await addPerson(other.event, { name: "Asha Other", phone: "+255712000001", pledgeAmount: 0 }, [
    { amount: 99_000, day: "2026-12-11", reference: "QX12ABC" },
  ]);
  return { event, owner, treasurer, neema, juma, asha, baraka, zawadi, other };
}

let world: Awaited<ReturnType<typeof sideBySide>>;
beforeEach(async () => void (world = await sideBySide()));

/** What the Payments page shows this user. */
async function pageFor(user: { id: string }, search = "", page = 1, pageSize = 10) {
  await signInAs(user);
  const { event, scope } = await requireContributorView(world.event.slug);
  return pageOfPayments(event.id, scope, { search, page, pageSize });
}
const amounts = (found: { payments: { amount: number }[] }) => found.payments.map((p) => p.amount);

describe("the payments page", () => {
  test("shows a Treasurer every payment of this event, latest day first, with its details", async () => {
    const found = await pageFor(world.treasurer);
    expect(amounts(found)).toEqual([15_000, 25_000, 7_000, 10_000]);
    expect(found).toMatchObject({ total: 4, matches: 4, page: 1, pageCount: 1 });
    expect(found.payments[3]).toMatchObject({
      receivedOn: new Date("2026-12-01"),
      createdAt: new Date("2026-12-20T10:00:00Z"),
      method: "MOBILE_MONEY",
      reference: "QX12ABC",
      recordedBy: { name: "Treasurer" },
      contributor: { id: world.asha.id, name: "Asha Ali", paid: 25_000, pledgeAmount: 50_000 },
    });
  });

  test("pages through many payments of one day, showing each once, the last recorded first", async () => {
    const moments = ["2026-12-21T10:00:00Z", "2026-12-21T11:00:00Z"];
    await addPerson(
      world.event,
      { name: "Many", pledgeAmount: 0 },
      Array.from({ length: 21 }, (_, i) => ({ amount: 100 + i, day: "2026-12-15", at: moments[i % 2] })),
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
    ["qx12", [10_000]],
    ["QX", [25_000, 10_000]],
    // Typed as text, not as the database's wildcard for any letter.
    ["9_", [25_000]],
    ["%", []],
    ["nobody", []],
  ])("searching %j", async (search, expected) => {
    const found = await pageFor(world.treasurer, search);
    expect(amounts(found)).toEqual(expected);
    expect(found).toMatchObject({ matches: expected.length, total: 4 });
  });

  test("keeps a voided payment, with who and why, out of every paid amount", async () => {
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
      contributor: { paid: 10_000 },
    });
  });

  test("agrees with each person's own page and the dashboard", async () => {
    const { payments } = await pageFor(world.treasurer);
    const paid = new Map(payments.map((p) => [p.contributor.id, p.contributor.paid]));
    for (const [id, amount] of paid) {
      expect((await getContributorWithPayments(world.event.id, "everyone", id))?.paid).toBe(amount);
    }
    const access = await getEventForMember(world.event.slug, world.treasurer.id);
    const { contributions } = await getDashboardFigures(world.event.id, access!.me);
    expect(contributions?.totalReceived).toBe([...paid.values()].reduce((a, b) => a + b, 0));
  });
});

describe("who sees which payments", () => {
  test("a collector sees, searches and counts only their own people's", async () => {
    const found = await pageFor(world.neema);
    expect(amounts(found)).toEqual([15_000, 10_000]);
    expect(found).toMatchObject({ total: 2, matches: 2 });
    for (const search of ["ali", "QX", "qx99", "713000002", "Baraka", "Zawadi"]) {
      const { payments, total } = await pageFor(world.neema, search);
      expect(payments.every((p) => p.contributor.id === world.asha.id)).toBe(true);
      expect(total).toBe(2);
    }
    expect(await pageFor(world.neema, "qx99")).toMatchObject({ matches: 0 });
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

test.each([
  [200_000, 150_000, "TZS 150,000 of 200,000 paid"],
  [200_000, 0, "TZS 0 of 200,000 paid"],
  [200_000, 200_000, "Paid in full"],
  [200_000, 220_000, "Paid in full, TZS 20,000 extra"],
  [0, 5_000, "No pledge"],
])("a pledge of %i with %i paid", (pledged, paid, text) => {
  expect(pledgeStanding(pledged, paid)).toBe(text);
});
