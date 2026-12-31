import { randomBytes } from "node:crypto";
import { getEventForMember } from "@/lib/events";
import { takesPledges } from "@/lib/event-status";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// Pledge links: a member's own link, where their people pledge without an account.

/** A link that reaches this many pledges in an hour takes no more until some of them are older. */
export const MAX_PER_HOUR = 60;

export function generateLinkCode(): string {
  return randomBytes(12).toString("base64url");
}

/**
 * The link with this code, or null if it is unknown, turned off, or its member
 * left or may no longer collect. `open` is whether the event still takes pledges.
 * For the public page: `memberName` is null rather than their phone number if
 * they have no name.
 */
export async function findLink(code: unknown) {
  if (typeof code !== "string" || !/^[\w-]{16}$/.test(code)) return null;
  const link = await prisma.pledgeLink.findUnique({
    where: { code, offAt: null },
    select: { id: true, userId: true, event: { select: { slug: true, name: true, status: true } }, user: { select: { name: true } } },
  });
  if (!link) return null;
  // An archived event lets nobody share a link, so this is asked first.
  if (!takesPledges(link.event.status)) return { open: false as const, eventName: link.event.name };
  const access = await getEventForMember(link.event.slug, link.userId);
  if (!access || !can(access.me, "share_pledge_link")) return null;
  return {
    open: true as const,
    id: link.id,
    userId: link.userId,
    eventId: access.event.id,
    eventName: access.event.name,
    memberName: link.user.name,
  };
}

/** The link with this code, if someone can pledge through it right now. */
export async function findWorkingLink(code: unknown) {
  const link = await findLink(code);
  return link?.open ? link : null;
}

/** The code of the member's working link in the event, or null. */
export async function findOwnLinkCode(eventId: string, userId: string) {
  const link = await prisma.pledgeLink.findFirst({ where: { eventId, userId, offAt: null }, select: { code: true } });
  return link?.code ?? null;
}
