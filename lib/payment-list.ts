import type { Prisma } from "@/lib/generated/prisma/client";
import { contributorsIn, type ContributorScope } from "@/lib/contributor-access";
import { contributorMatching, holds } from "@/lib/contributors";
import type { ListParams } from "@/lib/list-params";
import { amountInputValue, formatAmount } from "@/lib/money";
import { balanceOf, sumPaid } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

/**
 * One page of the event's payments from contributors in scope, latest day
 * first, each with where the person's pledge stands now. Voided payments are
 * included, marked by `voidedAt`. `matches` counts those found by the search and
 * `total` all in scope. A page past the end becomes the last one. Get the scope
 * from `visibleContributors`: whoever sees a contributor sees their payments.
 */
export async function pageOfPayments(
  eventId: string,
  scope: ContributorScope,
  { search, page, pageSize }: ListParams,
) {
  const inScope: Prisma.PaymentWhereInput = { eventId, contributor: contributorsIn(eventId, scope) };
  const found = search ? { OR: [{ contributor: contributorMatching(search) }, { reference: holds(search) }] } : {};
  const where = { AND: [inScope, found] };
  const [total, matches] = await Promise.all([
    prisma.payment.count({ where: inScope }),
    prisma.payment.count({ where }),
  ]);
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const rows = await prisma.payment.findMany({
    where,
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
      contributor: {
        select: {
          id: true,
          name: true,
          phone: true,
          pledgeAmount: true,
          collector: { select: { name: true, phone: true } },
          payments: { select: { amount: true, voidedAt: true } },
        },
      },
    },
    // Many share a day, so the rest keeps the pages from repeating or skipping one.
    orderBy: [{ receivedOn: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    skip: (shown - 1) * pageSize,
    take: pageSize,
  });
  const payments = rows.map(({ contributor: { payments, ...person }, ...payment }) => ({
    ...payment,
    contributor: { ...person, paid: sumPaid(payments) },
  }));
  return { payments, total, matches, page: shown, pageCount };
}

/** Where a pledge stands, in words: "TZS 150,000 of 200,000 paid". */
export function pledgeStanding(pledged: number, paid: number): string {
  if (pledged === 0) return "No pledge";
  const { owed, extra } = balanceOf(pledged, paid);
  if (extra > 0) return `Paid in full, ${formatAmount(extra)} extra`;
  return owed > 0 ? `${formatAmount(paid)} of ${amountInputValue(pledged)} paid` : "Paid in full";
}
