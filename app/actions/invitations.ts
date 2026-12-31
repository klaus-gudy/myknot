"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireId, requireMember, requirePermission } from "@/lib/action-context";
import { getSession, setActiveEvent } from "@/lib/auth/session";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { memberName } from "@/lib/collectors";
import { record } from "@/lib/history";
import { INVITE_TTL_MS, findInvitationByToken } from "@/lib/invitations";
import { can, canAssignRole } from "@/lib/permissions";
import { PHONE_ERROR, formatPhone, normalizePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

type InviteFormErrors = {
  status: "error";
  fieldErrors: { phone?: string; roleId?: string };
  phone: string;
  roleId: string;
};
/**
 * `phone` is the stored form, for links. `phoneText` is for showing. `replaced`
 * says who sent the invite whose link this one ended, if that was someone else.
 */
type InviteCreated = {
  status: "created";
  token: string;
  phone: string;
  phoneText: string;
  roleName: string;
  replaced?: string;
};
export type CreateInviteState = InviteFormErrors | InviteCreated | undefined;

const requireInviter = (slug: string) => requirePermission(slug, "invite_members", "invite members");

/**
 * Makes an invite link for a phone number. It replaces an open invite for the
 * same number, but someone else's only for those who may cancel everyone's.
 */
export async function createInvitation(
  slug: string,
  _state: CreateInviteState,
  formData: FormData,
): Promise<CreateInviteState> {
  const { session, event, me } = await requireInviter(slug);

  const rawPhone = String(formData.get("phone") ?? "");
  const roleId = String(formData.get("roleId") ?? "");
  const phone = normalizePhone(rawPhone);
  if (!phone) {
    return { status: "error", fieldErrors: { phone: PHONE_ERROR }, phone: rawPhone, roleId };
  }

  const role = await prisma.role.findFirst({ where: { id: roleId, eventId: event.id } });
  if (!role) return { status: "error", fieldErrors: { roleId: "Choose a role." }, phone: rawPhone, roleId };
  if (!canAssignRole(me, role.permissions)) {
    return {
      status: "error",
      fieldErrors: { roleId: "You can't give a role with more access than your own." },
      phone: rawPhone,
      roleId,
    };
  }

  const existingMember = await prisma.membership.findFirst({
    where: { eventId: event.id, status: "ACTIVE", user: { phone } },
    select: { id: true },
  });
  if (existingMember) {
    return { status: "error", fieldErrors: { phone: "This person is already a member." }, phone: rawPhone, roleId };
  }

  // Links can't be shown again (only their hash is stored), so inviting the
  // same number again replaces the old link.
  const token = generateToken();
  const pending = { eventId: event.id, phone, status: "PENDING" } as const;
  const { refused, replaced } = await prisma.$transaction(async (tx) => {
    // One invite at a time per event, so two people inviting the same number at once can't miss each other's.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
    const theirs = await tx.invitation.findFirst({
      where: { ...pending, invitedById: { not: session.userId }, expiresAt: { gt: new Date() } },
      select: { invitedBy: { select: { name: true } } },
    });
    if (theirs && !can(me, "cancel_all_invitations")) return { refused: true };

    await tx.invitation.updateMany({ where: pending, data: { status: "REVOKED" } });
    await tx.invitation.create({
      data: {
        eventId: event.id,
        phone,
        roleId: role.id,
        tokenHash: hashToken(token),
        invitedById: session.userId,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });
    await record(tx, { eventId: event.id, actorId: session.userId, kind: "member_invited", subject: role.name });
    return { replaced: theirs ? (theirs.invitedBy.name ?? "someone else") : undefined };
  });
  if (refused) {
    return {
      status: "error",
      fieldErrors: { phone: "Someone else already invited this number. Ask them or the owner to cancel that invite first." },
      phone: rawPhone,
      roleId,
    };
  }

  revalidatePath(`/e/${slug}/committee`);
  return { status: "created", token, phone, phoneText: formatPhone(phone), roleName: role.name, replaced };
}

/** Cancels an open invite: one's own, or anyone's with the permission for that. */
export async function revokeInvitation(slug: string, invitationId: string) {
  const { session, event, me } = await requireMember(slug);
  const all = can(me, "cancel_all_invitations");
  if (!all && !can(me, "invite_members")) throw new Error("Not allowed to cancel invites");
  const id = requireId(invitationId, "invite");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.invitation.updateMany({
      where: { id, eventId: event.id, status: "PENDING", ...(!all && { invitedById: session.userId }) },
      data: { status: "REVOKED" },
    });
    if (count === 0) return;
    const invite = await tx.invitation.findUniqueOrThrow({ where: { id }, select: { role: { select: { name: true } } } });
    const subject = invite.role?.name ?? "a member";
    await record(tx, { eventId: event.id, actorId: session.userId, kind: "invite_cancelled", subject });
  });
  revalidatePath(`/e/${slug}/committee`);
}

/**
 * Loads a still-valid invitation for the signed-in user. Until phone OTP
 * exists, the link is the proof of owning the number, and the account's phone
 * must match the invited one.
 */
async function requireInvitee(token: string) {
  const session = await getSession();
  if (!session) redirect(`/login?invite=${encodeURIComponent(token)}`);

  const invitation = await findInvitationByToken(token);
  if (!invitation || invitation.state !== "valid" || invitation.phone !== session.user.phone) {
    redirect(`/invite/${encodeURIComponent(token)}`);
  }
  return { session, invitation };
}

export async function acceptInvitation(token: string) {
  const { session, invitation } = await requireInvitee(token);
  if (!invitation.role) throw new Error("Event has no default role");
  const roleId = invitation.role.id;

  const joined = await prisma.$transaction(async (tx) => {
    // The role can't be deleted from here on. If it just was, the invite now
    // gives the default role, which its page shows before they accept.
    const role = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Role" WHERE "id" = ${roleId} FOR SHARE`;
    if (role.length === 0) return false;

    // Claim the invitation before joining, so two clicks can't both accept it.
    const claimed = await tx.invitation.updateMany({
      where: { id: invitation.id, status: "PENDING" },
      data: { status: "ACCEPTED", acceptedById: session.userId, acceptedAt: new Date() },
    });
    if (claimed.count !== 1) return false;

    const membership = await tx.membership.upsert({
      where: { eventId_userId: { eventId: invitation.eventId, userId: session.userId } },
      // Someone who left (or was suspended) and is invited back rejoins with only
      // the new role, and without permissions they were given before.
      update: { status: "ACTIVE", invitedById: invitation.invitedById, extraPermissions: [] },
      create: {
        eventId: invitation.eventId,
        userId: session.userId,
        invitedById: invitation.invitedById,
      },
    });
    await tx.membershipRole.deleteMany({ where: { membershipId: membership.id } });
    await tx.membershipRole.create({
      data: { membershipId: membership.id, roleId, eventId: invitation.eventId },
    });

    await tx.user.updateMany({
      where: { id: session.userId, phoneVerifiedAt: null },
      data: { phoneVerifiedAt: new Date() },
    });
    await record(tx, {
      eventId: invitation.eventId,
      actorId: session.userId,
      kind: "member_joined",
      subject: memberName(session.user),
      changes: [{ what: "Role", after: invitation.role?.name }],
    });
    return true;
  });
  // Revoked or used a moment ago: the invite page explains which.
  if (!joined) redirect(`/invite/${encodeURIComponent(token)}`);

  await setActiveEvent(session.id, invitation.eventId);
  redirect(`/e/${invitation.event.slug}`);
}

export async function declineInvitation(token: string) {
  const { invitation } = await requireInvitee(token);
  await prisma.invitation.updateMany({
    where: { id: invitation.id, status: "PENDING" },
    data: { status: "DECLINED" },
  });
  redirect(`/invite/${encodeURIComponent(token)}`);
}
