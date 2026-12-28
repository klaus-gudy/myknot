import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { addRolePermission, removeRolePermission } from "@/app/actions/roles";
import { visibleNav } from "@/components/event/nav";
import { getDashboardFigures } from "@/lib/dashboard";
import { requireRoleView } from "@/lib/event-context";
import { getEventForMember } from "@/lib/events";
import {
  DEFAULT_ROLES,
  PERMISSION_CHOICES,
  offeredPermissions,
  permissionLabels,
  searchPermission,
  type Permission,
} from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getRole, listRoles } from "@/lib/roles";
import { addMember, createEvent, redirectOf, roleNamed, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };

const permissionsOf = async (event: Event, name: string) => (await roleNamed(event, name)).permissions.toSorted();
const byDefault = (name: string) => DEFAULT_ROLES.find((r) => r.name === name)!.permissions.toSorted();

/** Changes a role the way a request would, as whoever is signed in. */
const add = async (event: Event, name: string, permission: Permission) =>
  addRolePermission(event.slug, (await roleNamed(event, name)).id, permission);
const remove = async (event: Event, name: string, permission: Permission) =>
  removeRolePermission(event.slug, (await roleNamed(event, name)).id, permission);

const addPerson = (event: Event) => {
  const form = new FormData();
  form.set("name", "Asha Juma");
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

    expect(await add(event, "Secretary", "contributions.record")).toBeUndefined();
    for (const user of [first, second]) {
      await signInAs(user);
      expect(await addPerson(event)).toEqual({ status: "saved" });
    }
    for (const [where, user] of unaffected) {
      await signInAs(user);
      await expect(addPerson(where)).rejects.toThrow("Not allowed");
    }

    await signInAs(owner);
    expect(await remove(event, "Secretary", "contributions.record")).toBeUndefined();
    await signInAs(first);
    await expect(addPerson(event)).rejects.toThrow("Not allowed");
  });

  test("changes only that permission, and what comes with it", async () => {
    const { event } = await setup();
    await add(event, "Secretary", "contributions.record");
    expect(await permissionsOf(event, "Secretary")).toEqual(
      [...byDefault("Secretary"), "contributions.record", "contributions.view"].toSorted(),
    );
    await remove(event, "Secretary", "contributions.record");
    expect(await permissionsOf(event, "Secretary")).toEqual([...byDefault("Secretary"), "contributions.view"].toSorted());
  });

  test("one that comes with another can't be removed before it", async () => {
    const { event } = await setup();
    expect(await remove(event, "Treasurer", "contributions.view")).toEqual({
      error: expect.stringContaining("Handle contributions and money"),
    });
    expect(await remove(event, "Chairperson", "roles.view")).toEqual({ error: expect.stringContaining("Manage permissions") });
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
  });

  test("adding one it has, or removing one it lacks, changes nothing", async () => {
    const { event } = await setup();
    expect(await add(event, "Treasurer", "contributions.record")).toBeUndefined();
    expect(await remove(event, "Treasurer", "members.invite")).toBeUndefined();
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
  });

  test("leaves one person's extra permission alone", async () => {
    const { event } = await setup();
    const member = await addMember(event, "Member");
    await giveExtra(event, member, "contributions.record");
    await add(event, "Member", "contributions.record");
    await remove(event, "Member", "contributions.record");

    await signInAs(member);
    expect(await addPerson(event)).toEqual({ status: "saved" });
  });

  test("several changes at the same moment are all kept", async () => {
    const { event } = await setup();
    await Promise.all([
      add(event, "Member", "members.invite"),
      add(event, "Member", "contributions.collect"),
      add(event, "Member", "roles.view"),
      remove(event, "Secretary", "members.invite"),
      remove(event, "Secretary", "members.manage"),
    ]);
    expect(await permissionsOf(event, "Member")).toEqual(["contributions.collect", "event.view", "members.invite", "roles.view"]);
    expect(await permissionsOf(event, "Secretary")).toEqual(["event.view", "tasks.manage"]);
  });
});

describe("who can change roles", () => {
  test("a Chairperson can", async () => {
    const { event } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await add(event, "Member", "members.invite")).toBeUndefined();
    expect(await permissionsOf(event, "Member")).toEqual(["event.view", "members.invite"]);
  });

  test.each(["Secretary", "Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event } = await setup();
    await signInAs(await addMember(event, roleName));
    await expect(add(event, roleName, "roles.manage")).rejects.toThrow("Not allowed");
    await expect(remove(event, "Chairperson", "roles.manage")).rejects.toThrow("Not allowed");
    expect(await permissionsOf(event, roleName)).toEqual(byDefault(roleName));
  });

  test("someone who may only see roles cannot", async () => {
    const { event } = await setup();
    const viewer = await addMember(event, "Member");
    await giveExtra(event, viewer, "roles.view");
    await signInAs(viewer);
    expect(await requireRoleView(event.slug)).toMatchObject({ event: { id: event.id } });
    await expect(add(event, "Member", "roles.view")).rejects.toThrow("Not allowed");
  });

  test("nobody can add or remove a permission they lack, in their own role or another", async () => {
    const { event } = await setup();
    const secretary = await addMember(event, "Secretary");
    await giveExtra(event, secretary, "roles.manage");
    await signInAs(secretary);

    const refused = { error: expect.stringContaining("have yourself") };
    expect(await add(event, "Secretary", "contributions.record")).toEqual(refused);
    expect(await remove(event, "Treasurer", "contributions.record")).toEqual(refused);
    expect(await add(event, "Member", "contributions.view")).toEqual(refused);
    expect(await permissionsOf(event, "Secretary")).toEqual(byDefault("Secretary"));
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
    // The ones they lack don't stop them changing the rest.
    expect(await add(event, "Treasurer", "members.invite")).toBeUndefined();
  });

  test("nobody locks themselves out by removing it from two roles at once", async () => {
    const { event } = await setup();
    expect(await add(event, "Secretary", "roles.manage")).toBeUndefined();
    const chair = await addMember(event, ["Chairperson", "Secretary"]);
    await signInAs(chair);
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: chair.id } });
    const secretary = await roleNamed(event, "Secretary");

    let removing!: ReturnType<typeof remove>;
    await prisma.$transaction(async (tx) => {
      // The same person in another tab, halfway through removing it from Secretary.
      await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "id" = ${membership.id} FOR UPDATE`;
      await tx.role.update({ where: { id: secretary.id }, data: { permissions: ["event.view"] } });
      removing = remove(event, "Chairperson", "roles.manage");
      const waiting = () => prisma.$queryRaw<unknown[]>`
        SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      await expect.poll(async () => (await waiting()).length, { timeout: 4000 }).toBe(1);
    });
    expect(await removing).toEqual({ error: expect.stringContaining("lock yourself out") });
  });

  test("a Chairperson can't lock themselves out, but the owner can take it away", async () => {
    const { event, owner } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await remove(event, "Chairperson", "roles.manage")).toEqual({
      error: expect.stringContaining("lock yourself out"),
    });
    expect(await permissionsOf(event, "Chairperson")).toEqual(byDefault("Chairperson"));

    await signInAs(owner);
    expect(await remove(event, "Chairperson", "roles.manage")).toBeUndefined();
    // The owner has this role too, and can still change it back.
    expect(await add(event, "Chairperson", "roles.manage")).toBeUndefined();
  });

  test("refuses roles of other events, outsiders and made-up permissions", async () => {
    const { event } = await setup();
    const other = await createEvent("Other");
    const theirs = await roleNamed(other.event, "Member");
    expect(await addRolePermission(event.slug, theirs.id, "members.invite")).toEqual({
      error: expect.stringContaining("no longer exists"),
    });
    expect(await permissionsOf(other.event, "Member")).toEqual(["event.view"]);

    await expect(add(event, "Member", "money.print" as Permission)).rejects.toThrow("Invalid");
    // Real, but nothing uses it yet, so it isn't offered.
    await expect(add(event, "Member", "budget.manage")).rejects.toThrow("Invalid");
    await expect(addRolePermission(event.slug, { not: "" } as never, "members.invite")).rejects.toThrow("Invalid");
    await signInAs(other.owner);
    await expect(add(event, "Member", "members.invite")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(add(event, "Member", "members.invite"))).toBe("/login");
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
    const treasurer = await getRole(event.id, (await roleNamed(event, "Treasurer")).id);
    expect(treasurer?.members).toMatchObject([{ name: both.name }]);
    expect((await getRole(event.id, (await roleNamed(event, "Chairperson")).id))?.members).toMatchObject([{ name: owner.name }]);
  });

  test("a role of another event isn't found", async () => {
    const { event } = await setup();
    const other = await createEvent("Other");
    expect(await getRole(event.id, (await roleNamed(other.event, "Member")).id)).toBeNull();
  });
});

describe("the search", () => {
  const found = (query: string) => PERMISSION_CHOICES.filter((c) => searchPermission(c, query)).map((c) => c.label);

  test("finds a permission by its name or description", () => {
    expect(found("money")).toEqual(["Handle contributions and money"]);
    expect(found("INVITE")).toEqual(["Invite members"]);
    // Only in the description.
    expect(found("void")).toEqual(["Handle contributions and money"]);
    expect(found(" payments  record ")).toEqual(["Handle contributions and money"]);
  });

  test("shows everything for an empty search, and nothing without a match", () => {
    expect(found("")).toHaveLength(PERMISSION_CHOICES.length);
    expect(found("  ")).toHaveLength(PERMISSION_CHOICES.length);
    expect(found("budget")).toEqual([]);
  });
});

test("default roles are described by what they allow", () => {
  expect(Object.fromEntries(DEFAULT_ROLES.map((r) => [r.name, permissionLabels(r.permissions)]))).toEqual({
    Chairperson: [
      "Invite members",
      "Manage members' roles",
      "Collect from their own people",
      "Handle contributions and money",
      "Manage permissions",
    ],
    Secretary: ["Invite members", "Manage members' roles"],
    Treasurer: ["Collect from their own people", "Handle contributions and money"],
    Committee: ["Collect from their own people"],
    Member: [],
  });
  // On a role's own page, those that come with another are listed too.
  expect(offeredPermissions(["contributions.record", "budget.manage"])).toEqual(["contributions.view", "contributions.record"]);
});
