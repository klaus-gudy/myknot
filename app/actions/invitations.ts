"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession, setActiveEvent } from "@/lib/auth/session";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { getEventForMember } from "@/lib/events";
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
/** `phone` is the stored form, for links. `phoneText` is for showing. */
type InviteCreated = { status: "created"; token: string; phone: string; phoneText: string; roleName: string };
export type CreateInviteState = InviteFormErrors | InviteCreated | undefined;

/** Loads the signed-in user's membership in the event and checks they may invite. */
async function requireInviter(slug: string) {
  const session = await getSession();
  if (!session) redirect("/login");
  const access = await getEventForMember(slug, session.userId);
  if (!access) throw new Error("Not a member of this event");
  const me = { isOwner: access.isOwner, permissions: access.membership.role.permissions };
  if (!can(me, "members.invite")) throw new Error("Not allowed to invite members");
  return { session, ...access, me };
}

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
  await prisma.$transaction([
    prisma.invitation.updateMany({
      where: { eventId: event.id, phone, status: "PENDING" },
      data: { status: "REVOKED" },
    }),
    prisma.invitation.create({
      data: {
        eventId: event.id,
        phone,
        roleId: role.id,
        tokenHash: hashToken(token),
        invitedById: session.userId,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    }),
  ]);

  revalidatePath(`/e/${slug}/committee`);
  return { status: "created", token, phone, phoneText: formatPhone(phone), roleName: role.name };
}

export async function revokeInvitation(slug: string, invitationId: string) {
  const { event } = await requireInviter(slug);
  await prisma.invitation.updateMany({
    where: { id: invitationId, eventId: event.id, status: "PENDING" },
    data: { status: "REVOKED" },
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
    // Claim the invitation first, so two clicks can't both accept it.
    const claimed = await tx.invitation.updateMany({
      where: { id: invitation.id, status: "PENDING" },
      data: { status: "ACCEPTED", acceptedById: session.userId, acceptedAt: new Date() },
    });
    if (claimed.count !== 1) return false;

    await tx.membership.upsert({
      where: { eventId_userId: { eventId: invitation.eventId, userId: session.userId } },
      // Someone who left (or was suspended) and is invited back rejoins with the new role.
      update: { status: "ACTIVE", roleId, invitedById: invitation.invitedById },
      create: {
        eventId: invitation.eventId,
        userId: session.userId,
        roleId,
        invitedById: invitation.invitedById,
      },
    });

    await tx.user.updateMany({
      where: { id: session.userId, phoneVerifiedAt: null },
      data: { phoneVerifiedAt: new Date() },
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
