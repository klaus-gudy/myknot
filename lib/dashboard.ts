import { coverage, loadBudget } from "@/lib/budget";
import { contributionsByMember } from "@/lib/collectors";
import { visibleTotals, type ContributorScope } from "@/lib/contributor-access";
import { contributionsByGroup } from "@/lib/groups";
import { listContributors } from "@/lib/contributors";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/**
 * The figures on an event's dashboard. `contributions` covers only the people
 * whose totals this member may see. It is null, and never queried, if that is
 * nobody. Its `byMember` and `byGroup` have their own permissions.
 * `memberCount` and `roleCount` are null for those who may not see members or roles,
 * and `budget` for those who may not see its totals, or while it has no items.
 */
export async function getDashboardFigures(eventId: string, member: Parameters<typeof visibleTotals>[0]) {
  const scope = visibleTotals(member);
  const [memberCount, roleCount, figures, budget, byGroup] = await Promise.all([
    can(member, "see_members") ? prisma.membership.count({ where: { eventId, status: "ACTIVE" } }) : null,
    can(member, "view_roles") ? prisma.role.count({ where: { eventId } }) : null,
    scope && contributionFigures(eventId, scope, can(member, "see_member_totals")),
    can(member, "see_budget_totals") ? budgetFigures(eventId) : null,
    scope === "everyone" && can(member, "see_group_totals") ? contributionsByGroup(eventId) : null,
  ]);
  const contributions = figures && { ...figures, byGroup };
  // Money in hand tells what the whole event collected, so it takes seeing that too.
  const money =
    budget && contributions && !contributions.onlyOwn
      ? coverage({ ...budget, collected: contributions.totalReceived, owed: contributions.totalOwed })
      : null;
  return { memberCount, roleCount, contributions, budget: budget && { ...budget, money } };
}

/** Only the totals: the items have their own permission. */
async function budgetFigures(eventId: string) {
  const { items, planned, spent, left, over } = await loadBudget(eventId);
  if (items.length === 0) return null;
  return { count: items.length, overCount: items.filter((item) => item.over > 0).length, planned, spent, left, over };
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
