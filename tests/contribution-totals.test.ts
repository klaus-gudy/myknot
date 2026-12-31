import { expect, test } from "vitest";
import { listContributors } from "@/lib/contributors";
import { getDashboardFigures } from "@/lib/dashboard";
import { startOfWeek } from "@/lib/dates";
import { MAX_AMOUNT } from "@/lib/money";
import { shareOfGoal, shareReceived } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { createEvent } from "./helpers";

type Payment = { amount: number; voided?: boolean; createdAt?: Date };

/** A contributor who has already made these payments. */
function person(event: { id: string }, name: string, pledgeAmount: number, ...payments: Payment[]) {
  return prisma.contributor.create({
    data: {
      eventId: event.id,
      name,
      pledgeAmount,
      payments: {
        create: payments.map(({ amount, voided, createdAt }) => ({
          eventId: event.id,
          amount,
          createdAt,
          submissionId: crypto.randomUUID(),
          voidedAt: voided ? new Date() : null,
        })),
      },
    },
  });
}

const OWNER = { userId: "owner", isOwner: true, permissions: [] };


test("each person's balance and the event's totals leave out voided payments", async () => {
  const { event } = await createEvent();
  await person(event, "Partly paid", 50_000, { amount: 20_000 }, { amount: 5_000 }, { amount: 9_999, voided: true });
  await person(event, "Paid in full", 30_000, { amount: 30_000 });
  await person(event, "Not paid", 10_000);

  const { contributors, ...totals } = await listContributors(event.id, "everyone");
  expect(Object.fromEntries(contributors.map((c) => [c.name, [c.paid, c.owed, c.extra]]))).toEqual({
    "Partly paid": [25_000, 25_000, 0],
    "Paid in full": [30_000, 0, 0],
    "Not paid": [0, 10_000, 0],
  });
  expect(totals).toMatchObject({ totalPledged: 90_000, totalReceived: 55_000, totalOwed: 35_000 });
});

test("one person's extra does not lower what others still owe", async () => {
  const { event } = await createEvent();
  await person(event, "Generous", 10_000, { amount: 100_000 });
  await person(event, "No pledge", 0, { amount: 5_000 });
  await person(event, "Owes", 40_000);

  const { contributors, ...totals } = await listContributors(event.id, "everyone");
  expect(contributors.map((c) => [c.name, c.extra])).toEqual([
    ["Owes", 0],
    ["No pledge", 5_000],
    ["Generous", 90_000],
  ]);
  // Pledged minus received would be below zero and hide the 40,000.
  expect(totals).toMatchObject({ totalPledged: 50_000, totalReceived: 105_000, totalOwed: 40_000 });
});

test("the dashboard shows the same totals, without another event's money", async () => {
  const { event } = await createEvent("First");
  const other = await createEvent("Second");
  await person(event, "Asha", 50_000, { amount: 20_000 });
  await person(other.event, "Baraka", 999, { amount: 777 });

  expect((await getDashboardFigures(event.id, OWNER)).contributions).toEqual({
    onlyOwn: false,
    count: 1,
    guests: 0,
    totalPledged: 50_000,
    totalReceived: 20_000,
    totalOwed: 30_000,
    receivedThisWeek: 20_000,
    pledgedBy: 1,
    owedBy: 1,
    byMember: expect.any(Array),
    byGroup: null,
  });
});

test("received money adds up past the size of one stored amount", async () => {
  const { event } = await createEvent();
  await person(event, "Asha", 0, ...Array.from({ length: 5 }, () => ({ amount: MAX_AMOUNT })));
  expect((await listContributors(event.id, "everyone")).totalReceived).toBe(5 * MAX_AMOUNT);
});

test("counts who pledged, who still owes, and what came in this week", async () => {
  const { event } = await createEvent();
  const lastWeek = new Date(startOfWeek(new Date()).getTime() - 1);
  await person(event, "Partly paid", 50_000, { amount: 20_000, createdAt: lastWeek }, { amount: 5_000 });
  await person(event, "Paid in full", 30_000, { amount: 30_000 }, { amount: 9_999, voided: true });
  await person(event, "No pledge", 0, { amount: 1_000 });

  expect(await listContributors(event.id, "everyone")).toMatchObject({
    receivedThisWeek: 36_000,
    pledgedBy: 2,
    owedBy: 1,
  });
});

test("the share received ignores extra money and never rounds up to 100", () => {
  expect(shareReceived(0, 0)).toBeNull();
  expect(shareReceived(50_000, 40_000)).toBe(20);
  expect(shareReceived(1_000, 1)).toBe(99);
  expect(shareReceived(1_000, 0)).toBe(100);
});

test("the share of the goal can pass 100, and there is none without a goal", () => {
  expect(shareOfGoal(5_000, null)).toBeNull();
  expect(shareOfGoal(0, 10_000)).toBe(0);
  expect(shareOfGoal(9_999, 10_000)).toBe(99);
  expect(shareOfGoal(12_500, 10_000)).toBe(125);
});
