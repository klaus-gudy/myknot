import { revalidatePath } from "next/cache";
import { beforeEach, expect, test, vi } from "vitest";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { listContributors } from "@/lib/contributors";
import { getDashboardFigures } from "@/lib/dashboard";
import { MAX_AMOUNT } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { createEvent, signInAs } from "./helpers";

type Payment = { amount: number; voided?: boolean };

/** A contributor who has already made these payments. */
function person(event: { id: string }, name: string, pledgeAmount: number, ...payments: Payment[]) {
  return prisma.contributor.create({
    data: {
      eventId: event.id,
      name,
      pledgeAmount,
      payments: {
        create: payments.map(({ amount, voided }) => ({
          eventId: event.id,
          amount,
          receivedOn: new Date("2026-12-01"),
          method: "CASH" as const,
          submissionId: crypto.randomUUID(),
          voidedAt: voided ? new Date() : null,
        })),
      },
    },
  });
}

const OWNER = { userId: "owner", isOwner: true, permissions: [] };

beforeEach(() => void vi.mocked(revalidatePath).mockClear());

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
  expect(totals).toEqual({ totalPledged: 90_000, totalReceived: 55_000, totalOwed: 35_000 });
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
  expect(totals).toEqual({ totalPledged: 50_000, totalReceived: 105_000, totalOwed: 40_000 });
});

test("the dashboard shows the same totals, without another event's money", async () => {
  const { event } = await createEvent("First");
  const other = await createEvent("Second");
  await person(event, "Asha", 50_000, { amount: 20_000 });
  await person(other.event, "Baraka", 999, { amount: 777 });

  expect((await getDashboardFigures(event.id, OWNER)).contributions).toEqual({
    onlyOwn: false,
    count: 1,
    totalPledged: 50_000,
    totalReceived: 20_000,
    totalOwed: 30_000,
  });
});

test("received money adds up past the size of one stored amount", async () => {
  const { event } = await createEvent();
  await person(event, "Asha", 0, ...Array.from({ length: 5 }, () => ({ amount: MAX_AMOUNT })));
  expect((await listContributors(event.id, "everyone")).totalReceived).toBe(5 * MAX_AMOUNT);
});

test("recording and voiding refresh the contributor's page, both lists and the dashboard", async () => {
  const { event, owner } = await createEvent();
  const asha = await person(event, "Asha", 50_000);
  await signInAs(owner);
  const base = `/e/${event.slug}`;
  const pages = [base, `${base}/contributors`, `${base}/contributors/${asha.id}`, `${base}/payments`];
  const refreshed = () => vi.mocked(revalidatePath).mock.calls.map(([path]) => path).sort();

  const form = new FormData();
  for (const [key, value] of Object.entries({ amount: "20,000", receivedOn: "2026-12-01", method: "CASH" })) {
    form.set(key, value);
  }
  await recordPayment(event.slug, asha.id, "form-1", undefined, form);
  expect(refreshed()).toEqual(pages);

  vi.mocked(revalidatePath).mockClear();
  const { id } = await prisma.payment.findFirstOrThrow();
  form.set("reason", "Wrong person");
  await voidPayment(event.slug, id, undefined, form);
  expect(refreshed()).toEqual(pages);
});
