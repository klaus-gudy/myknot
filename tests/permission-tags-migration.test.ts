import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent } from "./helpers";

// The tags and default roles as they were then: they changed again later.
const PERMISSIONS = [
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
];
const DEFAULT_ROLES = [
  { name: "Chairperson", permissions: PERMISSIONS },
  { name: "Secretary", permissions: ["view_event", "invite_members", "manage_member_roles", "manage_tasks"] },
  {
    name: "Treasurer",
    permissions: ["view_event", "collect_contributions", "see_all_contributions", "handle_contribution", "manage_budget"],
  },
  { name: "Committee", permissions: ["view_event", "manage_tasks", "collect_contributions"] },
  { name: "Member", permissions: ["view_event"] },
];

// The names from before permissions became tags, in the same order.
const OLD_NAMES = [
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
];
const toOld = (permissions: string[]) => permissions.map((p) => OLD_NAMES[PERMISSIONS.findIndex((tag) => tag === p)]);

async function migrate() {
  const folder = readdirSync("prisma/migrations").find((name) => name.endsWith("_permissions_are_tags"));
  await prisma.$transaction((tx) => tx.$executeRawUnsafe(readFileSync(`prisma/migrations/${folder}/migration.sql`, "utf8")));
}

/** An event as it was stored before the migration, with one member who has extras. */
async function setup() {
  const { event } = await createEvent();
  const member = await addMember(event, "Member");
  for (const { name, permissions } of DEFAULT_ROLES) {
    await prisma.role.updateMany({ where: { eventId: event.id, name }, data: { permissions: toOld(permissions) } });
  }
  await prisma.membership.updateMany({ where: { userId: member.id }, data: { extraPermissions: toOld(["handle_contribution"]) } });
  return { event, member };
}

const stored = async () => ({
  roles: Object.fromEntries((await prisma.role.findMany()).map((r) => [r.name, r.permissions])),
  extras: (await prisma.membership.findMany({ orderBy: { joinedAt: "asc" } })).map((m) => m.extraPermissions),
});

test("renames every permission, and changes nothing else", async () => {
  await setup();
  await prisma.role.updateMany({ where: { name: "Member" }, data: { permissions: [] } });
  await migrate();
  expect(await stored()).toEqual({
    roles: { ...Object.fromEntries(DEFAULT_ROLES.map((r) => [r.name, r.permissions])), Member: [] },
    extras: [[], ["handle_contribution"]],
  });
});

test("stops at a name it doesn't know, and changes nothing", async () => {
  const { member } = await setup();
  await prisma.membership.updateMany({ where: { userId: member.id }, data: { extraPermissions: ["oops.name"] } });
  const before = await stored();
  await expect(migrate()).rejects.toThrow("Unknown permission: oops.name");
  expect(await stored()).toEqual(before);
});
