import { describe, expect, test } from "vitest";
import {
  DEFAULT_ROLES,
  PERMISSIONS,
  PERMISSION_CHOICES,
  broughtBy,
  can,
  canAssignRole,
  combinePermissions,
  type Permission,
} from "@/lib/permissions";

// Written out by hand rather than read from DEFAULT_ROLES, so changing a role
// by accident fails here.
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
const BUDGET: Permission[] = ["see_budget_totals", "see_budget", "manage_budget", "record_spending", "void_spending"];
const EXPECTED: Record<string, { can: Permission[]; assigns: string[] }> = {
  Chairperson: {
    can: [
      "view_event",
      "manage_event",
      ...OWN_PEOPLE,
      "record_own_payments",
      "void_own_payments",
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
    // Not Treasurer: that role sees everyone's people and payments.
    assigns: ["Chairperson", "Secretary", "Committee", "Member"],
  },
  Secretary: {
    can: ["view_event", "see_members", "manage_member_roles", "invite_members", "manage_tasks"],
    // Not Committee: that role has people of its own and the Secretary does not.
    assigns: ["Secretary", "Member"],
  },
  Treasurer: {
    can: [
      "view_event",
      ...OWN_PEOPLE,
      "record_own_payments",
      "void_own_payments",
      "see_all_guests",
      "see_all_contributors",
      "see_all_payments",
      "record_all_payments",
      ...BUDGET,
    ],
    assigns: ["Treasurer", "Member"],
  },
  Committee: { can: ["view_event", ...OWN_PEOPLE, "manage_tasks"], assigns: ["Committee", "Member"] },
  Member: { can: ["view_event"], assigns: ["Member"] },
};

const allowed = (member: Parameters<typeof can>[0]) => PERMISSIONS.filter((p) => can(member, p));
const assignable = (member: Parameters<typeof can>[0]) =>
  DEFAULT_ROLES.filter((role) => canAssignRole(member, role.permissions)).map((role) => role.name);

test("every default role is covered here", () => {
  expect(DEFAULT_ROLES.map((role) => role.name)).toEqual(Object.keys(EXPECTED));
});

describe.each(DEFAULT_ROLES)("$name", ({ name, permissions }) => {
  const member = { isOwner: false, permissions };

  test("has exactly the expected permissions", () => {
    expect(allowed(member)).toEqual(PERMISSIONS.filter((p) => EXPECTED[name].can.includes(p)));
  });

  // canAssignRole only compares permissions. Whether someone may invite at all
  // is the separate invite_members permission.
  test("can hand out only roles within its own access", () => {
    expect(assignable(member)).toEqual(EXPECTED[name].assigns);
  });
});

test("the owner can do everything, whatever their role", () => {
  const owner = { isOwner: true, permissions: [] };
  expect(allowed(owner)).toEqual([...PERMISSIONS]);
  expect(assignable(owner)).toEqual(DEFAULT_ROLES.map((role) => role.name));
});

test("every permission is one tag in the same style", () => {
  for (const permission of PERMISSIONS) expect(permission).toMatch(/^[a-z]+(_[a-z]+)+$/);
});

test("only the Treasurer starts with anyone else's data", () => {
  for (const { permissions } of DEFAULT_ROLES.filter((role) => role.name !== "Treasurer")) {
    expect(permissions.filter((p) => /_all_|member_totals|member_phones|^move_/.test(p))).toEqual([]);
  }
});

test("default roles hold everything that comes with what they hold", () => {
  for (const { permissions } of DEFAULT_ROLES) {
    expect(combinePermissions(permissions).toSorted()).toEqual(permissions.toSorted());
  }
});

test("what comes with a permission stays in its module, except where someone has to be chosen or seen first", () => {
  const moduleOf = (p: string) => PERMISSION_CHOICES.find((c) => c.permission === p)!.module;
  const crossing = PERMISSION_CHOICES.filter(({ permission, module }) =>
    combinePermissions([permission]).some((p) => moduleOf(p) !== module),
  ).map((c) => c.permission);
  expect(crossing).toEqual([
    "see_history",
    "manage_groups",
    "record_own_payments",
    "record_all_payments",
    "send_sms",
    "send_email",
    "see_own_messages",
    "see_all_messages",
    "import_people",
    "give_extra_permissions",
  ]);
});

test("a permission names one that brings it, through others too", () => {
  expect(broughtBy(["record_all_payments"], "see_own_contributors")).toBe("record_all_payments");
  expect(broughtBy(["see_own_contributors"], "see_own_contributors")).toBeUndefined();
});
