import { prisma } from "@/lib/prisma";

/** What payments add up to. A voided payment counts for nothing. */
export function sumPaid(payments: { amount: number; voidedAt: Date | null }[]) {
  return payments.reduce((sum, p) => (p.voidedAt ? sum : sum + p.amount), 0);
}

/**
 * What someone still owes, and what they paid beyond their pledge. At most one
 * of the two is above zero.
 */
export function balanceOf(pledged: number, paid: number) {
  return { owed: Math.max(0, pledged - paid), extra: Math.max(0, paid - pledged) };
}

/**
 * One contributor of the event with their payments, latest day first, and what
 * those add up to. Null if they are not in this event. Callers must check
 * `contributions.view` before calling this.
 */
export async function getContributorWithPayments(eventId: string, contributorId: string) {
  const contributor = await prisma.contributor.findFirst({
    where: { id: contributorId, eventId },
    select: {
      id: true,
      name: true,
      phone: true,
      pledgeAmount: true,
      payments: {
        select: {
          id: true,
          amount: true,
          receivedOn: true,
          createdAt: true,
          method: true,
          reference: true,
          voidedAt: true,
          voidReason: true,
          voidedBy: { select: { name: true } },
          recordedBy: { select: { name: true } },
        },
        orderBy: [{ receivedOn: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      },
    },
  });
  if (!contributor) return null;

  const { payments, ...person } = contributor;
  const paid = sumPaid(payments);
  return { contributor: person, payments, paid, ...balanceOf(person.pledgeAmount, paid) };
}
