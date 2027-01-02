import type { Prisma } from "@/lib/generated/prisma/client";
import { record } from "@/lib/history";
import { shareOfGoal } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

const SHARES = [100, 75, 50, 25];

/** The highest quarter of this goal that was collected: 0, 25, 50, 75 or 100. */
export async function reachedShare(db: Prisma.TransactionClient, eventId: string, goal: number | null) {
  const { _sum } = await db.payment.aggregate({ where: { eventId, voidedAt: null }, _sum: { amount: true } });
  const share = shareOfGoal(_sum.amount ?? 0, goal) ?? 0;
  return SHARES.find((step) => share >= step) ?? 0;
}

/**
 * Announces a quarter of the goal, once, when it is reached. Call it after a
 * payment is saved, so that of two at the same time the last one counts both.
 * It never fails the payment.
 */
export async function announceGoal(eventId: string) {
  try {
    await prisma.$transaction(async (tx) => {
      const { target, goalShare } = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      const reached = await reachedShare(tx, eventId, target);
      if (reached <= goalShare) return;
      // The goal as it was read: if someone is changing it, they decide what was reached.
      const { count } = await tx.event.updateMany({
        where: { id: eventId, target, goalShare: { lt: reached } },
        data: { goalShare: reached },
      });
      if (count > 0) await record(tx, { eventId, actorId: null, kind: "goal_reached", subject: `${reached}%` });
    });
  } catch (error) {
    console.error(`The share of the goal was not announced: ${(error as Error).name}`);
  }
}
