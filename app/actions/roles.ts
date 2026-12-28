"use server";

import { revalidatePath } from "next/cache";
import { requireChoices, requireId, requirePermission } from "@/lib/action-context";
import { onlyWayToManage } from "@/lib/member-roles";
import { PERMISSIONS, broughtBy, canChange, combinePermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

type Refused = { error: string } | undefined;

/** Lets everyone who has the role do one more thing, or returns why not. */
export async function addRolePermission(slug: string, roleId: string, permission: string): Promise<Refused> {
  return changeRole(slug, roleId, permission, (held) => combinePermissions(held, [permission]));
}

/** Takes one permission away from a role, for everyone who has it, or returns why not. */
export async function removeRolePermission(slug: string, roleId: string, permission: string): Promise<Refused> {
  return changeRole(slug, roleId, permission, (held) => held.filter((p) => p !== permission));
}

/**
 * Changes one permission of a role. Nobody can add or remove one they lack
 * themselves. The role is locked while it is read and saved, so two people
 * changing it at once lose neither change.
 */
async function changeRole(
  slug: string,
  roleId: string,
  permission: string,
  change: (held: string[]) => string[],
): Promise<Refused> {
  const { event, membership, me } = await requirePermission(slug, "roles.manage", "change roles");
  const id = requireId(roleId, "role");
  requireChoices([permission]);

  const refused = await prisma.$transaction(async (tx): Promise<Refused> => {
    await tx.$queryRaw`SELECT 1 FROM "Role" WHERE "id" = ${id} AND "eventId" = ${event.id} FOR UPDATE`;
    const role = await tx.role.findFirst({ where: { id, eventId: event.id } });
    if (!role) return { error: "This role no longer exists." };

    const before = role.permissions;
    const changed = change(before);
    const after = PERMISSIONS.filter((p) => changed.includes(p));
    if (!canChange(me, before, after)) {
      return { error: "You can only change permissions that you have yourself." };
    }
    const removes = before.includes(permission) && !after.some((p) => p === permission);
    const parent = broughtBy(before, permission);
    if (removes && parent) return { error: `This comes with "${parent}". Remove that first.` };
    if (removes && permission === "roles.manage" && !me.isOwner && onlyWayToManage(membership, id)) {
      return { error: "Only this role lets you manage permissions, so you would lock yourself out." };
    }
    await tx.role.update({ where: { id, eventId: event.id }, data: { permissions: after } });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles/${id}`);
}
