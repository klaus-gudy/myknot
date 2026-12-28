import { hashToken, isWellFormedToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/prisma";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InviteState = "valid" | "expired" | "revoked" | "accepted" | "declined";

/**
 * Looks up an invitation by its link token. Returns null for unknown or
 * malformed tokens. `state` folds expiry into the stored status.
 */
export async function findInvitationByToken(token: string) {
  if (!isWellFormedToken(token)) return null;

  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      event: { select: { id: true, name: true, slug: true } },
      role: { select: { id: true, name: true } },
      invitedBy: { select: { name: true } },
    },
  });
  if (!invitation) return null;

  // A null role means the event's default role, resolved at acceptance time.
  const role =
    invitation.role ??
    (await prisma.role.findFirst({
      where: { eventId: invitation.eventId, isDefault: true },
      select: { id: true, name: true },
    }));

  return { ...invitation, role, state: inviteState(invitation) };
}

function inviteState(invitation: { status: string; expiresAt: Date }): InviteState {
  switch (invitation.status) {
    case "ACCEPTED":
      return "accepted";
    case "DECLINED":
      return "declined";
    case "REVOKED":
      return "revoked";
    case "EXPIRED":
      return "expired";
    default:
      return invitation.expiresAt < new Date() ? "expired" : "valid";
  }
}

/** Open invitations of an event, newest first: all of them, or only those one member sent. */
export async function listPendingInvitations(eventId: string, invitedById?: string) {
  return prisma.invitation.findMany({
    where: { eventId, invitedById, status: "PENDING", expiresAt: { gt: new Date() } },
    include: { role: { select: { name: true } }, invitedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
}

/** Resolves an `?invite=` search param to a still-valid invitation, or null. */
export async function validInviteFromParam(value: string | string[] | undefined) {
  if (typeof value !== "string") return null;
  const invitation = await findInvitationByToken(value);
  return invitation?.state === "valid" ? { token: value, invitation } : null;
}

/** "+255712345678" → "•••• 678": enough for the owner to recognize, little for anyone else. */
export function maskPhone(phone: string): string {
  return `•••• ${phone.slice(-3)}`;
}
