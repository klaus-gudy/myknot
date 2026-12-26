import { prisma } from "@/lib/prisma";

/**
 * An event's contributors, newest first, with the total pledged. Callers must
 * check `contributions.view` before calling this.
 */
export async function listContributors(eventId: string) {
  const contributors = await prisma.contributor.findMany({
    where: { eventId },
    select: { id: true, name: true, phone: true, pledgeAmount: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const totalPledged = contributors.reduce((sum, c) => sum + c.pledgeAmount, 0);
  return { contributors, totalPledged };
}
