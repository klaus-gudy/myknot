import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { DEFAULT_ROLES, combinePermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent } from "./helpers";

// As every event had them before permissions became smaller.
const OLD_DEFAULTS: Record<string, string[]> = {
  Chairperson: [
    "view_event", "manage_event", "invite_members", "manage_member_roles", "view_roles", "manage_permission",
    "manage_tasks", "collect_contributions", "see_all_contributions", "handle_contribution", "manage_budget",
  ],
  Secretary: ["view_event", "invite_members", "manage_member_roles", "manage_tasks"],
  // Saved in another order, but still the default.
  Treasurer: ["manage_budget", "view_event", "collect_contributions", "handle_contribution", "see_all_contributions"],
  Committee: ["view_event", "manage_tasks", "collect_contributions"],
  Member: ["view_event"],
};

async function migrate(change = "own_data_only") {
  const folder = readdirSync("prisma/migrations").find((name) => name.endsWith(`_${change}`));
  await prisma.$transaction((tx) => tx.$executeRawUnsafe(readFileSync(`prisma/migrations/${folder}/migration.sql`, "utf8")));
}

/** An event as it was stored before, with some roles changed. */
async function oldEvent(changed: Record<string, string[]> = {}) {
  const { event } = await createEvent();
  for (const [name, permissions] of Object.entries({ ...OLD_DEFAULTS, ...changed })) {
    await prisma.role.updateMany({ where: { eventId: event.id, name }, data: { permissions } });
  }
  return event;
}
const rolesOf = async (event: { id: string }) =>
  Object.fromEntries((await prisma.role.findMany({ where: { eventId: event.id } })).map((r) => [r.name, r.permissions.toSorted()]));

test("untouched default roles get the new defaults", async () => {
  const event = await oldEvent();
  await migrate();
  await migrate("treasurer_sees_everyone");
  await migrate("leads_are_guests");
  await migrate("budget_permissions");
  await migrate("budget_totals");
  expect(await rolesOf(event)).toEqual(Object.fromEntries(DEFAULT_ROLES.map((r) => [r.name, r.permissions.toSorted()])));
});

const OWN = ["see_own_totals", "see_own_guests", "see_own_contributors", "see_own_payments"];
const EVERYONE = [...OWN, "see_all_totals", "see_member_totals", "see_all_guests", "see_all_contributors", "see_all_payments"];
const OWN_WORK = [
  "add_guests", "edit_own_guests", "delete_own_guests", "add_contributors", "edit_own_contributors", "delete_own_contributors",
  "import_people",
];
const MEMBERS = ["see_members", "see_member_phones"];

test.each([
  [["view_event"], ["view_event", ...MEMBERS]],
  [["view_event", "invite_members"], ["view_event", ...MEMBERS, "invite_members", "see_all_invitations", "cancel_all_invitations"]],
  [["view_roles"], ["view_roles"]],
  [
    ["manage_permission"],
    ["manage_permission", "give_extra_permissions", "create_roles", "rename_roles", "delete_roles", "view_roles", "see_members"],
  ],
  [["collect_contributions"], [...OWN, ...OWN_WORK, "share_pledge_link"]],
  [["see_all_contributions"], EVERYONE],
  [
    ["handle_contribution"],
    [
      ...EVERYONE, ...OWN_WORK, "edit_all_guests", "delete_all_guests", "move_guests", "edit_all_contributors",
      "delete_all_contributors", "move_contributors", "record_own_payments", "record_all_payments", "void_own_payments",
      "void_all_payments",
    ],
  ],
  [["manage_tasks", "manage_budget"], ["manage_tasks", "see_budget_totals", "see_budget", "manage_budget", "record_spending", "void_spending"]],
  [[], []],
])("a changed role with %j keeps what it allowed", async (before, after) => {
  const event = await oldEvent({ Treasurer: before });
  await migrate();
  await migrate("leads_are_guests");
  await migrate("budget_permissions");
  await migrate("budget_totals");
  const { Treasurer } = await rolesOf(event);
  expect(Treasurer).toEqual(after.toSorted());
  // Nothing appears only once someone saves the role.
  expect(combinePermissions(Treasurer).toSorted()).toEqual(Treasurer);
});

test("one person's extras keep what they allowed, and people without any get none", async () => {
  const event = await oldEvent();
  const member = await addMember(event, "Member");
  const other = await addMember(event, "Member");
  await prisma.membership.updateMany({ where: { userId: member.id }, data: { extraPermissions: ["see_all_contributions"] } });
  await migrate();
  await migrate("leads_are_guests");
  const extras = async (user: { id: string }) =>
    (await prisma.membership.findFirstOrThrow({ where: { userId: user.id } })).extraPermissions.toSorted();
  expect(await extras(member)).toEqual(EVERYONE.toSorted());
  expect(await extras(other)).toEqual([]);
});

test("stops at a name it doesn't know, and changes nothing", async () => {
  const event = await oldEvent({ Committee: ["view_event", "oops"] });
  const before = await rolesOf(event);
  await expect(migrate()).rejects.toThrow("Unknown permission: oops");
  expect(await rolesOf(event)).toEqual(before);
});

test("only an untouched Treasurer role gets everyone's people and payments", async () => {
  const untouched = await oldEvent();
  const changed = await oldEvent();
  await migrate();
  const { Treasurer } = await rolesOf(untouched);
  const roles = (name: string) => ({ eventId: changed.id, name });
  await prisma.role.updateMany({ where: roles("Treasurer"), data: { permissions: Treasurer.filter((p) => p !== "import_people") } });
  // The same permissions under another name are the owner's own choice.
  await prisma.role.updateMany({ where: roles("Committee"), data: { permissions: Treasurer } });
  const before = { untouched: await rolesOf(untouched), changed: await rolesOf(changed) };

  // Running it again changes nothing more.
  for (let i = 0; i < 2; i++) await migrate("treasurer_sees_everyone");
  expect(await rolesOf(changed)).toEqual(before.changed);
  const everyones = ["see_all_leads", "see_all_contributors", "see_all_payments", "record_all_payments"];
  expect(await rolesOf(untouched)).toEqual({ ...before.untouched, Treasurer: [...Treasurer, ...everyones].toSorted() });
});

test("permissions for leads become the same for guests, in the same order, and nothing else changes", async () => {
  const event = await oldEvent({ Committee: ["view_event", "see_own_leads", "see_all_contributors", "move_leads"], Member: [] });
  const member = await addMember(event, "Member");
  await prisma.membership.updateMany({ where: { userId: member.id }, data: { extraPermissions: ["add_leads", "see_members"] } });
  const before = await rolesOf(event);
  await migrate("leads_are_guests");
  const committee = await prisma.role.findFirstOrThrow({ where: { eventId: event.id, name: "Committee" } });
  expect(committee.permissions).toEqual(["view_event", "see_own_guests", "see_all_contributors", "move_guests"]);
  expect(await rolesOf(event)).toEqual({ ...before, Committee: committee.permissions.toSorted() });
  expect((await prisma.membership.findFirstOrThrow({ where: { userId: member.id } })).extraPermissions).toEqual(["add_guests", "see_members"]);
});
