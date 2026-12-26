import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/**
 * The figures on an event's dashboard. `contributions` is null, and never
 * queried, for members who may not see contributions.
 */
export async function getDashboardFigures(eventId: string, member: Parameters<typeof can>[0]) {
  const [memberCount, roleCount, contributions] = await Promise.all([
    prisma.membership.count({ where: { eventId, status: "ACTIVE" } }),
    prisma.role.count({ where: { eventId } }),
    can(member, "contributions.view") ? contributionFigures(eventId) : null,
  ]);
  return { memberCount, roleCount, contributions };
}

async function contributionFigures(eventId: string) {
  const { _count, _sum } = await prisma.contributor.aggregate({
    where: { eventId },
    _count: true,
    _sum: { pledgeAmount: true },
  });
  return { count: _count, totalPledged: _sum.pledgeAmount ?? 0 };
}
