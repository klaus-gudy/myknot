import { memberName } from "@/lib/collectors";
import { can, compareRoles, lackedPermissions } from "@/lib/permissions";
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

/** Why the member can't delete this role, or undefined if they can. `holders` is how many people have it. */
export function whyNotDelete(
  member: Parameters<typeof can>[0],
  role: { isDefault: boolean; permissions: string[]; holders: number },
): string | undefined {
  if (role.isDefault) return "This is the default role, which new invitees get. An event always needs one.";
  if (role.holders > 0) {
    const who = role.holders === 1 ? "1 member still has" : `${role.holders} members still have`;
    return `${who} this role. Take it away from them on Committee first.`;
  }
  if (role.permissions.some((p) => !can(member, p as Parameters<typeof can>[1]))) {
    return `This role allows more than you may do: ${lackedPermissions(member, role.permissions).join(", ")}.`;
  }
}

export const countHolders = { select: { memberships: { where: STILL_HERE } } } as const;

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

/** One role of the event with the members who have it, by name. Null if the event has no such role. */
export async function getRole(eventId: string, id: string) {
  const role = await prisma.role.findFirst({
    where: { id, eventId },
    select: {
      id: true,
      name: true,
      permissions: true,
      isDefault: true,
      _count: countHolders,
      invitations: { where: { status: "PENDING", expiresAt: { gt: new Date() } }, select: { id: true } },
      memberships: {
        where: ACTIVE,
        select: { membership: { select: { id: true, user: { select: { name: true, phone: true } } } } },
      },
    },
  });
  if (!role) return null;
  const { memberships, invitations, _count, ...rest } = role;
  const members = memberships
    .map(({ membership: { id, user } }) => ({ id, name: memberName(user), phone: formatPhone(user.phone) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ...rest, members, holders: _count.memberships, invitesWaiting: invitations.length };
}
