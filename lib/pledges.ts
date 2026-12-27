import { randomBytes } from "node:crypto";
import { memberName } from "@/lib/collectors";
import { contributorsIn, type ContributorScope } from "@/lib/contributor-access";
import { getEventForMember } from "@/lib/events";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// Pledge links, and the pledges people send through them. Those wait here, away
// from the contributors, until a member accepts them.

/** A link that reaches either stops taking pledges until some are handled, or an hour passes. */
export const MAX_WAITING = 200;
export const MAX_PER_HOUR = 60;

/** How many waiting pledges are shown at once, oldest first. Handling them brings up the next. */
const SHOWN_AT_ONCE = 20;

export function generateLinkCode(): string {
  return randomBytes(12).toString("base64url");
}

/**
 * The link with this code, or null if it is unknown, turned off, or its member
 * left or may no longer collect. For the public page: `memberName` is null
 * rather than their phone number if they have no name.
 */
export async function findWorkingLink(code: unknown) {
  if (typeof code !== "string" || !/^[\w-]{16}$/.test(code)) return null;
  const link = await prisma.pledgeLink.findUnique({
    where: { code, offAt: null },
    select: { id: true, userId: true, event: { select: { slug: true } }, user: { select: { name: true } } },
  });
  if (!link) return null;
  const access = await getEventForMember(link.event.slug, link.userId);
  if (!access || !can(access.me, "contributions.collect")) return null;
  return { id: link.id, eventId: access.event.id, eventName: access.event.name, memberName: link.user.name };
}

/** The code of the member's working link in the event, or null. */
export async function findOwnLinkCode(eventId: string, userId: string) {
  const link = await prisma.pledgeLink.findFirst({ where: { eventId, userId, offAt: null }, select: { code: true } });
  return link?.code ?? null;
}

/**
 * The database filter for pledges sent to the members in scope. Get the scope
 * from `editableContributors`: whoever may add a contributor may accept one.
 */
export function pledgesIn(eventId: string, scope: ContributorScope) {
  // Every pledge came through somebody's link, so "not assigned" matches none.
  return scope === "everyone" ? { eventId } : { eventId, link: { userId: scope.collectorId ?? "" } };
}

/**
 * Pledges waiting in `shown`, the part of the list being looked at. `editable`
 * is what the member may change: pledges outside it are left out.
 */
export async function listWaitingPledges(eventId: string, editable: ContributorScope, shown: ContributorScope) {
  const where = { AND: [pledgesIn(eventId, editable), pledgesIn(eventId, shown)], status: "WAITING" as const };
  const [total, requests] = await Promise.all([
    prisma.pledgeRequest.count({ where }),
    prisma.pledgeRequest.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: SHOWN_AT_ONCE,
      select: {
        id: true,
        name: true,
        phone: true,
        amount: true,
        createdAt: true,
        link: { select: { user: { select: { name: true, phone: true } } } },
      },
    }),
  ]);
  const phone = { in: requests.map((r) => r.phone) };
  const [known, taken] = await Promise.all([
    prisma.contributor.findMany({
      where: { ...contributorsIn(eventId, editable), phone },
      select: { phone: true, name: true, pledgeAmount: true },
    }),
    prisma.contributor.findMany({ where: { eventId, phone }, select: { phone: true } }),
  ]);
  return {
    total,
    pledges: requests.map(({ link, ...request }) => ({
      ...request,
      sentTo: memberName(link.user),
      /** The contributor with this phone, whose pledge accepting would change. */
      existing: known.find((c) => c.phone === request.phone) ?? null,
      /** The phone is in the event, but with someone this member can't change. */
      elsewhere: taken.some((c) => c.phone === request.phone) && !known.some((c) => c.phone === request.phone),
    })),
  };
}
