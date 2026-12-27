import { visibleContributors, type ContributorScope } from "@/lib/contributor-access";
import { listContributors } from "@/lib/contributors";
import { prisma } from "@/lib/prisma";

/**
 * The figures on an event's dashboard. `contributions` covers only the people
 * this member may see. It is null, and never queried, if that is nobody.
 */
export async function getDashboardFigures(eventId: string, member: Parameters<typeof visibleContributors>[0]) {
  const scope = visibleContributors(member);
  const [memberCount, roleCount, contributions] = await Promise.all([
    prisma.membership.count({ where: { eventId, status: "ACTIVE" } }),
    prisma.role.count({ where: { eventId } }),
    scope && contributionFigures(eventId, scope),
  ]);
  return { memberCount, roleCount, contributions };
}

async function contributionFigures(eventId: string, scope: ContributorScope) {
  // The same totals as the contributors page, so the two can't disagree.
  const { contributors, totalPledged, totalReceived, totalOwed } = await listContributors(eventId, scope);
  return { onlyOwn: scope !== "everyone", count: contributors.length, totalPledged, totalReceived, totalOwed };
}
