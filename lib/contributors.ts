import { balanceOf, sumPaid } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

/**
 * An event's contributors, newest first, with what each has paid and still
 * owes, and the event's totals. Callers must check `contributions.view` before
 * calling this.
 */
export async function listContributors(eventId: string) {
  const rows = await prisma.contributor.findMany({
    where: { eventId },
    select: {
      id: true,
      name: true,
      phone: true,
      pledgeAmount: true,
      payments: { select: { amount: true, voidedAt: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const contributors = rows.map(({ payments, ...person }) => {
    const paid = sumPaid(payments);
    return { ...person, paid, ...balanceOf(person.pledgeAmount, paid) };
  });

  const total = (amountOf: (c: (typeof contributors)[number]) => number) =>
    contributors.reduce((sum, c) => sum + amountOf(c), 0);
  return {
    contributors,
    totalPledged: total((c) => c.pledgeAmount),
    totalReceived: total((c) => c.paid),
    // Not pledged minus received: one person's extra must not hide what another owes.
    totalOwed: total((c) => c.owed),
  };
}
