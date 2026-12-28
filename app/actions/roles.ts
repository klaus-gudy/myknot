"use server";

import { revalidatePath } from "next/cache";
import { requireChoices, requireId, requirePermission } from "@/lib/action-context";
import { onlyWayToManage } from "@/lib/member-roles";
import { PERMISSIONS, PERMISSION_CHOICES, canChange, combinePermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/**
 * Sets what a role allows, for everyone who has it, or returns why not. Nobody
 * can add or remove a permission they lack themselves.
 */
export async function setRolePermissions(
  slug: string,
  roleId: string,
  chosen: string[],
): Promise<{ error: string } | undefined> {
  const { event, membership, me } = await requirePermission(slug, "roles.manage", "change roles");
  const id = requireId(roleId, "role");
  const choices = combinePermissions(requireChoices(chosen));

  const role = await prisma.role.findFirst({ where: { id, eventId: event.id } });
  if (!role) return { error: "This role no longer exists." };

  const before = role.permissions;
  // Permissions that aren't offered on screen stay as they are.
  const isOffered = (p: string) => PERMISSION_CHOICES.some((choice) => choice.permission === p);
  const after = PERMISSIONS.filter((p) => (isOffered(p) ? choices : before).includes(p));
  if (!canChange(me, before, after)) {
    return { error: "You can only change permissions that you have yourself." };
  }
  const losesManaging = before.includes("roles.manage") && !after.includes("roles.manage");
  if (losesManaging && !me.isOwner && onlyWayToManage(membership, id)) {
    return { error: "Only this role lets you manage permissions, so you would lock yourself out." };
  }

  // Only if nothing changed since it was read, so two people saving at once
  // can't slip past the checks above.
  const saved = await prisma.role.updateMany({
    where: { id, eventId: event.id, permissions: { equals: before } },
    data: { permissions: after },
  });
  if (saved.count === 0) return { error: "Someone else just changed this role. Close this and try again." };

  revalidatePath(`/e/${slug}/committee`);
}
