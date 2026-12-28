// What a role can allow, or a member can be given on top of their roles. The code
// and the database use these tags, and the database must only contain tags from
// this list. People see the name in PERMISSION_LABELS instead.
export const PERMISSIONS = [
  "view_event",
  "manage_event",
  "invite_members",
  "manage_member_roles",
  "view_roles",
  "manage_permission",
  "manage_tasks",
  "collect_contributions",
  "see_all_contributions",
  "handle_contribution",
  "manage_budget",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** What each is called on screen. It has to be clear by itself, as nothing else explains it. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  view_event: "See the event",
  manage_event: "Manage the event",
  invite_members: "Invite members",
  manage_member_roles: "Manage members' roles",
  view_roles: "See roles",
  manage_permission: "Manage permissions",
  manage_tasks: "Manage tasks",
  collect_contributions: "Collect from their own people",
  see_all_contributions: "See everyone's contributions",
  handle_contribution: "Handle contributions and money",
  manage_budget: "Manage the budget",
};

type DefaultRole = { name: string; permissions: Permission[]; isDefault?: boolean };

// Created for every new event. The owner can rename, edit or delete them later.
// Deleting or transferring the event is owner-only and is not a permission.
export const DEFAULT_ROLES: DefaultRole[] = [
  { name: "Chairperson", permissions: [...PERMISSIONS] },
  {
    name: "Secretary",
    permissions: ["view_event", "invite_members", "manage_member_roles", "manage_tasks"],
  },
  {
    name: "Treasurer",
    permissions: [
      "view_event",
      "collect_contributions",
      "see_all_contributions",
      "handle_contribution",
      "manage_budget",
    ],
  },
  { name: "Committee", permissions: ["view_event", "manage_tasks", "collect_contributions"] },
  { name: "Member", permissions: ["view_event"], isDefault: true },
];

// The role the owner gets in an event they create.
export const OWNER_ROLE_NAME = "Chairperson";

/** Having the first is no use without the second, so it always comes with it. */
const COMES_WITH: Partial<Record<Permission, Permission>> = {
  handle_contribution: "see_all_contributions",
  manage_permission: "view_roles",
};

/**
 * Permissions that do something today. Add one here when a feature starts
 * checking it. `keywords` are other words people may search for.
 */
export const PERMISSION_CHOICES: { permission: Permission; keywords?: string; comesWith?: Permission }[] = [
  { permission: "invite_members", keywords: "send links" },
  { permission: "manage_member_roles", keywords: "give change" },
  { permission: "collect_contributions", keywords: "pledge link share" },
  { permission: "see_all_contributions", keywords: "view all pledges paid" },
  {
    permission: "handle_contribution",
    keywords: "add edit contributors record void payments",
    comesWith: COMES_WITH.handle_contribution,
  },
  { permission: "view_roles", keywords: "view" },
  { permission: "manage_permission", keywords: "change roles", comesWith: COMES_WITH.manage_permission },
];

type MemberContext = { isOwner: boolean; permissions: string[] };

/** Everything these lists of permissions allow together. */
export function combinePermissions(...lists: string[][]): string[] {
  const all = new Set(lists.flat());
  for (const permission of [...all]) {
    const needed = COMES_WITH[permission as Permission];
    if (needed) all.add(needed);
  }
  return [...all];
}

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

/** What a role allows that the member may not do, as shown on screen. Includes permissions that are on no screen yet. */
export function lackedPermissions(member: MemberContext, rolePermissions: string[]): string[] {
  return withoutImplied(rolePermissions.filter((p) => !can(member, p as Permission))).map(
    (p) => PERMISSION_LABELS[p as Permission],
  );
}

// Default roles keep their seniority order; roles the owner adds follow, by name.
export function compareRoles(a: { name: string }, b: { name: string }): number {
  const rank = (name: string) => {
    const i = DEFAULT_ROLES.findIndex((role) => role.name === name);
    return i === -1 ? DEFAULT_ROLES.length : i;
  };
  return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
}

/** Whether the member holds every permission that differs, so may make this change. */
export function canChange(member: MemberContext, before: string[], after: string[]): boolean {
  const changed = [...before.filter((p) => !after.includes(p)), ...after.filter((p) => !before.includes(p))];
  return changed.every((p) => can(member, p as Permission));
}

/** Leaves out the permissions that come with another in the list, as they go without saying. */
function withoutImplied<T extends string>(permissions: T[]): T[] {
  return permissions.filter((p) => broughtBy(permissions, p) === undefined);
}

/** The permissions in a list that are offered on screen, with those that come with them. */
export function offeredPermissions(permissions: string[]): Permission[] {
  const all = combinePermissions(permissions);
  return PERMISSION_CHOICES.map((choice) => choice.permission).filter((p) => all.includes(p));
}

/** The permission in the list that this one comes with, if there is one. */
export function broughtBy(held: string[], permission: string): Permission | undefined {
  return PERMISSION_CHOICES.find((choice) => choice.comesWith === permission && held.includes(choice.permission))?.permission;
}

/** Whether every word searched for is in the permission's name, keywords or tag. */
export function searchPermission({ permission, keywords = "" }: (typeof PERMISSION_CHOICES)[number], query: string): boolean {
  const text = `${PERMISSION_LABELS[permission]} ${keywords} ${permission}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** The permissions a member has only because they were given to them personally. */
export function personalPermissions(fromRoles: string[], extraPermissions: string[]): Permission[] {
  return withoutImplied(offeredPermissions(extraPermissions).filter((p) => !fromRoles.includes(p)));
}
