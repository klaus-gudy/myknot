import { listContributors } from "@/lib/contributors";
import { NO_GROUP } from "@/lib/contributor-views";
import { compareNames } from "@/lib/list-sort";
import { prisma } from "@/lib/prisma";

/** The event's groups by name, with how many people are in each. */
export async function listGroups(eventId: string) {
  const groups = await prisma.group.findMany({
    where: { eventId },
    select: { id: true, name: true, _count: { select: { people: true } } },
  });
  return groups.map(({ _count, ...group }) => ({ ...group, people: _count.people })).sort((a, b) => compareNames(a.name, b.name));
}

/**
 * What each group pledged and paid, most first, and those in none last. Null
 * without groups. Only for those with `see_group_totals`.
 */
export async function contributionsByGroup(eventId: string) {
  const [groups, { contributors }] = await Promise.all([listGroups(eventId), listContributors(eventId, "everyone")]);
  if (groups.length === 0) return null;
  const rowOf = (id: string, name: string, people: typeof contributors) => ({
    id,
    name,
    people: people.length,
    pledged: people.reduce((sum, c) => sum + c.pledgeAmount, 0),
    received: people.reduce((sum, c) => sum + c.paid, 0),
    owed: people.reduce((sum, c) => sum + c.owed, 0),
  });
  const rows = groups.map(({ id, name }) => rowOf(id, name, contributors.filter((c) => c.groupId === id)));
  const others = contributors.filter((c) => !groups.some((g) => g.id === c.groupId));
  return [...rows.sort((a, b) => b.pledged - a.pledged), ...(others.length > 0 ? [rowOf(NO_GROUP, "No group", others)] : [])];
}
