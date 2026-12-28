"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireChoices, requireId, requirePermission } from "@/lib/action-context";
import type { Prisma } from "@/lib/generated/prisma/client";
import { WITH_ROLES, onlyWayToManage } from "@/lib/member-roles";
import { PERMISSIONS, broughtBy, canChange, combinePermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkDelete, checkRoleName } from "@/lib/roles";

type Refused = { error: string } | undefined;
export type RoleNameState = { status: "error"; error: string; name: string } | { status: "saved" } | undefined;

/** The names of the event's roles. Until the transaction ends, nobody else can add or rename one. */
async function lockRoleNames(tx: Prisma.TransactionClient, eventId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId} FOR NO KEY UPDATE`;
  return tx.role.findMany({ where: { eventId }, select: { id: true, name: true } });
}

/** Adds a role that allows no more than seeing the event, and opens its page. */
export async function createRole(slug: string, _state: RoleNameState, formData: FormData): Promise<RoleNameState> {
  const { event } = await requirePermission(slug, "manage_permission", "create roles");
  const result = await prisma.$transaction(async (tx) => {
    const roles = await lockRoleNames(tx, event.id);
    const { name, error } = checkRoleName(String(formData.get("name") ?? ""), roles.map((r) => r.name));
    if (error) return { status: "error" as const, error, name };
    const role = await tx.role.create({ data: { eventId: event.id, name, permissions: ["view_event"] } });
    return { status: "created" as const, id: role.id };
  });
  if (result.status === "error") return result;

  revalidatePath(`/e/${slug}/roles`);
  redirect(`/e/${slug}/roles/${result.id}`);
}

export async function renameRole(
  slug: string,
  roleId: string,
  _state: RoleNameState,
  formData: FormData,
): Promise<RoleNameState> {
  const { event } = await requirePermission(slug, "manage_permission", "rename roles");
  const id = requireId(roleId, "role");
  const refused = await prisma.$transaction(async (tx) => {
    const roles = await lockRoleNames(tx, event.id);
    const others = roles.filter((r) => r.id !== id);
    const { name, error } = checkRoleName(String(formData.get("name") ?? ""), others.map((r) => r.name));
    if (error) return { status: "error" as const, error, name };
    const { count } = await tx.role.updateMany({ where: { id, eventId: event.id }, data: { name } });
    if (count === 0) return { status: "error" as const, error: "This role no longer exists.", name };
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles/${id}`);
  return { status: "saved" };
}

/**
 * Deletes a role nobody has, or returns why not. Invites waiting with it give
 * the default role instead.
 */
export async function deleteRole(slug: string, roleId: string): Promise<Refused> {
  const { event, me } = await requirePermission(slug, "manage_permission", "delete roles");
  const id = requireId(roleId, "role");
  const refused = await prisma.$transaction(async (tx): Promise<Refused> => {
    // Locked, so nobody can get the role between this check and the delete. The
    // default role too, as open invites will give that one.
    await tx.$queryRaw`SELECT 1 FROM "Role" WHERE "eventId" = ${event.id} AND ("id" = ${id} OR "isDefault") ORDER BY "id" FOR UPDATE`;
    const deletion = await checkDelete(tx, me, event.id, id);
    if (!deletion) return { error: "This role no longer exists." };
    if (deletion.refused) return { error: deletion.refused };

    // What is left belongs to people who left. They get a new role if they are invited back.
    await tx.membershipRole.deleteMany({ where: { roleId: id, eventId: event.id } });
    await tx.role.delete({ where: { id, eventId: event.id } });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles`);
  redirect(`/e/${slug}/roles`);
}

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
  chosen: string,
  change: (held: string[]) => string[],
): Promise<Refused> {
  const { event, membership, me } = await requirePermission(slug, "manage_permission", "change roles");
  const id = requireId(roleId, "role");
  const [permission] = requireChoices([chosen]);

  const refused = await prisma.$transaction(async (tx): Promise<Refused> => {
    // Their own access too, so removing `manage_permission` from two of their roles at once can't lock them out.
    await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "id" = ${membership.id} AND "eventId" = ${event.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM "Role" WHERE "id" = ${id} AND "eventId" = ${event.id} FOR UPDATE`;
    const role = await tx.role.findFirst({ where: { id, eventId: event.id } });
    if (!role) return { error: "This role no longer exists." };

    const before = role.permissions;
    const changed = change(before);
    const after = PERMISSIONS.filter((p) => changed.includes(p));
    if (!canChange(me, before, after)) {
      return { error: "You can only change permissions that you have yourself." };
    }
    const removes = before.includes(permission) && !after.includes(permission);
    const parent = broughtBy(before, permission);
    if (removes && parent) return { error: `This comes with ${parent}. Remove that first.` };
    if (removes && permission === "manage_permission" && !me.isOwner) {
      const now = await tx.membership.findFirstOrThrow({ where: { id: membership.id, eventId: event.id }, include: WITH_ROLES });
      if (onlyWayToManage(now, id)) {
        return { error: "Only this role lets you manage permissions, so you would lock yourself out." };
      }
    }
    await tx.role.update({ where: { id, eventId: event.id }, data: { permissions: after } });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles/${id}`);
}
