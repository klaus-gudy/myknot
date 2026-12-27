import type { ContributorScope } from "@/lib/contributor-access";
import { NOT_ASSIGNED } from "@/lib/contributor-views";
import { listContributors } from "@/lib/contributors";
import { can, combinePermissions } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

export function memberName({ name, phone }: { name: string | null; phone: string }) {
  return name ?? formatPhone(phone);
}

/** The active members who may collect, by name: those a contributor can be assigned to. */
export async function listCollectors(eventId: string) {
  const members = await prisma.membership.findMany({
    where: { eventId, status: "ACTIVE" },
    select: {
      userId: true,
      extraPermissions: true,
      role: { select: { permissions: true } },
      user: { select: { name: true, phone: true } },
      event: { select: { ownerId: true } },
    },
  });
  return members
    .filter((m) =>
      can(
        {
          isOwner: m.event.ownerId === m.userId,
          permissions: combinePermissions(m.role.permissions, m.extraPermissions),
        },
        "contributions.collect",
      ),
    )
    .map((m) => ({ userId: m.userId, name: memberName(m.user) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What each member's people pledged and paid, and the event's totals. Only for
 * those who see everyone. Has a row for every member who may collect, for
 * anyone else who still has people, and for people not assigned.
 */
export async function contributionsByMember(eventId: string) {
  // The dashboard adds up the same list, so the two can't disagree.
  const [{ contributors, ...totals }, collectors] = await Promise.all([
    listContributors(eventId, "everyone"),
    listCollectors(eventId),
  ]);

  const newRow = (id: string, name: string, collects: boolean) => ({
    id,
    name,
    collects,
    people: 0,
    pledged: 0,
    received: 0,
    owed: 0,
  });
  const rows = new Map(collectors.map((m) => [m.userId, newRow(m.userId, m.name, true)]));
  const others = new Map<string, ReturnType<typeof newRow>>();
  for (const c of contributors) {
    const id = c.collectorId ?? NOT_ASSIGNED;
    let row = rows.get(id) ?? others.get(id);
    if (!row) others.set(id, (row = newRow(id, c.collector ? memberName(c.collector) : "Not assigned", false)));
    row.people += 1;
    row.pledged += c.pledgeAmount;
    row.received += c.paid;
    row.owed += c.owed;
  }
  // Most collected first. Those that need someone to act come last, together.
  const byPledged = (a: { pledged: number }, b: { pledged: number }) => b.pledged - a.pledged;
  return {
    rows: [...[...rows.values()].sort(byPledged), ...[...others.values()].sort(byPledged)],
    totals: { people: contributors.length, ...totals },
  };
}

/** The people of the member in the address, or those not assigned. Null if this event has no such member. */
export async function findCollector(
  eventId: string,
  member: string,
): Promise<{ title: string; scope: ContributorScope } | null> {
  if (member === NOT_ASSIGNED) return { title: "Not assigned", scope: { collectorId: null } };
  const user = await prisma.user.findFirst({
    where: { id: member, OR: [{ memberships: { some: { eventId } } }, { collectsFrom: { some: { eventId } } }] },
    select: { name: true, phone: true },
  });
  return user && { title: `Collected by ${memberName(user)}`, scope: { collectorId: member } };
}
