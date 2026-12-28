import { describe, expect, test } from "vitest";
import { DEFAULT_ROLES, PERMISSIONS, can, canAssignRole, type Permission } from "@/lib/permissions";

// Written out by hand rather than read from DEFAULT_ROLES, so changing a role
// by accident fails here.
const EXPECTED: Record<string, { can: Permission[]; assigns: string[] }> = {
  Chairperson: {
    can: [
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
    ],
    assigns: ["Chairperson", "Secretary", "Treasurer", "Committee", "Member"],
  },
  Secretary: {
    can: ["view_event", "invite_members", "manage_member_roles", "manage_tasks"],
    // Not Committee: that role collects contributions and the Secretary does not.
    assigns: ["Secretary", "Member"],
  },
  Treasurer: {
    can: ["view_event", "collect_contributions", "see_all_contributions", "handle_contribution", "manage_budget"],
    assigns: ["Treasurer", "Member"],
  },
  Committee: {
    can: ["view_event", "manage_tasks", "collect_contributions"],
    assigns: ["Committee", "Member"],
  },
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
    expect(allowed(member)).toEqual(EXPECTED[name].can);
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
