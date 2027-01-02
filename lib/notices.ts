import { contributorsIn, coversNobody, visiblePayments, visiblePeople, visibleTotals } from "@/lib/contributor-access";
import type { Prisma } from "@/lib/generated/prisma/client";
import { describeAll, type ActivityKind } from "@/lib/history";
import type { ListParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// Notices are the part of the history a member wants to hear about: pledges,
// payments and the goal. Nothing is kept for each member but until when they have
// seen them, so what they may see is checked every time.

type Member = Parameters<typeof visiblePeople>[0];

const kinds = (...names: ActivityKind[]) => ({ kind: { in: names } });

/** The database filter for what this member may be told, or null if that is nothing. */
function noticesFor(eventId: string, me: Member): Prisma.ActivityWhereInput | null {
  const people = visiblePeople(me);
  const payments = visiblePayments(me);
  const about: Prisma.ActivityWhereInput[] = [];
  if (!coversNobody(people)) {
    about.push({
      // Someone added as a guest hasn't pledged anything.
      ...kinds("person_added", "pledge_changed", "pledge_by_link"),
      changes: { array_contains: [{ what: "Pledge" }] },
      contributor: contributorsIn(eventId, people),
    });
  }
  if (payments) about.push({ ...kinds("payment_recorded", "payment_voided"), contributor: contributorsIn(eventId, payments) });
  if (visibleTotals(me) === "everyone") about.push(kinds("goal_reached"));
  if (can(me, "see_all_imports")) about.push(kinds("people_imported"));
  return about.length > 0 ? { eventId, OR: about } : null;
}

/** Leaves out what they did themselves. Something done without an account has no actor. */
const byOthers = (me: Member): Prisma.ActivityWhereInput => ({ OR: [{ actorId: null }, { actorId: { not: me.userId } }] });

const seenAt = async (eventId: string, me: Member) =>
  (await prisma.membership.findUniqueOrThrow({ where: { eventId_userId: { eventId, userId: me.userId } } })).noticesSeenAt;

/** How many notices are new to the member. Null for those who never get any. */
export async function countNewNotices(eventId: string, me: Member) {
  const mine = noticesFor(eventId, me);
  if (!mine) return null;
  return prisma.activity.count({ where: { AND: [mine, byOthers(me), { createdAt: { gt: await seenAt(eventId, me) } }] } });
}

/** One page of the member's notices, latest first, and since when they are new. */
export async function pageOfNotices(eventId: string, me: Member, { page, pageSize }: Pick<ListParams, "page" | "pageSize">) {
  const newSince = await seenAt(eventId, me);
  const mine = noticesFor(eventId, me);
  if (!mine) return { entries: [], matches: 0, page: 1, pageCount: 1, newSince };
  const where = { AND: [mine, byOthers(me)] };
  const matches = await prisma.activity.count({ where });
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const entries = await describeAll({ where, skip: (shown - 1) * pageSize, take: pageSize });
  return { entries, matches, page: shown, pageCount, newSince };
}

/** The last few, with what they did themselves. Null for those who may see none. */
export async function latestNotices(eventId: string, me: Member) {
  const where = noticesFor(eventId, me);
  return where && describeAll({ where, take: 5 });
}
