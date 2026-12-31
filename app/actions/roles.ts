"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireChoices, requireId, requirePermission } from "@/lib/action-context";
import type { Prisma } from "@/lib/generated/prisma/client";
import { differences, listChange, record } from "@/lib/history";
import { WITH_ROLES, onlyWayToManage } from "@/lib/member-roles";
import { PERMISSIONS, PERMISSION_LABELS, broughtBy, canChange, combinePermissions, offeredPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkDelete, checkRoleName } from "@/lib/roles";

const permissionNames = (permissions: string[]) => offeredPermissions(permissions).map((p) => PERMISSION_LABELS[p]);

type Refused = { error: string } | undefined;
export type RoleNameState = { status: "error"; error: string; name: string } | { status: "saved" } | undefined;

/** The names of the event's roles. Until the transaction ends, nobody else can add or rename one. */
async function lockRoleNames(tx: Prisma.TransactionClient, eventId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId} FOR NO KEY UPDATE`;
  return tx.role.findMany({ where: { eventId }, select: { id: true, name: true } });
}

/** Adds a role that allows no more than seeing the event, and opens its page. */
export async function createRole(slug: string, _state: RoleNameState, formData: FormData): Promise<RoleNameState> {
  const { session, event } = await requirePermission(slug, "create_roles", "create roles");
  const result = await prisma.$transaction(async (tx) => {
    const roles = await lockRoleNames(tx, event.id);
    const { name, error } = checkRoleName(String(formData.get("name") ?? ""), roles.map((r) => r.name));
    if (error) return { status: "error" as const, error, name };
    const role = await tx.role.create({ data: { eventId: event.id, name, permissions: ["view_event"] } });
    await record(tx, { eventId: event.id, actorId: session.userId, kind: "role_created", subject: name });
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
  const { session, event } = await requirePermission(slug, "rename_roles", "rename roles");
  const id = requireId(roleId, "role");
  const refused = await prisma.$transaction(async (tx) => {
    const roles = await lockRoleNames(tx, event.id);
    const others = roles.filter((r) => r.id !== id);
    const { name, error } = checkRoleName(String(formData.get("name") ?? ""), others.map((r) => r.name));
    if (error) return { status: "error" as const, error, name };
    const { count } = await tx.role.updateMany({ where: { id, eventId: event.id }, data: { name } });
    if (count === 0) return { status: "error" as const, error: "This role no longer exists.", name };
    const changes = differences([{ what: "Name", before: roles.find((r) => r.id === id)?.name, after: name }]);
    if (changes.length > 0) await record(tx, { eventId: event.id, actorId: session.userId, kind: "role_renamed", subject: name, changes });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles`);
  revalidatePath(`/e/${slug}/roles/${id}`);
  return { status: "saved" };
}

/**
 * Deletes a role nobody has, or returns why not. Invites waiting with it give
 * the default role instead.
 */
export async function deleteRole(slug: string, roleId: string): Promise<Refused> {
  const { session, event, me } = await requirePermission(slug, "delete_roles", "delete roles");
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
    const { name } = await tx.role.delete({ where: { id, eventId: event.id } });
    await record(tx, { eventId: event.id, actorId: session.userId, kind: "role_deleted", subject: name });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles`);
  redirect(`/e/${slug}/roles`);
}

/**
 * Changes what a role allows, for everyone who has it, or returns why not and
 * changes nothing. Nobody can add or remove a permission they lack themselves.
 * Takes only the changes, and locks the role while it is read and saved, so two
 * people changing it at once lose neither's.
 */
export async function changeRolePermissions(
  slug: string,
  roleId: string,
  changes: { added: string[]; removed: string[] },
): Promise<Refused> {
  const { session, event, membership, me } = await requirePermission(slug, "manage_permission", "change roles");
  const id = requireId(roleId, "role");
  const added = requireChoices(changes?.added);
  const removed = requireChoices(changes?.removed);
  if (added.some((p) => removed.includes(p))) throw new Error("Invalid permissions");

  const refused = await prisma.$transaction(async (tx): Promise<Refused> => {
    // Their own access too, so removing `manage_permission` from two of their roles at once can't lock them out.
    await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "id" = ${membership.id} AND "eventId" = ${event.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM "Role" WHERE "id" = ${id} AND "eventId" = ${event.id} FOR UPDATE`;
    const role = await tx.role.findFirst({ where: { id, eventId: event.id } });
    if (!role) return { error: "This role no longer exists." };

    const before = role.permissions;
    const wanted = combinePermissions([...before.filter((p) => !removed.some((r) => r === p)), ...added]);
    const after = PERMISSIONS.filter((p) => wanted.includes(p));
    if (!canChange(me, before, after)) {
      return { error: "You can only change permissions that you have yourself." };
    }
    // Another permission brought it back.
    const kept = removed.find((p) => after.includes(p));
    const parent = kept && broughtBy(after, kept);
    if (parent) {
      return { error: `"${PERMISSION_LABELS[kept]}" comes with "${PERMISSION_LABELS[parent]}". Remove that first.` };
    }
    if (before.includes("manage_permission") && removed.includes("manage_permission") && !me.isOwner) {
      const now = await tx.membership.findFirstOrThrow({ where: { id: membership.id, eventId: event.id }, include: WITH_ROLES });
      if (onlyWayToManage(now, id)) {
        return { error: "Only this role lets you manage permissions, so you would lock yourself out." };
      }
    }
    await tx.role.update({ where: { id, eventId: event.id }, data: { permissions: after } });
    const changes = listChange(permissionNames(before), permissionNames(after));
    if (changes.length > 0) await record(tx, { eventId: event.id, actorId: session.userId, kind: "role_changed", subject: role.name, changes });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/roles/${id}`);
}
