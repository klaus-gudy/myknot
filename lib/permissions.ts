// Permission keys a role can hold, or a member can be given on top of their
// roles. The database must only contain keys from this list.
export const PERMISSIONS = [
  "event.view",
  "event.settings",
  "members.invite",
  "members.manage",
  "roles.view",
  "roles.manage",
  "tasks.manage",
  "contributions.collect",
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
    permissions: [
      "event.view",
      "contributions.collect",
      "contributions.view",
      "contributions.record",
      "budget.manage",
    ],
  },
  { name: "Committee", permissions: ["event.view", "tasks.manage", "contributions.collect"] },
  { name: "Member", permissions: ["event.view"], isDefault: true },
];

// The role the owner gets in an event they create.
export const OWNER_ROLE_NAME = "Chairperson";

/** Having the first is no use without the second, so it always comes with it. */
const COMES_WITH: Partial<Record<Permission, Permission>> = {
  "contributions.record": "contributions.view",
  "roles.manage": "roles.view",
};

/** Permissions that do something today, in plain words. Add one here when a feature starts checking it. */
export const PERMISSION_CHOICES: { permission: Permission; label: string; description: string; comesWith?: Permission }[] = [
  {
    permission: "members.invite",
    label: "Invite members",
    description: "Send invite links, and cancel ones not used yet.",
  },
  {
    permission: "members.manage",
    label: "Manage members' roles",
    description: "Give roles to members and take them away. Only roles that allow no more than they may do.",
  },
  {
    permission: "contributions.collect",
    label: "Collect from their own people",
    description: "Share a link to pledge on, add contributors of their own, and see what those pledged and paid. Not anyone else's.",
  },
  {
    permission: "contributions.view",
    label: "See everyone's contributions",
    description: "Every contributor, what they pledged and what they paid.",
  },
  {
    permission: "contributions.record",
    label: "Handle contributions and money",
    description: "Add and edit any contributor, and record or void payments.",
    comesWith: COMES_WITH["contributions.record"],
  },
  {
    permission: "roles.view",
    label: "See roles",
    description: "Open the Roles page: what each role allows, and who has it.",
  },
  {
    permission: "roles.manage",
    label: "Manage permissions",
    description: "Change what a role allows, or what one member may do. Never more than their own.",
    comesWith: COMES_WITH["roles.manage"],
  },
];

/** Permissions that aren't offered on screen, in plain words, for when one gets in the way. */
const NOT_OFFERED: Partial<Record<Permission, string>> = {
  "event.view": "See the event",
  "event.settings": "Change the event's settings",
  "tasks.manage": "Manage tasks",
  "budget.manage": "Manage the budget",
};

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

/** What a role allows that the member may not do, in plain words. */
export function lackedPermissions(member: MemberContext, rolePermissions: string[]): string[] {
  const lacked = rolePermissions.filter((p) => !can(member, p as Permission));
  return [...permissionLabels(lacked), ...lacked.flatMap((p) => NOT_OFFERED[p as Permission] ?? [])];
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

/** Permissions in plain words. */
export function permissionLabels(permissions: string[]): string[] {
  const held = PERMISSION_CHOICES.filter((choice) => permissions.includes(choice.permission));
  // One that comes with another goes without saying.
  return held.filter((choice) => !held.some((h) => h.comesWith === choice.permission)).map((choice) => choice.label);
}

/** The permissions in a list that are offered on screen, with those that come with them. */
export function offeredPermissions(permissions: string[]): string[] {
  const all = combinePermissions(permissions);
  return PERMISSION_CHOICES.map((choice) => choice.permission).filter((p) => all.includes(p));
}

/** The name of the permission in the list that this one comes with, if there is one. */
export function broughtBy(held: string[], permission: string): string | undefined {
  return PERMISSION_CHOICES.find((choice) => choice.comesWith === permission && held.includes(choice.permission))?.label;
}

/** Whether every word searched for is in the permission's name or description. */
export function searchPermission(choice: { label: string; description: string }, query: string): boolean {
  const text = `${choice.label} ${choice.description}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** The permissions a member has only because they were given to them personally, in plain words. */
export function extraPermissionLabels(fromRoles: string[], extraPermissions: string[]): string[] {
  return permissionLabels(extraPermissions.filter((p) => !fromRoles.includes(p)));
}
