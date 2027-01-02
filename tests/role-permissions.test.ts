import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { changeRolePermissions } from "@/app/actions/roles";
import { visibleNav } from "@/components/event/nav";
import { getDashboardFigures } from "@/lib/dashboard";
import { requireRoleView } from "@/lib/event-context";
import { getEventForMember } from "@/lib/events";
import {
  DEFAULT_ROLES,
  PERMISSION_CHOICES,
  offeredPermissions,
  personalPermissions,
  searchPermission,
  type Permission,
} from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getRole, listRoles } from "@/lib/roles";
import { addMember, createEvent, redirectOf, roleNamed, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };
const OWNER = { isOwner: true, permissions: [] };

const permissionsOf = async (event: Event, name: string) => (await roleNamed(event, name)).permissions.toSorted();
const byDefault = (name: string) => DEFAULT_ROLES.find((r) => r.name === name)!.permissions.toSorted();

/** Changes a role the way a request would, as whoever is signed in. */
const change = async (event: Event, name: string, changes: { added?: Permission[]; removed?: Permission[] }) =>
  changeRolePermissions(event.slug, (await roleNamed(event, name)).id, { added: [], removed: [], ...changes });
const add = (event: Event, name: string, permission: Permission) => change(event, name, { added: [permission] });
const remove = (event: Event, name: string, permission: Permission) => change(event, name, { removed: [permission] });

const addPerson = (event: Event) => {
  const form = new FormData();
  form.set("name", "Asha Juma");
  form.set("pledge", "1,000");
  return createContributor(event.slug, undefined, form);
};

const giveExtra = (event: Event, user: { id: string }, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { eventId: event.id, userId: user.id }, data: { extraPermissions } });

async function setup() {
  const { event, owner } = await createEvent();
  await signInAs(owner);
  return { event, owner };
}

describe("changing a role", () => {
  test("changes everyone who has it at their next request, and nobody else", async () => {
    const { event, owner } = await setup();
    const other = await createEvent("Other");
    const first = await addMember(event, "Secretary");
    const second = await addMember(event, "Secretary");
    const unaffected = [
      [event, await addMember(event, "Member")],
      [other.event, await addMember(other.event, "Secretary")],
    ] as const;

    expect(await add(event, "Secretary", "add_contributors")).toBeUndefined();
    for (const user of [first, second]) {
      await signInAs(user);
      expect(await addPerson(event)).toEqual({ status: "saved" });
    }
    for (const [where, user] of unaffected) {
      await signInAs(user);
      await expect(addPerson(where)).rejects.toThrow("Not allowed");
    }

    await signInAs(owner);
    expect(await remove(event, "Secretary", "add_contributors")).toBeUndefined();
    await signInAs(first);
    await expect(addPerson(event)).rejects.toThrow("Not allowed");
  });

  test("changes only that permission, and what comes with it", async () => {
    const { event } = await setup();
    await add(event, "Secretary", "add_contributors");
    expect(await permissionsOf(event, "Secretary")).toEqual(
      [...byDefault("Secretary"), "add_contributors", "see_own_contributors"].toSorted(),
    );
    await remove(event, "Secretary", "add_contributors");
    expect(await permissionsOf(event, "Secretary")).toEqual([...byDefault("Secretary"), "see_own_contributors"].toSorted());
  });

  test("one that comes with another can't be removed before it", async () => {
    const { event } = await setup();
    expect(await remove(event, "Committee", "see_own_contributors")).toEqual({
      error: expect.stringContaining("Add contributors"),
    });
    expect(await remove(event, "Chairperson", "view_roles")).toEqual({ error: expect.stringContaining("Create roles") });
    expect(await permissionsOf(event, "Committee")).toEqual(byDefault("Committee"));
  });

  test("several are saved together, or none of them", async () => {
    const { event } = await setup();
    expect(
      await change(event, "Secretary", {
        added: ["add_contributors", "view_roles"],
        removed: ["invite_members", "manage_member_roles", "see_members"],
      }),
    ).toBeUndefined();
    const now = ["add_contributors", "manage_tasks", "see_own_contributors", "view_event", "view_roles"];
    expect(await permissionsOf(event, "Secretary")).toEqual(now);

    // The second can't be removed, so the first isn't added either.
    expect(await change(event, "Secretary", { added: ["invite_members"], removed: ["see_own_contributors"] })).toEqual({
      error: '"See their own contributors" comes with "Add contributors". Remove that first.',
    });
    expect(await permissionsOf(event, "Secretary")).toEqual(now);

    // With what brings it, it can.
    expect(await change(event, "Secretary", { removed: ["see_own_contributors", "add_contributors"] })).toBeUndefined();
    expect(await permissionsOf(event, "Secretary")).toEqual(["manage_tasks", "view_event", "view_roles"]);
  });

  test("one they lack among several refuses them all", async () => {
    const { event } = await setup();
    const secretary = await addMember(event, "Secretary");
    await giveExtra(event, secretary, "manage_permission");
    await signInAs(secretary);
    expect(await change(event, "Member", { added: ["invite_members", "add_contributors"] })).toEqual({
      error: expect.stringContaining("have yourself"),
    });
    expect(await permissionsOf(event, "Member")).toEqual(["view_event"]);
  });

  test("adding one it has, or removing one it lacks, changes nothing", async () => {
    const { event } = await setup();
    expect(await add(event, "Treasurer", "add_contributors")).toBeUndefined();
    expect(await remove(event, "Treasurer", "invite_members")).toBeUndefined();
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
  });

  test("leaves one person's extra permission alone", async () => {
    const { event } = await setup();
    const member = await addMember(event, "Member");
    await giveExtra(event, member, "add_contributors");
    await add(event, "Member", "add_contributors");
    await remove(event, "Member", "add_contributors");

    await signInAs(member);
    expect(await addPerson(event)).toEqual({ status: "saved" });
  });

  test("several changes at the same moment are all kept", async () => {
    const { event } = await setup();
    await Promise.all([
      add(event, "Member", "invite_members"),
      add(event, "Member", "share_pledge_link"),
      add(event, "Member", "view_roles"),
      remove(event, "Secretary", "invite_members"),
      remove(event, "Secretary", "manage_member_roles"),
    ]);
    expect(await permissionsOf(event, "Member")).toEqual(["invite_members", "see_own_contributors", "share_pledge_link", "view_event", "view_roles"]);
    expect(await permissionsOf(event, "Secretary")).toEqual(["manage_tasks", "see_members", "view_event"]);
  });
});

describe("who can change roles", () => {
  test("a Chairperson can", async () => {
    const { event } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await add(event, "Member", "invite_members")).toBeUndefined();
    expect(await permissionsOf(event, "Member")).toEqual(["invite_members", "view_event"]);
  });

  test.each(["Secretary", "Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event } = await setup();
    await signInAs(await addMember(event, roleName));
    await expect(add(event, roleName, "manage_permission")).rejects.toThrow("Not allowed");
    await expect(remove(event, "Chairperson", "manage_permission")).rejects.toThrow("Not allowed");
    expect(await permissionsOf(event, roleName)).toEqual(byDefault(roleName));
  });

  test("someone who may only see roles cannot", async () => {
    const { event } = await setup();
    const viewer = await addMember(event, "Member");
    await giveExtra(event, viewer, "view_roles");
    await signInAs(viewer);
    expect(await requireRoleView(event.slug)).toMatchObject({ event: { id: event.id } });
    await expect(add(event, "Member", "view_roles")).rejects.toThrow("Not allowed");
  });

  test("nobody can add or remove a permission they lack, in their own role or another", async () => {
    const { event } = await setup();
    const secretary = await addMember(event, "Secretary");
    await giveExtra(event, secretary, "manage_permission");
    await signInAs(secretary);

    const refused = { error: expect.stringContaining("have yourself") };
    expect(await add(event, "Secretary", "add_contributors")).toEqual(refused);
    expect(await remove(event, "Treasurer", "add_contributors")).toEqual(refused);
    expect(await add(event, "Member", "see_own_contributors")).toEqual(refused);
    expect(await permissionsOf(event, "Secretary")).toEqual(byDefault("Secretary"));
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
    // The ones they lack don't stop them changing the rest.
    expect(await add(event, "Treasurer", "invite_members")).toBeUndefined();
  });

  test("nobody locks themselves out by removing it from two roles at once", async () => {
    const { event } = await setup();
    expect(await add(event, "Secretary", "manage_permission")).toBeUndefined();
    const chair = await addMember(event, ["Chairperson", "Secretary"]);
    await signInAs(chair);
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: chair.id } });
    const secretary = await roleNamed(event, "Secretary");

    let removing!: ReturnType<typeof remove>;
    await prisma.$transaction(async (tx) => {
      // The same person in another tab, halfway through removing it from Secretary.
      await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "id" = ${membership.id} FOR UPDATE`;
      await tx.role.update({ where: { id: secretary.id }, data: { permissions: ["view_event"] } });
      removing = remove(event, "Chairperson", "manage_permission");
      const waiting = () => prisma.$queryRaw<unknown[]>`
        SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      await expect.poll(async () => (await waiting()).length, { timeout: 4000 }).toBe(1);
    });
    expect(await removing).toEqual({ error: expect.stringContaining("lock yourself out") });
  });

  test("a Chairperson can't lock themselves out, but the owner can take it away", async () => {
    const { event, owner } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await remove(event, "Chairperson", "manage_permission")).toEqual({
      error: expect.stringContaining("lock yourself out"),
    });
    expect(await permissionsOf(event, "Chairperson")).toEqual(byDefault("Chairperson"));

    await signInAs(owner);
    expect(await remove(event, "Chairperson", "manage_permission")).toBeUndefined();
    // The owner has this role too, and can still change it back.
    expect(await add(event, "Chairperson", "manage_permission")).toBeUndefined();
  });

  test("refuses roles of other events, outsiders and made-up permissions", async () => {
    const { event } = await setup();
    const other = await createEvent("Other");
    const theirs = await roleNamed(other.event, "Member");
    expect(await changeRolePermissions(event.slug, theirs.id, { added: ["invite_members"], removed: [] })).toEqual({
      error: expect.stringContaining("no longer exists"),
    });
    expect(await permissionsOf(other.event, "Member")).toEqual(["view_event"]);

    await expect(add(event, "Member", "money.print" as Permission)).rejects.toThrow("Invalid");
    // Real, but nothing uses it yet, so it isn't offered.
    await expect(add(event, "Member", "manage_tasks")).rejects.toThrow("Invalid");
    const wrongId = { not: "" } as never;
    await expect(changeRolePermissions(event.slug, wrongId, { added: ["invite_members"], removed: [] })).rejects.toThrow("Invalid");
    const member = (await roleNamed(event, "Member")).id;
    for (const wrong of [undefined, {}, { added: "x", removed: [] }, { added: ["view_roles"], removed: ["view_roles"] }]) {
      await expect(changeRolePermissions(event.slug, member, wrong as never)).rejects.toThrow("Invalid");
    }
    await signInAs(other.owner);
    await expect(add(event, "Member", "invite_members")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(add(event, "Member", "invite_members"))).toBe("/login");
  });
});

describe("seeing roles", () => {
  const SEES = { Chairperson: true, Secretary: false, Treasurer: false, Committee: false, Member: false };

  test.each(Object.entries(SEES))("%s: %s", async (roleName, sees) => {
    const { event } = await setup();
    const user = await addMember(event, roleName);
    await signInAs(user);
    if (sees) expect((await requireRoleView(event.slug)).event.id).toBe(event.id);
    else await expect(requireRoleView(event.slug)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });

    const { me } = (await getEventForMember(event.slug, user.id))!;
    expect(visibleNav(me).some((item) => item.title === "Roles")).toBe(sees);
    expect((await getDashboardFigures(event.id, me)).roleCount).toBe(sees ? 5 : null);
  });

  test("lists each role with the members who are still here", async () => {
    const { event, owner } = await setup();
    const both = await addMember(event, ["Secretary", "Treasurer"]);
    await addMember(event, "Treasurer", "LEFT");
    await addMember((await createEvent("Other")).event, "Treasurer");

    expect((await listRoles(event.id)).map((r) => [r.name, r.memberCount])).toEqual([
      ["Chairperson", 1],
      ["Secretary", 1],
      ["Treasurer", 1],
      ["Committee", 0],
      ["Member", 0],
    ]);
    const treasurer = await getRole(event.id, (await roleNamed(event, "Treasurer")).id, OWNER);
    expect(treasurer?.members).toMatchObject([{ name: both.name }]);
    expect((await getRole(event.id, (await roleNamed(event, "Chairperson")).id, OWNER))?.members).toMatchObject([{ name: owner.name }]);
  });

  test("its members and their phones show only to those who may see them", async () => {
    const { event, owner } = await setup();
    const { id } = await roleNamed(event, "Chairperson");
    const as = (...permissions: Permission[]) => getRole(event.id, id, { isOwner: false, permissions });
    expect(await as("view_roles")).toMatchObject({ memberCount: 1, members: null });
    expect(await as("view_roles", "see_members")).toMatchObject({ members: [{ name: owner.name, phone: null }] });
    expect((await as("view_roles", "see_members", "see_member_phones"))?.members?.[0].phone).toMatch(/^0700/);
  });

  test("a role of another event isn't found", async () => {
    const { event } = await setup();
    const other = await createEvent("Other");
    expect(await getRole(event.id, (await roleNamed(other.event, "Member")).id, OWNER)).toBeNull();
  });
});

describe("the search", () => {
  const found = (query: string) => PERMISSION_CHOICES.filter((c) => searchPermission(c, query)).map((c) => c.permission);

  test("finds a permission by its name, other words for it, or its tag", () => {
    expect(found("INVITE member")).toEqual(["invite_members"]);
    expect(found("view_ro")).toContain("view_roles");
    expect(found("everyone's payments")).toEqual(["see_all_payments", "record_all_payments", "void_all_payments"]);
    expect(found(" payments  own see ")).toEqual(["see_own_payments"]);
    // A module's name finds all of it.
    expect(found("dashboard")).toEqual(["see_own_totals", "see_all_totals", "see_member_totals", "see_group_totals", "see_budget_totals", "see_attention", "see_latest"]);
  });

  test("shows everything for an empty search, and nothing without a match", () => {
    expect(found("")).toHaveLength(PERMISSION_CHOICES.length);
    expect(found("  ")).toHaveLength(PERMISSION_CHOICES.length);
    expect(found("tasks")).toEqual([]);
  });
});

test("a role is described without what goes without saying", () => {
  const described = (name: string) => personalPermissions([], DEFAULT_ROLES.find((r) => r.name === name)!.permissions);
  expect(described("Secretary")).toEqual(["manage_member_roles", "invite_members"]);
  expect(described("Member")).toEqual([]);
  expect(described("Committee")).not.toContain("see_own_guests");
  // On a role's own page, those that come with another are listed too.
  expect(offeredPermissions(["void_all_payments", "manage_tasks"])).toEqual([
    "see_own_payments",
    "see_all_payments",
    "void_own_payments",
    "void_all_payments",
  ]);
});
