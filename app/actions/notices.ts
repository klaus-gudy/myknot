"use server";

import { requireMember } from "@/lib/action-context";
import { prisma } from "@/lib/prisma";

/** Remembers that the member saw the notices up to this moment, in milliseconds. It never goes back. */
export async function noticesSeen(slug: string, until: number) {
  const { event, me } = await requireMember(slug);
  if (!Number.isInteger(until)) throw new Error("Invalid moment");
  const moment = new Date(Math.min(until, Date.now()));
  await prisma.membership.updateMany({
    where: { eventId: event.id, userId: me.userId, noticesSeenAt: { lt: moment } },
    data: { noticesSeenAt: moment },
  });
}
