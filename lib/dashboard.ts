import { contributionsByMember } from "@/lib/collectors";
import { visibleTotals, type ContributorScope } from "@/lib/contributor-access";
import { listContributors } from "@/lib/contributors";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/**
 * The figures on an event's dashboard. `contributions` covers only the people
 * whose totals this member may see. It is null, and never queried, if that is
 * nobody. Its `byMember`, what each member brought in, has its own permission.
 * `memberCount` and `roleCount` are null for those who may not see members or roles.
 */
export async function getDashboardFigures(eventId: string, member: Parameters<typeof visibleTotals>[0]) {
  const scope = visibleTotals(member);
  const [memberCount, roleCount, contributions] = await Promise.all([
    can(member, "see_members") ? prisma.membership.count({ where: { eventId, status: "ACTIVE" } }) : null,
    can(member, "view_roles") ? prisma.role.count({ where: { eventId } }) : null,
    scope && contributionFigures(eventId, scope, can(member, "see_member_totals")),
  ]);
  return { memberCount, roleCount, contributions };
}

async function contributionFigures(eventId: string, scope: ContributorScope, byMember: boolean) {
  if (scope !== "everyone" || !byMember) {
    const { contributors, ...totals } = await listContributors(eventId, scope);
    return { onlyOwn: scope !== "everyone", count: contributors.length, ...totals, byMember: null };
  }
  // The table and the figures above it come from one list, so they can't disagree.
  const { rows, totals } = await contributionsByMember(eventId);
  const { people, ...amounts } = totals;
  return { onlyOwn: false, count: people, ...amounts, byMember: rows };
}
