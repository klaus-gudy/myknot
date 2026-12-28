import type { Prisma } from "@/lib/generated/prisma/client";
import { can } from "@/lib/permissions";

/** Which of an event's contributors something covers: all, one member's own people, or (null) those not assigned. */
export type ContributorScope = "everyone" | { collectorId: string | null };

type Member = Parameters<typeof can>[0] & { userId: string };

/** The contributors this member may see, or null for none. */
export function visibleContributors(me: Member): ContributorScope | null {
  if (can(me, "see_all_contributions")) return "everyone";
  return can(me, "collect_contributions") ? { collectorId: me.userId } : null;
}

/** The contributors this member may add, edit and delete, or null for none. */
export function editableContributors(me: Member): ContributorScope | null {
  if (can(me, "handle_contribution")) return "everyone";
  return can(me, "collect_contributions") ? { collectorId: me.userId } : null;
}

/** Whose person someone new becomes: the member who adds them, if they collect. Others can assign them later. */
export function collectorOfNew(me: Member): string | null {
  return can(me, "collect_contributions") ? me.userId : null;
}

/** The database filter for a scope. Every query for contributors starts from this. */
export function contributorsIn(eventId: string, scope: ContributorScope) {
  return scope === "everyone" ? { eventId } : { eventId, collectorId: scope.collectorId };
}

/**
 * The two pages people are on. Someone who pledged or paid is a contributor;
 * anyone else is a lead, still to be asked. Nobody is moved by hand: the pledge
 * and the payments decide, and only here.
 */
export type PeopleList = "contributors" | "leads";

const PLEDGED_OR_PAID: Prisma.ContributorWhereInput = {
  OR: [{ pledgeAmount: { gt: 0 } }, { payments: { some: { voidedAt: null } } }],
};

/** The database filter for one of the two pages. Use it together with `contributorsIn`. */
export function onList(list: PeopleList): Prisma.ContributorWhereInput {
  return list === "contributors" ? PLEDGED_OR_PAID : { NOT: PLEDGED_OR_PAID };
}

/** The same rule for someone already loaded. `paid` leaves out voided payments. */
export function listOf({ pledgeAmount, paid }: { pledgeAmount: number; paid: number }): PeopleList {
  return pledgeAmount > 0 || paid > 0 ? "contributors" : "leads";
}
