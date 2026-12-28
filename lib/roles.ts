import { memberName } from "@/lib/collectors";
import type { Prisma } from "@/lib/generated/prisma/client";
import { can, canAssignRole, compareRoles, lackedPermissions } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

const ACTIVE = { membership: { status: "ACTIVE" } } as const;
/** People who left keep a record of their role, which doesn't stop it from being deleted. */
const STILL_HERE = { membership: { status: { not: "LEFT" } } } as const;

const MAX_NAME = 40;

/** Tidies the name typed for a role, and says what is wrong with it. `others` are the event's other roles. */
export function checkRoleName(typed: string, others: string[]): { name: string; error?: string } {
  const name = typed.replace(/[\s\p{Cc}]+/gu, " ").trim();
  if (name.length < 2 || name.length > MAX_NAME) {
    return { name, error: `Give the role a name between 2 and ${MAX_NAME} characters.` };
  }
  // "cashier" beside "Cashier" would only confuse.
  const taken = others.find((other) => other.toLowerCase() === name.toLowerCase());
  return { name, error: taken && `There is already a role called ${taken}.` };
}

type Deletion = {
  /** Why the member can't delete the role. Left out if they can. */
  refused?: string;
  /** How many open invites give the role, and the name of the role they would give instead. */
  invites: number;
  invitesWillGive: string;
};

/** What deleting a role would do, and whether this member may. Null if the event has no such role. */
export async function checkDelete(
  db: Prisma.TransactionClient,
  member: Parameters<typeof can>[0],
  eventId: string,
  id: string,
): Promise<Deletion | null> {
  const role = await db.role.findFirst({
    where: { id, eventId },
    include: {
      _count: {
        select: {
          memberships: { where: STILL_HERE },
          invitations: { where: { status: "PENDING", expiresAt: { gt: new Date() } } },
        },
      },
    },
  });
  if (!role) return null;
  const fallback = await db.role.findFirstOrThrow({ where: { eventId, isDefault: true } });
  const { memberships: holders, invitations: invites } = role._count;

  function whyNot() {
    if (role!.isDefault) return "This is the default role, which new invitees get. An event always needs one.";
    if (holders > 0) {
      const who = holders === 1 ? "1 member still has" : `${holders} members still have`;
      return `${who} this role. Take it away from them on Committee first.`;
    }
    const lacked = lackedPermissions(member, role!.permissions);
    if (lacked.length > 0) return `This role allows more than you may do: ${lacked.join(", ")}.`;
    // Otherwise deleting a small role would be a way to give someone more than you have.
    if (invites > 0 && !canAssignRole(member, fallback.permissions)) {
      return `Open invites with this role would give ${fallback.name} instead, which allows more than you may do: ${lackedPermissions(member, fallback.permissions).join(", ")}.`;
    }
  }
  return { refused: whyNot(), invites, invitesWillGive: fallback.name };
}

/** The event's roles with how many members have each, most senior first. */
export async function listRoles(eventId: string) {
  const roles = await prisma.role.findMany({
    where: { eventId },
    select: {
      id: true,
      name: true,
      permissions: true,
      isDefault: true,
      _count: { select: { memberships: { where: ACTIVE } } },
    },
  });
  return roles.map(({ _count, ...role }) => ({ ...role, memberCount: _count.memberships })).sort(compareRoles);
}

/**
 * One role of the event with the members who have it, by name. Null if the event
 * has no such role. `members` is null, and a phone left out, for a viewer who
 * may not see them.
 */
export async function getRole(eventId: string, id: string, viewer: Parameters<typeof can>[0]) {
  const role = await prisma.role.findFirst({
    where: { id, eventId },
    select: {
      id: true,
      name: true,
      permissions: true,
      isDefault: true,
      memberships: {
        where: ACTIVE,
        select: { membership: { select: { id: true, user: { select: { name: true, phone: true } } } } },
      },
    },
  });
  if (!role) return null;
  const { memberships, ...rest } = role;
  const members = memberships
    .map(({ membership: { id, user } }) => ({ id, name: memberName(user), phone: can(viewer, "see_member_phones") ? formatPhone(user.phone) : null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ...rest, memberCount: members.length, members: can(viewer, "see_members") ? members : null };
}
