"use server";

import { revalidatePath } from "next/cache";
import { requireId, requirePermission } from "@/lib/action-context";
import { PERMISSION_CHOICES, can, combinePermissions, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/**
 * Sets the permissions a member has on top of their role, or returns why not. Their
 * role stays the same. Nobody can give or take away a permission they lack
 * themselves, or change their own.
 */
export async function setExtraPermissions(
  slug: string,
  membershipId: string,
  chosen: string[],
): Promise<{ error: string } | undefined> {
  const { session, event, me } = await requirePermission(slug, "roles.manage", "give extra permissions");
  const id = requireId(membershipId, "member");
  if (!Array.isArray(chosen) || !chosen.every((p) => PERMISSION_CHOICES.some((choice) => choice.permission === p))) {
    throw new Error("Invalid permissions");
  }

  const member = await prisma.membership.findFirst({
    where: { id, eventId: event.id, status: "ACTIVE" },
    include: { role: { select: { permissions: true } } },
  });
  if (!member) return { error: "This person is no longer a member." };
  if (member.userId === session.userId) throw new Error("Not allowed to change your own permissions");
  if (member.userId === event.ownerId) return { error: "The owner already has every permission." };

  const before = member.extraPermissions;
  const fromRole = combinePermissions(member.role.permissions);
  // Permissions the role covers aren't up for change here, so one given personally
  // before the role had it is kept.
  const after = [
    ...before.filter((p) => fromRole.includes(p)),
    ...combinePermissions(chosen).filter((p) => !fromRole.includes(p)),
  ];
  const changed = [...before.filter((p) => !after.includes(p)), ...after.filter((p) => !before.includes(p))];
  if (!changed.every((p) => can(me, p as Permission))) {
    return { error: "You can only change permissions that you have yourself." };
  }

  // Only if nothing changed since it was read, so two people saving at once
  // can't slip past the check above.
  const saved = await prisma.membership.updateMany({
    where: { id, eventId: event.id, status: "ACTIVE", roleId: member.roleId, extraPermissions: { equals: before } },
    data: { extraPermissions: after },
  });
  if (saved.count === 0) return { error: "Someone else just changed this member. Close this and try again." };

  revalidatePath(`/e/${slug}/committee`);
}
