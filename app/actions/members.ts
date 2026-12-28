"use server";

import { revalidatePath } from "next/cache";
import { requireChoices, requireId, requireIds, requirePermission } from "@/lib/action-context";
import type { Prisma } from "@/lib/generated/prisma/client";
import { WITH_ROLES, rolePermissions } from "@/lib/member-roles";
import { canAssignRole, canChange, combinePermissions, lackedPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

type Refused = { error: string } | undefined;
type Access = Awaited<ReturnType<typeof requirePermission>>;

/**
 * Loads the member to change, or says why they can't be. Nobody changes their
 * own access, and the owner's never needs it. Until the transaction ends,
 * nobody else can change this member, so what was checked is what is saved.
 */
async function lockMember(tx: Prisma.TransactionClient, { session, event }: Access, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "id" = ${id} AND "eventId" = ${event.id} FOR UPDATE`;
  const member = await tx.membership.findFirst({
    where: { id, eventId: event.id, status: "ACTIVE" },
    include: WITH_ROLES,
  });
  if (!member) return { error: "This person is no longer a member." };
  if (member.userId === session.userId) throw new Error("Not allowed to change your own access");
  if (member.userId === event.ownerId) return { error: "The owner already has every permission." };
  return { member };
}

/**
 * Sets the roles a member has, or returns why not. They keep at least one.
 * Nobody can give or take away a role that allows more than they may do.
 */
export async function setMemberRoles(slug: string, membershipId: string, roleIds: string[]): Promise<Refused> {
  const access = await requirePermission(slug, "manage_member_roles", "change members' roles");
  const { event, me } = access;
  const id = requireId(membershipId, "member");
  const chosen = requireIds(roleIds, "role");

  const refused = await prisma.$transaction(async (tx): Promise<Refused> => {
    const found = await lockMember(tx, access, id);
    if (!found.member) return { error: found.error };
    // After the member was found, so it never hides that they are gone.
    if (chosen.length === 0) return { error: "Choose at least one role." };

    const before = found.member.roles.map(({ role }) => role.id);
    const added = chosen.filter((r) => !before.includes(r));
    const removed = before.filter((r) => !chosen.includes(r));
    const changed = [...added, ...removed];

    // Locked, so a role can't gain a permission between this check and the save.
    await tx.$queryRaw`SELECT 1 FROM "Role" WHERE "id" = ANY(${changed}) AND "eventId" = ${event.id} ORDER BY "id" FOR SHARE`;
    const roles = await tx.role.findMany({ where: { id: { in: changed }, eventId: event.id } });
    if (roles.length !== changed.length) return { error: "One of these roles no longer exists." };
    const tooMuch = roles.find((role) => !canAssignRole(me, role.permissions));
    if (tooMuch) {
      const lacked = lackedPermissions(me, tooMuch.permissions).join(", ");
      return { error: `You can't give or remove ${tooMuch.name}. It allows more than you may do: ${lacked}.` };
    }

    await tx.membershipRole.deleteMany({ where: { membershipId: id, roleId: { in: removed }, eventId: event.id } });
    await tx.membershipRole.createMany({
      data: added.map((roleId) => ({ membershipId: id, roleId, eventId: event.id })),
    });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/committee`);
}

/**
 * Sets the permissions a member has on top of their roles, or returns why not. Their
 * roles stay the same. Nobody can give or take away a permission they lack themselves.
 */
export async function setExtraPermissions(slug: string, membershipId: string, chosen: string[]): Promise<Refused> {
  const access = await requirePermission(slug, "give_extra_permissions", "give extra permissions");
  const id = requireId(membershipId, "member");
  const choices = requireChoices(chosen);

  const refused = await prisma.$transaction(async (tx): Promise<Refused> => {
    const found = await lockMember(tx, access, id);
    if (!found.member) return { error: found.error };

    const before = found.member.extraPermissions;
    const fromRoles = rolePermissions(found.member);
    // Permissions the roles cover aren't up for change here, so one given personally
    // before a role had it is kept.
    const after = [
      ...before.filter((p) => fromRoles.includes(p)),
      ...combinePermissions(choices).filter((p) => !fromRoles.includes(p)),
    ];
    if (!canChange(access.me, before, after)) {
      return { error: "You can only change permissions that you have yourself." };
    }
    await tx.membership.update({ where: { id, eventId: access.event.id }, data: { extraPermissions: after } });
  });
  if (refused) return refused;

  revalidatePath(`/e/${slug}/committee`);
}
