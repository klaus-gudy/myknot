import { cacheLife, cacheTag } from "next/cache";
import { CONTRIBUTIONS_LIFE, contributionsTag } from "@/lib/contribution-cache";
import type { Prisma } from "@/lib/generated/prisma/client";
import { contributorsIn, type ContributorScope } from "@/lib/contributor-access";
import { contributorMatching, nameMatching } from "@/lib/contributors";
import type { ListParams } from "@/lib/list-params";
import { compareNames, sortRows, type ListSort } from "@/lib/list-sort";
import { memberName } from "@/lib/collectors";
import { amountInputValue, formatAmount } from "@/lib/money";
import { balanceOf } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

export const PAYMENT_COLUMNS = ["name", "pledged", "received"] as const;
export type PaymentSort = ListSort<(typeof PAYMENT_COLUMNS)[number]>;

/** Latest first. The id keeps the pages from repeating or skipping one when two share a moment. */
const LATEST_FIRST = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.PaymentOrderByWithRelationInput[];

/** The ids of the payments found, in this order. Those that are equal stay latest first. */
async function sortedPaymentIds(where: Prisma.PaymentWhereInput, { by, descending }: PaymentSort) {
  const rows = await prisma.payment.findMany({
    where,
    select: { id: true, amount: true, contributor: { select: { name: true, pledgeAmount: true } } },
    orderBy: LATEST_FIRST,
  });
  const amount = (p: (typeof rows)[number]) => (by === "pledged" ? p.contributor.pledgeAmount : p.amount);
  return sortRows(
    rows,
    (a, b) => (by === "name" ? compareNames(a.contributor.name, b.contributor.name) : amount(a) - amount(b)),
    descending,
  ).map((p) => p.id);
}

/**
 * One page of the event's payments from contributors in scope, latest first or
 * in the order asked for, or only those one member recorded, each with the
 * person and their pledge now. Voided payments are included, marked by
 * `voidedAt`. `matches` counts those found by the search and `total` all in
 * scope. A page past the end becomes the last one. Get the scope from
 * `visiblePayments`. With `namesOnly`, for those who may not see these people as
 * contributors, nothing tells their phone or pledge: not the search or the order either.
 */
export async function pageOfPayments(
  eventId: string,
  scope: ContributorScope,
  { search, page, pageSize }: ListParams,
  {
    sort: asked = null,
    recordedById,
    namesOnly = false,
  }: { sort?: PaymentSort | null; recordedById?: string; namesOnly?: boolean } = {},
) {
  "use cache";
  cacheTag(contributionsTag(eventId));
  cacheLife(CONTRIBUTIONS_LIFE);
  const inScope: Prisma.PaymentWhereInput = {
    eventId,
    contributor: contributorsIn(eventId, scope),
    ...(recordedById && { recordedById }),
  };
  const sort = namesOnly && asked?.by === "pledged" ? null : asked;
  const found = search ? { contributor: (namesOnly ? nameMatching : contributorMatching)(search) } : {};
  const where = { AND: [inScope, found] };
  const [total, matches] = await Promise.all([
    prisma.payment.count({ where: inScope }),
    prisma.payment.count({ where }),
  ]);
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const skip = (shown - 1) * pageSize;
  const ids = sort && (await sortedPaymentIds(where, sort)).slice(skip, skip + pageSize);
  const payments = await prisma.payment.findMany({
    where: ids ? { ...where, id: { in: ids } } : where,
    select: {
      id: true,
      amount: true,
      completesPledge: true,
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
          collectorId: true,
        },
      },
    },
    orderBy: LATEST_FIRST,
    ...(!ids && { skip, take: pageSize }),
  });
  if (ids) payments.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return {
    payments: payments.map(({ contributor: { phone, pledgeAmount, ...person }, completesPledge, ...p }) => ({
      ...p,
      completesPledge: completesPledge && !namesOnly,
      contributor: { ...person, phone: namesOnly ? null : phone, pledgeAmount: namesOnly ? null : pledgeAmount },
    })),
    total,
    matches,
    page: shown,
    pageCount,
  };
}

/** Who recorded the payments of contributors in scope, by name. Get the scope from `visiblePayments`. */
export async function listRecorders(eventId: string, scope: ContributorScope) {
  "use cache";
  cacheTag(contributionsTag(eventId));
  cacheLife(CONTRIBUTIONS_LIFE);
  const users = await prisma.user.findMany({
    where: { paymentsRecorded: { some: { eventId, contributor: contributorsIn(eventId, scope) } } },
    select: { id: true, name: true, phone: true },
  });
  return users.map((u) => ({ userId: u.id, name: memberName(u) })).sort((a, b) => compareNames(a.name, b.name));
}

/** Where a pledge stands, in words: "TZS 150,000 of 200,000 paid". */
export function pledgeStanding(pledged: number, paid: number): string {
  if (pledged === 0) return "No pledge";
  const { owed, extra } = balanceOf(pledged, paid);
  if (extra > 0) return `Paid in full, ${formatAmount(extra)} extra`;
  return owed > 0 ? `${formatAmount(paid)} of ${amountInputValue(pledged)} paid` : "Paid in full";
}
