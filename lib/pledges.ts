import { randomBytes } from "node:crypto";
import { getEventForMember } from "@/lib/events";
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
  return {
    id: link.id,
    userId: link.userId,
    eventId: access.event.id,
    eventSlug: access.event.slug,
    eventName: access.event.name,
    memberName: link.user.name,
  };
}

/** The code of the member's working link in the event, or null. */
export async function findOwnLinkCode(eventId: string, userId: string) {
  const link = await prisma.pledgeLink.findFirst({ where: { eventId, userId, offAt: null }, select: { code: true } });
  return link?.code ?? null;
}
