// What a role can allow, or a member can be given on top of their roles. The code
// and the database use these tags, and the database must only contain tags from
// this list. People see the name in PERMISSION_LABELS instead.
//
// Each module has its own. `own` covers the people a member collects from, with
// their payments and totals; `all` covers everyone's.
export const PERMISSIONS = [
  "view_event",
  "manage_event",
  "see_history",
  // Dashboard
  "see_own_totals",
  "see_all_totals",
  "see_member_totals",
  "see_group_totals",
  "see_budget_totals",
  "see_attention",
  "see_latest",
  // Guests
  "see_own_guests",
  "see_all_guests",
  "add_guests",
  "edit_own_guests",
  "edit_all_guests",
  "delete_own_guests",
  "delete_all_guests",
  "move_guests",
  "send_sms",
  "send_email",
  // Contributors
  "see_own_contributors",
  "see_all_contributors",
  "add_contributors",
  "edit_own_contributors",
  "edit_all_contributors",
  "delete_own_contributors",
  "delete_all_contributors",
  "move_contributors",
  "share_pledge_link",
  // Groups
  "manage_groups",
  // Payments
  "see_own_payments",
  "see_all_payments",
  "record_own_payments",
  "record_all_payments",
  "void_own_payments",
  "void_all_payments",
  // Budget
  "see_budget",
  "manage_budget",
  "record_spending",
  "void_spending",
  // Messages
  "see_templates",
  "edit_templates",
  "manage_message_rules",
  "see_own_messages",
  "see_all_messages",
  // Imports
  "import_people",
  "see_all_imports",
  // Reports
  "see_reports",
  "download_reports",
  // Committee
  "see_members",
  "see_member_phones",
  "manage_member_roles",
  "remove_members",
  // Invitations
  "invite_members",
  "see_all_invitations",
  "cancel_all_invitations",
  // Roles
  "view_roles",
  "create_roles",
  "rename_roles",
  "delete_roles",
  "manage_permission",
  "give_extra_permissions",
  // Not built yet
  "manage_tasks",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** What each is called on screen. It has to be clear by itself, as nothing else explains it. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  view_event: "See the event",
  manage_event: "Manage the event",
  see_history: "See the history of changes",
  see_own_totals: "See their own totals",
  see_all_totals: "See the event's totals",
  see_member_totals: "See totals by member",
  see_group_totals: "See totals by group",
  see_budget_totals: "See the budget's totals",
  see_attention: "See what needs attention",
  see_latest: "See the latest pledges, payments and messages",
  see_own_guests: "See their own guests",
  see_all_guests: "See everyone's guests",
  add_guests: "Add guests",
  edit_own_guests: "Edit their own guests",
  edit_all_guests: "Edit everyone's guests",
  delete_own_guests: "Delete their own guests",
  delete_all_guests: "Delete everyone's guests",
  move_guests: "Move guests to another member",
  send_sms: "Send SMS to their own people",
  send_email: "Send email to their own people",
  see_templates: "See message templates",
  edit_templates: "Edit message templates",
  manage_message_rules: "Choose which messages are automatic",
  see_own_messages: "See messages to their own people",
  see_all_messages: "See messages to everyone",
  see_own_contributors: "See their own contributors",
  see_all_contributors: "See everyone's contributors",
  add_contributors: "Add contributors",
  edit_own_contributors: "Edit their own contributors",
  edit_all_contributors: "Edit everyone's contributors",
  delete_own_contributors: "Delete their own contributors",
  delete_all_contributors: "Delete everyone's contributors",
  move_contributors: "Move contributors to another member",
  share_pledge_link: "Share their own pledge link",
  manage_groups: "Add, rename and delete groups",
  see_own_payments: "See their own people's payments",
  see_all_payments: "See everyone's payments",
  record_own_payments: "Record their own people's payments",
  record_all_payments: "Record everyone's payments",
  void_own_payments: "Void their own people's payments",
  void_all_payments: "Void everyone's payments",
  import_people: "Import people, and see their own imports",
  see_all_imports: "See everyone's imports",
  see_reports: "See reports",
  download_reports: "Download reports",
  see_members: "See the other members",
  see_member_phones: "See members' phone numbers",
  manage_member_roles: "Manage members' roles",
  remove_members: "Remove members",
  invite_members: "Invite members",
  see_all_invitations: "See everyone's invitations",
  cancel_all_invitations: "Cancel everyone's invitations",
  view_roles: "See roles",
  create_roles: "Create roles",
  rename_roles: "Rename roles",
  delete_roles: "Delete roles",
  manage_permission: "Change what roles allow",
  give_extra_permissions: "Give one person extra permissions",
  manage_tasks: "Manage tasks",
  see_budget: "See budget items and spending",
  manage_budget: "Change what is planned in the budget",
  record_spending: "Record spending",
  void_spending: "Void spending",
};

type DefaultRole = { name: string; permissions: Permission[]; isDefault?: boolean };

/** Working with people of their own, and nobody else's. */
const OWN_PEOPLE: Permission[] = [
  "see_own_totals",
  "see_own_guests",
  "add_guests",
  "edit_own_guests",
  "delete_own_guests",
  "see_own_contributors",
  "add_contributors",
  "edit_own_contributors",
  "delete_own_contributors",
  "share_pledge_link",
  "see_own_payments",
  "import_people",
];
const OWN_MONEY: Permission[] = ["record_own_payments", "void_own_payments"];
const BUDGET: Permission[] = ["see_budget_totals", "see_budget", "manage_budget", "record_spending", "void_spending"];

// Created for every new event. The owner can rename, edit or delete them later.
// Only the Treasurer sees other members' people and payments. Nobody but the
// owner sees others' totals, imports or invites, until the owner adds that. Deleting or transferring the event is
// owner-only and is not a permission.
export const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "Chairperson",
    permissions: [
      "view_event",
      "manage_event",
      ...OWN_PEOPLE,
      ...OWN_MONEY,
      "see_members",
      "manage_member_roles",
      "invite_members",
      "view_roles",
      "create_roles",
      "rename_roles",
      "delete_roles",
      "manage_permission",
      "give_extra_permissions",
      "manage_tasks",
      ...BUDGET,
    ],
  },
  {
    name: "Secretary",
    permissions: ["view_event", "see_members", "manage_member_roles", "invite_members", "manage_tasks"],
  },
  {
    name: "Treasurer",
    permissions: [
      "view_event",
      ...OWN_PEOPLE,
      ...OWN_MONEY,
      // The money comes to them, whoever collected it.
      "see_all_guests",
      "see_all_contributors",
      "see_all_payments",
      "record_all_payments",
      ...BUDGET,
    ],
  },
  { name: "Committee", permissions: ["view_event", ...OWN_PEOPLE, "manage_tasks"] },
  { name: "Member", permissions: ["view_event"], isDefault: true },
];

// The role the owner gets in an event they create.
export const OWNER_ROLE_NAME = "Chairperson";

/** Having the first is no use without the others, so they always come with it. */
const COMES_WITH: Partial<Record<Permission, Permission[]>> = {
  see_all_totals: ["see_own_totals"],
  see_member_totals: ["see_all_totals"],
  see_group_totals: ["see_all_totals"],
  // Each group shows how many people it has.
  manage_groups: ["see_all_guests", "see_all_contributors"],
  see_all_guests: ["see_own_guests"],
  add_guests: ["see_own_guests"],
  edit_own_guests: ["see_own_guests"],
  edit_all_guests: ["edit_own_guests", "see_all_guests"],
  delete_own_guests: ["see_own_guests"],
  delete_all_guests: ["delete_own_guests", "see_all_guests"],
  move_guests: ["see_all_guests"],
  send_sms: ["see_own_guests", "see_own_contributors"],
  send_email: ["see_own_guests", "see_own_contributors"],
  edit_templates: ["see_templates"],
  manage_message_rules: ["see_templates"],
  // Messages tell who pledged and paid what.
  see_own_messages: ["see_own_guests", "see_own_payments", "see_own_contributors"],
  see_all_messages: ["see_own_messages", "see_all_guests", "see_all_payments", "see_all_contributors"],
  see_all_contributors: ["see_own_contributors"],
  add_contributors: ["see_own_contributors"],
  edit_own_contributors: ["see_own_contributors"],
  edit_all_contributors: ["edit_own_contributors", "see_all_contributors"],
  delete_own_contributors: ["see_own_contributors"],
  delete_all_contributors: ["delete_own_contributors", "see_all_contributors"],
  move_contributors: ["see_all_contributors"],
  share_pledge_link: ["see_own_contributors"],
  see_all_payments: ["see_own_payments"],
  // Whom the money came from has to be chosen first.
  record_own_payments: ["see_own_payments", "see_own_contributors"],
  record_all_payments: ["record_own_payments", "see_all_payments", "see_all_contributors"],
  void_own_payments: ["see_own_payments"],
  void_all_payments: ["void_own_payments", "see_all_payments"],
  manage_budget: ["see_budget"],
  record_spending: ["see_budget"],
  void_spending: ["see_budget"],
  import_people: ["see_own_guests", "see_own_contributors"],
  download_reports: ["see_reports"],
  see_member_phones: ["see_members"],
  manage_member_roles: ["see_members"],
  remove_members: ["see_members"],
  // The history tells about all of these.
  see_history: ["see_all_guests", "see_all_contributors", "see_all_payments", "see_budget", "see_members", "view_roles", "see_templates"],
  cancel_all_invitations: ["see_all_invitations"],
  create_roles: ["view_roles"],
  rename_roles: ["view_roles"],
  delete_roles: ["view_roles"],
  manage_permission: ["view_roles"],
  give_extra_permissions: ["view_roles", "see_members"],
};

type Choice = { permission: Permission; module: string; keywords?: string };

const inModule = (module: string, choices: [Permission, string?][]): Choice[] =>
  choices.map(([permission, keywords]) => ({ permission, module, keywords }));

/**
 * Permissions that do something today, by module. Add one here when a feature
 * starts checking it. The second word list is what else people may search for.
 */
export const PERMISSION_CHOICES: Choice[] = [
  ...inModule("Event", [
    ["manage_event", "change wedding details goal dates follow-up reminders"],
    ["see_history", "view audit log who changed what"],
  ]),
  ...inModule("Dashboard", [
    ["see_own_totals", "view figures"],
    ["see_all_totals", "view everyone's figures"],
    ["see_member_totals", "view everyone's collections"],
    ["see_group_totals", "view family friends colleagues"],
    ["see_budget_totals", "view figures planned spent costs money in hand"],
    ["see_attention", "view overdue failed waiting alerts"],
    ["see_latest", "view recent activity"],
  ]),
  ...inModule("Guests", [
    ["see_own_guests", "view"],
    ["see_all_guests", "view"],
    ["add_guests"],
    ["edit_own_guests", "change pledge"],
    ["edit_all_guests", "change pledge"],
    ["delete_own_guests", "remove"],
    ["delete_all_guests", "remove"],
    ["move_guests", "assign collector"],
  ]),
  ...inModule("Contributors", [
    ["see_own_contributors", "view contributions pledges"],
    ["see_all_contributors", "view contributions pledges"],
    ["add_contributors", "contributions pledges"],
    ["edit_own_contributors", "change contributions pledges"],
    ["edit_all_contributors", "change contributions pledges"],
    ["delete_own_contributors", "remove"],
    ["delete_all_contributors", "remove"],
    ["move_contributors", "assign collector"],
    ["share_pledge_link", "send collect"],
  ]),
  ...inModule("Groups", [["manage_groups", "family friends colleagues create edit"]]),
  ...inModule("Payments", [
    ["see_own_payments", "view money paid"],
    ["see_all_payments", "view money paid"],
    ["record_own_payments", "add money"],
    ["record_all_payments", "add money"],
    ["void_own_payments", "cancel money"],
    ["void_all_payments", "cancel money"],
  ]),
  ...inModule("Budget", [
    ["see_budget", "view costs expenses money"],
    ["manage_budget", "add edit delete items costs plan"],
    ["record_spending", "add expenses costs money"],
    ["void_spending", "cancel expenses costs money"],
  ]),
  ...inModule("Messages", [
    ["send_sms", "remind reminders text guests contributors"],
    ["send_email", "remind reminders mail guests contributors"],
    ["see_own_messages", "view history sent"],
    ["see_all_messages", "view history sent"],
    ["see_templates", "view texts"],
    ["edit_templates", "change texts create"],
    ["manage_message_rules", "rules schedule reminders"],
  ]),
  ...inModule("Imports", [
    ["import_people", "lists contacts guests contributors"],
    ["see_all_imports", "view lists"],
  ]),
  ...inModule("Reports", [
    ["see_reports", "view lists summary print"],
    ["download_reports", "export excel csv file print pdf"],
  ]),
  ...inModule("Committee", [
    ["see_members", "view"],
    ["see_member_phones", "view"],
    ["manage_member_roles", "give change"],
    ["remove_members", "delete take away access"],
  ]),
  ...inModule("Invitations", [
    ["invite_members", "send links"],
    ["see_all_invitations", "view invites"],
    ["cancel_all_invitations", "revoke invites"],
  ]),
  ...inModule("Roles", [
    ["view_roles", "view"],
    ["create_roles", "add"],
    ["rename_roles", "change"],
    ["delete_roles", "remove"],
    ["manage_permission", "manage permissions"],
    ["give_extra_permissions", "manage member"],
  ]),
];

/** The same choices, one group for each module. */
export const PERMISSION_MODULES: { module: string; items: Choice[] }[] = [
  ...new Set(PERMISSION_CHOICES.map((choice) => choice.module)),
].map((module) => ({ module, items: PERMISSION_CHOICES.filter((choice) => choice.module === module) }));

type MemberContext = { isOwner: boolean; permissions: string[] };

/** Everything these lists of permissions allow together. */
export function combinePermissions(...lists: string[][]): string[] {
  // Grows while it is read, so what comes with something that came along counts too.
  const all = new Set(lists.flat());
  for (const permission of all) {
    for (const needed of COMES_WITH[permission as Permission] ?? []) all.add(needed);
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
  const names = withoutImplied(rolePermissions.filter((p) => !can(member, p as Permission))).map(
    (p) => PERMISSION_LABELS[p as Permission],
  );
  // Few enough to read. A role can allow dozens.
  return names.length > 4 ? [...names.slice(0, 3), `and ${names.length - 3} more`] : names;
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
  return PERMISSION_CHOICES.find(
    (choice) =>
      choice.permission !== permission &&
      held.includes(choice.permission) &&
      combinePermissions([choice.permission]).includes(permission),
  )?.permission;
}

/** Whether every word searched for is in the permission's name, module, keywords or tag. */
export function searchPermission({ permission, module, keywords = "" }: (typeof PERMISSION_CHOICES)[number], query: string): boolean {
  const text = `${PERMISSION_LABELS[permission]} ${module} ${keywords} ${permission}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** The permissions a member has only because they were given to them personally. */
export function personalPermissions(fromRoles: string[], extraPermissions: string[]): Permission[] {
  return withoutImplied(offeredPermissions(extraPermissions).filter((p) => !fromRoles.includes(p)));
}
