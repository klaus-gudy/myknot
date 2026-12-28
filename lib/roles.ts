import { memberName } from "@/lib/collectors";
import { compareRoles } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

const ACTIVE = { membership: { status: "ACTIVE" } } as const;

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
      memberships: {
        where: ACTIVE,
        select: { membership: { select: { id: true, user: { select: { name: true, phone: true } } } } },
      },
    },
  });
  if (!role) return null;
  const { memberships, ...rest } = role;
  const members = memberships
    .map(({ membership: { id, user } }) => ({ id, name: memberName(user), phone: formatPhone(user.phone) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ...rest, members };
}
