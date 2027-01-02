import type { Prisma } from "@/lib/generated/prisma/client";
import { can, type Permission } from "@/lib/permissions";

/**
 * The two pages people are on. Someone who pledged or paid is a contributor;
 * anyone else is a guest, still to be asked. Nobody is moved by hand: the pledge
 * and the payments decide, and only here.
 */
export type PeopleList = "contributors" | "guests";

/** Which of an event's people something covers: all, one member's own people, or (null) those not assigned. */
export type ContributorScope = "everyone" | { collectorId: string | null };

/** A scope for each list, or null for a list it doesn't cover at all. */
export type PeopleScope = Record<PeopleList, ContributorScope | null>;

type Member = Parameters<typeof can>[0] & { userId: string };

/** Everyone, only their own, or null, by which of two permissions the member has. */
function scopeOf(me: Member, all: Permission, own: Permission): ContributorScope | null {
  if (can(me, all)) return "everyone";
  return can(me, own) ? { collectorId: me.userId } : null;
}

// What a member may do with whom. Every page and action gets its scope from one
// of these, and every query uses it, so nobody reaches people outside it.

export const visiblePeople = (me: Member): PeopleScope => ({
  contributors: scopeOf(me, "see_all_contributors", "see_own_contributors"),
  guests: scopeOf(me, "see_all_guests", "see_own_guests"),
});

/** Whether the member sees all the event's people, on both lists. */
export const seesEveryone = (me: Member) => Object.values(visiblePeople(me)).every((scope) => scope === "everyone");

export const editablePeople = (me: Member): PeopleScope => ({
  contributors: scopeOf(me, "edit_all_contributors", "edit_own_contributors"),
  guests: scopeOf(me, "edit_all_guests", "edit_own_guests"),
});

export const deletablePeople = (me: Member): PeopleScope => ({
  contributors: scopeOf(me, "delete_all_contributors", "delete_own_contributors"),
  guests: scopeOf(me, "delete_all_guests", "delete_own_guests"),
});

/** Those the member may give to another member. There is no "own": it takes seeing everyone. */
export const movablePeople = (me: Member): PeopleScope => ({
  contributors: can(me, "move_contributors") ? "everyone" : null,
  guests: can(me, "move_guests") ? "everyone" : null,
});

/** Whose totals are on the member's dashboard. */
export const visibleTotals = (me: Member) => scopeOf(me, "see_all_totals", "see_own_totals");

/** Whose payments the member may see. */
export const visiblePayments = (me: Member) => scopeOf(me, "see_all_payments", "see_own_payments");

/** Whose payments the member may void. */
export const voidablePayments = (me: Member) => scopeOf(me, "void_all_payments", "void_own_payments");

/** Those the member may record a payment for: only people they can see, as they have to be chosen. */
export function payablePeople(me: Member): PeopleScope {
  const record = scopeOf(me, "record_all_payments", "record_own_payments");
  const visible = visiblePeople(me);
  const both = (seen: ContributorScope | null) => (record === "everyone" ? seen : seen && record);
  return { contributors: both(visible.contributors), guests: both(visible.guests) };
}

export const coversNobody = (people: PeopleScope) => !people.contributors && !people.guests;

/** Whether a scope covers this person. */
export function covers(scope: ContributorScope | null, person: { collectorId: string | null }): boolean {
  return scope === "everyone" || (scope !== null && scope.collectorId === person.collectorId);
}

/** Whether everyone in the second scope is also in the first. */
export function coversAll(scope: ContributorScope | null, other: ContributorScope): boolean {
  return scope === "everyone" || (other !== "everyone" && covers(scope, other));
}

/**
 * The database filter for a scope. Every query for contributors starts from this.
 * Combine it with other conditions through `AND`, as it can hold an `OR` itself.
 */
export function contributorsIn(eventId: string, scope: ContributorScope | PeopleScope): Prisma.ContributorWhereInput {
  if (scope === "everyone") return { eventId };
  if (!("guests" in scope)) return { eventId, collectorId: scope.collectorId };
  const lists = (["contributors", "guests"] as const).flatMap((list) => {
    const people = scope[list];
    return people ? [{ AND: [contributorsIn(eventId, people), onList(list)] }] : [];
  });
  // Without any list this matches nobody.
  return { eventId, OR: lists };
}

const PLEDGED_OR_PAID: Prisma.ContributorWhereInput = {
  OR: [{ pledgeAmount: { gt: 0 } }, { payments: { some: { voidedAt: null } } }],
};

/** The database filter for one of the two pages. Use it together with `contributorsIn`. */
export function onList(list: PeopleList): Prisma.ContributorWhereInput {
  return list === "contributors" ? PLEDGED_OR_PAID : { NOT: PLEDGED_OR_PAID };
}

/** The same rule for someone already loaded. `paid` leaves out voided payments. */
export function listOf({ pledgeAmount, paid }: { pledgeAmount: number; paid: number }): PeopleList {
  return pledgeAmount > 0 || paid > 0 ? "contributors" : "guests";
}
