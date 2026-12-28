import { cacheLife, cacheTag } from "next/cache";
import { CONTRIBUTIONS_LIFE, contributionsTag } from "@/lib/contribution-cache";
import { contributorsIn, type ContributorScope } from "@/lib/contributor-access";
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
 * How much of the pledges has arrived, in percent, or null without pledges.
 * Extra money is left out: it must not hide what others owe. Rounded down, so
 * 100 means nothing is owed.
 */
export function shareReceived(pledged: number, owed: number) {
  return pledged === 0 ? null : Math.floor(((pledged - owed) / pledged) * 100);
}

export type PledgeStatus = "Not paid" | "Partial" | "Paid" | "No pledge";

/** Where someone stands, in a word. Paid without a pledge, or more than it, is paid. */
export function pledgeStatus(pledged: number, paid: number): PledgeStatus {
  if (paid < pledged) return paid > 0 ? "Partial" : "Not paid";
  return paid > 0 ? "Paid" : "No pledge";
}

/**
 * One contributor of the event with their payments, latest first, what those
 * add up to, and the last pledges sent for them through a link. Null if they are
 * not in this event, or outside the scope from `visibleContributors`.
 */
export async function getContributorWithPayments(eventId: string, scope: ContributorScope, contributorId: string) {
  "use cache";
  cacheTag(contributionsTag(eventId));
  cacheLife(CONTRIBUTIONS_LIFE);
  const contributor = await prisma.contributor.findFirst({
    where: { ...contributorsIn(eventId, scope), id: contributorId },
    select: {
      id: true,
      name: true,
      phone: true,
      pledgeAmount: true,
      collectorId: true,
      collector: { select: { name: true, phone: true } },
      payments: {
        select: {
          id: true,
          amount: true,
          completesPledge: true,
          createdAt: true,
          voidedAt: true,
          voidReason: true,
          voidedBy: { select: { name: true } },
          recordedBy: { select: { name: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
      pledgeRequests: {
        select: { id: true, name: true, amount: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
      },
    },
  });
  if (!contributor) return null;

  const { payments, pledgeRequests, ...person } = contributor;
  const paid = sumPaid(payments);
  return { contributor: person, payments, pledgeRequests, paid, ...balanceOf(person.pledgeAmount, paid) };
}
