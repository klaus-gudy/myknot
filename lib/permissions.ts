// Permission keys a Role can hold. Role.permissions in the database must only
// contain keys from this list.
export const PERMISSIONS = [
  "event.view",
  "event.settings",
  "members.invite",
  "members.manage",
  "roles.manage",
  "tasks.manage",
  "contributions.view",
  "contributions.record",
  "budget.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

type DefaultRole = { name: string; permissions: Permission[]; isDefault?: boolean };

// Created for every new event. The owner can rename, edit or delete them later.
// Deleting or transferring the event is owner-only and is not a permission.
export const DEFAULT_ROLES: DefaultRole[] = [
  { name: "Chairperson", permissions: [...PERMISSIONS] },
  {
    name: "Secretary",
    permissions: ["event.view", "members.invite", "members.manage", "tasks.manage"],
  },
  {
    name: "Treasurer",
    permissions: ["event.view", "contributions.view", "contributions.record", "budget.manage"],
  },
  { name: "Committee", permissions: ["event.view", "tasks.manage", "contributions.view"] },
  { name: "Member", permissions: ["event.view"], isDefault: true },
];

// The role the owner gets in an event they create.
export const OWNER_ROLE_NAME = "Chairperson";

type MemberContext = { isOwner: boolean; permissions: string[] };

export function can(member: MemberContext, permission: Permission): boolean {
  return member.isOwner || member.permissions.includes(permission);
}

/**
 * Whether the member may give someone this role. Non-owners can only hand out
 * roles whose permissions they hold themselves, so an invite can never grant
 * more access than the inviter has.
 */
export function canAssignRole(member: MemberContext, rolePermissions: string[]): boolean {
  return member.isOwner || rolePermissions.every((p) => member.permissions.includes(p));
}

// Default roles keep their seniority order; roles the owner adds follow, by name.
export function compareRoles(a: { name: string }, b: { name: string }): number {
  const rank = (name: string) => {
    const i = DEFAULT_ROLES.findIndex((role) => role.name === name);
    return i === -1 ? DEFAULT_ROLES.length : i;
  };
  return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
}
