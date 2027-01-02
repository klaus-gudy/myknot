import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { WITH_ROLES, memberPermissions, roleNames, rolesOf } from "@/lib/member-roles";
import { permissionsWhenArchived } from "@/lib/event-status";
import { DEFAULT_ROLES, OWNER_ROLE_NAME, PERMISSIONS } from "@/lib/permissions";

function slugify(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  // A short random suffix keeps slugs unique without a lookup loop.
  return `${base || "event"}-${randomBytes(3).toString("hex")}`;
}

/**
 * Creates an event owned by the user, its default roles, and the owner's
 * membership, all in one transaction.
 */
export async function createEventWithOwner(ownerId: string, name: string) {
  return prisma.$transaction(async (tx) => {
    const event = await tx.event.create({
      data: {
        name,
        slug: slugify(name),
        ownerId,
        roles: {
          create: DEFAULT_ROLES.map((role) => ({
            name: role.name,
            permissions: role.permissions,
            isDefault: role.isDefault ?? false,
          })),
        },
      },
      include: { roles: true },
    });

    const ownerRole = event.roles.find((role) => role.name === OWNER_ROLE_NAME);
    if (!ownerRole) throw new Error(`Default role "${OWNER_ROLE_NAME}" is missing`);

    await tx.membership.create({
      data: { eventId: event.id, userId: ownerId, roles: { create: { roleId: ownerRole.id } } },
    });

    return event;
  });
}

/**
 * Loads an event by slug together with the user's membership in it. Returns
 * null unless the user is an active member, so callers cannot read events
 * they do not belong to. `me` is what they may do: check it with `can`, never
 * one role's own list, which leaves out their other roles and their extras. Nobody
 * may change anything in an archived event.
 */
export async function getEventForMember(slug: string, userId: string) {
  const event = await prisma.event.findUnique({
    where: { slug },
    include: {
      memberships: {
        where: { userId, status: "ACTIVE" },
        include: WITH_ROLES,
      },
    },
  });
  const membership = event?.memberships[0];
  if (!event || !membership) return null;

  const isOwner = event.ownerId === userId;
  const archived = event.status === "ARCHIVED";
  const permissions = memberPermissions(membership);
  return {
    event: {
      id: event.id,
      name: event.name,
      slug: event.slug,
      ownerId: event.ownerId,
      smsLimit: event.smsLimit,
      emailLimit: event.emailLimit,
      target: event.target,
      status: event.status,
      weddingDate: event.weddingDate,
      contributionDeadline: event.contributionDeadline,
      language: event.language,
    },
    membership,
    /** Names, for showing. */
    roleNames: roleNames(rolesOf(membership)),
    isOwner,
    // The owner passes every check, so in an archived event they count as someone who may see everything.
    me: archived
      ? { userId, isOwner: false, permissions: permissionsWhenArchived(isOwner ? PERMISSIONS : permissions) }
      : { userId, isOwner, permissions },
  };
}

/** The events the user is an active member of, most recently joined first. */
export async function listUserEvents(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: { userId, status: "ACTIVE" },
    include: { event: { select: { id: true, name: true, slug: true } }, ...WITH_ROLES },
    orderBy: { joinedAt: "desc" },
  });
  return memberships.map((m) => ({ ...m.event, roleNames: roleNames(rolesOf(m)) }));
}

/**
 * The event to open for someone who didn't ask for one: the last they opened,
 * or the one they joined most recently if they are no longer a member of that.
 */
export async function findEventToOpen(userId: string, activeEventId: string | null) {
  const events = await listUserEvents(userId);
  return events.find((event) => event.id === activeEventId) ?? events[0] ?? null;
}
