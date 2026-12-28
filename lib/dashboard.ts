import { contributionsByMember } from "@/lib/collectors";
import { visibleContributors, type ContributorScope } from "@/lib/contributor-access";
import { listContributors } from "@/lib/contributors";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/**
 * The figures on an event's dashboard. `contributions` covers only the people
 * this member may see. It is null, and never queried, if that is nobody. Its
 * `byMember`, what each member brought in, is only for those who see everyone.
 * `roleCount` is null for those who may not see roles.
 */
export async function getDashboardFigures(eventId: string, member: Parameters<typeof visibleContributors>[0]) {
  const scope = visibleContributors(member);
  const [memberCount, roleCount, contributions] = await Promise.all([
    prisma.membership.count({ where: { eventId, status: "ACTIVE" } }),
    can(member, "roles.view") ? prisma.role.count({ where: { eventId } }) : null,
    scope && contributionFigures(eventId, scope),
  ]);
  return { memberCount, roleCount, contributions };
}

async function contributionFigures(eventId: string, scope: ContributorScope) {
  if (scope !== "everyone") {
    const { contributors, ...totals } = await listContributors(eventId, scope);
    return { onlyOwn: true, count: contributors.length, ...totals, byMember: null };
  }
  // The table and the figures above it come from one list, so they can't disagree.
  const { rows, totals } = await contributionsByMember(eventId);
  const { people, ...amounts } = totals;
  return { onlyOwn: false, count: people, ...amounts, byMember: rows };
}
