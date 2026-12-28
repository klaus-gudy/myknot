import { can, combinePermissions, compareRoles, personalPermissions, type Permission } from "@/lib/permissions";

/** Loads a membership's roles. Use with `rolesOf` and `memberPermissions`. */
export const WITH_ROLES = {
  roles: { select: { role: { select: { id: true, name: true, permissions: true } } } },
};

type MemberRole = { id: string; name: string; permissions: string[] };
type WithRoles = { roles: { role: MemberRole }[] };
type WithAccess = WithRoles & { extraPermissions: string[] };

/** A member's roles, most senior first. */
export function rolesOf(membership: WithRoles): MemberRole[] {
  return membership.roles.map(({ role }) => role).sort(compareRoles);
}

/** What their roles allow together, without permissions given to them personally. */
export function rolePermissions(membership: WithRoles): string[] {
  return combinePermissions(...membership.roles.map(({ role }) => role.permissions));
}

/** Everything a member may do: what any of their roles allows, plus their own extras. */
export function memberPermissions(membership: WithAccess): string[] {
  return combinePermissions(rolePermissions(membership), membership.extraPermissions);
}

/** The extras of another member to show to `viewer`: none, unless they may see what roles allow too. */
export function visibleExtras(viewer: Parameters<typeof can>[0], membership: WithAccess): Permission[] {
  return can(viewer, "view_roles") ? personalPermissions(rolePermissions(membership), membership.extraPermissions) : [];
}

/** Whether this role is the only reason the member may manage permissions. */
export function onlyWayToManage(membership: WithAccess, roleId: string): boolean {
  const others = { ...membership, roles: membership.roles.filter(({ role }) => role.id !== roleId) };
  const manages = (m: WithAccess) => can({ isOwner: false, permissions: memberPermissions(m) }, "manage_permission");
  return manages(membership) && !manages(others);
}

/** "Secretary, Treasurer" */
export function roleNames(roles: { name: string }[]): string {
  return roles.map((role) => role.name).join(", ");
}
