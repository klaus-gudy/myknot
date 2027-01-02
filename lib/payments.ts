import { cacheLife, cacheTag } from "next/cache";
import { CONTRIBUTIONS_LIFE, contributionsTag } from "@/lib/contribution-cache";
import {
  contributorsIn,
  covers,
  listOf,
  visiblePayments,
  visiblePeople,
  type ContributorScope,
  type PeopleScope,
} from "@/lib/contributor-access";
import { PLEDGE_HISTORY, describe, type Change } from "@/lib/history";
import { prisma } from "@/lib/prisma";

/** The pledge before and after something in the history, or null if it isn't about the pledge. */
export function pledgeIn(changes: unknown): { before: number; after: number } | null {
  const change = (changes as Change[]).find(({ what }) => what === "Pledge");
  return change ? { before: Number(change.before ?? 0), after: Number(change.after ?? 0) } : null;
}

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
 * add up to, and how their pledge came to be. Null if they are
 * not in this event, or outside the scope. Pages use `personFor`, which also checks
 * who may see the payments.
 */
export async function getContributorWithPayments(
  eventId: string,
  scope: ContributorScope | PeopleScope,
  contributorId: string,
) {
  "use cache";
  cacheTag(contributionsTag(eventId));
  cacheLife(CONTRIBUTIONS_LIFE);
  const contributor = await prisma.contributor.findFirst({
    where: { AND: [{ id: contributorId }, contributorsIn(eventId, scope)] },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      pledgeAmount: true,
      collectorId: true,
      createdAt: true,
      language: true,
      inactiveAt: true,
      group: { select: { name: true } },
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
      activities: PLEDGE_HISTORY,
    },
  });
  if (!contributor) return null;

  const { payments, activities, ...person } = contributor;
  // Someone added without a pledge has nothing to tell there yet.
  const told = activities.filter((a) => pledgeIn(a.changes));
  const pledgeHistory = told.map(describe);
  const pledges = told.map((a) => ({ at: a.createdAt, ...pledgeIn(a.changes)! }));
  const paid = sumPaid(payments);
  return { contributor: person, payments, pledgeHistory, pledges, paid, ...balanceOf(person.pledgeAmount, paid) };
}

/**
 * What this member may know of one person: null if they may not see them, and
 * `money` is null if they may not see what they paid.
 */
export async function personFor(me: Parameters<typeof visiblePeople>[0], eventId: string, contributorId: string) {
  const found = await getContributorWithPayments(eventId, visiblePeople(me), contributorId);
  if (!found) return null;
  const { contributor, pledgeHistory, pledges, ...money } = found;
  return {
    contributor,
    pledgeHistory,
    pledges,
    list: listOf({ pledgeAmount: contributor.pledgeAmount, paid: money.paid }),
    money: covers(visiblePayments(me), contributor) ? money : null,
  };
}

const MAX_REASON = 200;

/** What is wrong with the reason for voiding something or changing a pledge, or undefined if nothing is. */
export function reasonError(reason: string): string | undefined {
  if (reason.length >= 3 && reason.length <= MAX_REASON) return undefined;
  return `Enter a reason between 3 and ${MAX_REASON} characters.`;
}

/** How much of the event's goal an amount is, in whole percent. Can pass 100. Null without a goal. */
export function shareOfGoal(amount: number, goal: number | null) {
  return goal ? Math.floor((amount / goal) * 100) : null;
}
