import { cacheLife, cacheTag } from "next/cache";
import { CONTRIBUTIONS_LIFE, contributionsTag } from "@/lib/contribution-cache";
import type { Prisma } from "@/lib/generated/prisma/client";
import { contributorsIn, type ContributorScope } from "@/lib/contributor-access";
import { contributorMatching } from "@/lib/contributors";
import type { ListParams } from "@/lib/list-params";
import { amountInputValue, formatAmount } from "@/lib/money";
import { balanceOf } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

/**
 * One page of the event's payments from contributors in scope, latest
 * first, each with the person and their pledge now. Voided payments are
 * included, marked by `voidedAt`. `matches` counts those found by the search and
 * `total` all in scope. A page past the end becomes the last one. Get the scope
 * from `visibleContributors`: whoever sees a contributor sees their payments.
 */
export async function pageOfPayments(
  eventId: string,
  scope: ContributorScope,
  { search, page, pageSize }: ListParams,
) {
  "use cache";
  cacheTag(contributionsTag(eventId));
  cacheLife(CONTRIBUTIONS_LIFE);
  const inScope: Prisma.PaymentWhereInput = { eventId, contributor: contributorsIn(eventId, scope) };
  const found = search ? { contributor: contributorMatching(search) } : {};
  const where = { AND: [inScope, found] };
  const [total, matches] = await Promise.all([
    prisma.payment.count({ where: inScope }),
    prisma.payment.count({ where }),
  ]);
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const payments = await prisma.payment.findMany({
    where,
    select: {
      id: true,
      amount: true,
      createdAt: true,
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
        },
      },
    },
    // The id keeps the pages from repeating or skipping one when two share a moment.
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (shown - 1) * pageSize,
    take: pageSize,
  });
  return { payments, total, matches, page: shown, pageCount };
}

/** Where a pledge stands, in words: "TZS 150,000 of 200,000 paid". */
export function pledgeStanding(pledged: number, paid: number): string {
  if (pledged === 0) return "No pledge";
  const { owed, extra } = balanceOf(pledged, paid);
  if (extra > 0) return `Paid in full, ${formatAmount(extra)} extra`;
  return owed > 0 ? `${formatAmount(paid)} of ${amountInputValue(pledged)} paid` : "Paid in full";
}
