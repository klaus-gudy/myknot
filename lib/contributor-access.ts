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
