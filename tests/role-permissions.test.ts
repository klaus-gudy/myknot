import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { setRolePermissions } from "@/app/actions/roles";
import { DEFAULT_ROLES, permissionLabels, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };

const role = (event: Event, name: string) =>
  prisma.role.findUniqueOrThrow({ where: { eventId_name: { eventId: event.id, name } } });

const permissionsOf = async (event: Event, name: string) => (await role(event, name)).permissions.toSorted();
const byDefault = (name: string) => DEFAULT_ROLES.find((r) => r.name === name)!.permissions.toSorted();

/** Saves a role's permissions the way a request would, as whoever is signed in. */
const change = async (event: Event, name: string, ...permissions: Permission[]) =>
  setRolePermissions(event.slug, (await role(event, name)).id, permissions);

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
  test("changes everyone who has it, and nobody else", async () => {
    const { event, owner } = await setup();
    const other = await createEvent("Other");
    const first = await addMember(event, "Secretary");
    const second = await addMember(event, "Secretary");
    const unaffected = [
      [event, await addMember(event, "Member")],
      [other.event, await addMember(other.event, "Secretary")],
    ] as const;

    expect(await change(event, "Secretary", "members.invite", "contributions.record")).toBeUndefined();
    for (const user of [first, second]) {
      await signInAs(user);
      expect(await addPerson(event)).toEqual({ status: "saved" });
    }
    for (const [where, user] of unaffected) {
      await signInAs(user);
      await expect(addPerson(where)).rejects.toThrow("Not allowed");
    }

    await signInAs(owner);
    await change(event, "Secretary", "members.invite");
    await signInAs(first);
    await expect(addPerson(event)).rejects.toThrow("Not allowed");
  });

  test("keeps permissions that aren't offered yet, and adds seeing to handling money", async () => {
    const { event } = await setup();
    await change(event, "Secretary", "contributions.record");
    expect(await permissionsOf(event, "Secretary")).toEqual([
      "contributions.record",
      "contributions.view",
      "event.view",
      "tasks.manage",
    ]);
  });

  test("leaves one person's extra permission alone", async () => {
    const { event } = await setup();
    const member = await addMember(event, "Member");
    await giveExtra(event, member, "contributions.record");
    await change(event, "Member", "contributions.record");
    await change(event, "Member");

    await signInAs(member);
    expect(await addPerson(event)).toEqual({ status: "saved" });
  });

  test("saved without changes, it stays as it was", async () => {
    const { event } = await setup();
    await change(event, "Treasurer", "contributions.collect", "contributions.view", "contributions.record");
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
  });
});

describe("who can change roles", () => {
  test("a Chairperson can", async () => {
    const { event } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await change(event, "Member", "members.invite")).toBeUndefined();
    expect(await permissionsOf(event, "Member")).toEqual(["event.view", "members.invite"]);
  });

  test.each(["Secretary", "Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event } = await setup();
    await signInAs(await addMember(event, roleName));
    await expect(change(event, roleName, "roles.manage")).rejects.toThrow("Not allowed");
    expect(await permissionsOf(event, roleName)).toEqual(byDefault(roleName));
  });

  test("nobody can add or remove a permission they lack, in their own role or another", async () => {
    const { event } = await setup();
    const secretary = await addMember(event, "Secretary");
    await giveExtra(event, secretary, "roles.manage");
    await signInAs(secretary);

    const refused = { error: expect.stringContaining("have yourself") };
    expect(await change(event, "Secretary", "members.invite", "contributions.record")).toEqual(refused);
    expect(await change(event, "Treasurer")).toEqual(refused);
    expect(await permissionsOf(event, "Secretary")).toEqual(byDefault("Secretary"));
    expect(await permissionsOf(event, "Treasurer")).toEqual(byDefault("Treasurer"));
    // Leaving the ones they lack alone, they can change the rest.
    expect(
      await change(
        event,
        "Treasurer",
        "contributions.collect",
        "contributions.view",
        "contributions.record",
        "members.invite",
      ),
    ).toBeUndefined();
  });

  test("a Chairperson can't lock themselves out, but the owner can take it away", async () => {
    const { event, owner } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await change(event, "Chairperson", "members.invite")).toEqual({
      error: expect.stringContaining("lock yourself out"),
    });
    expect(await permissionsOf(event, "Chairperson")).toEqual(byDefault("Chairperson"));

    await signInAs(owner);
    expect(await change(event, "Chairperson", "members.invite")).toBeUndefined();
    // The owner has this role too, and can still change it back.
    expect(await change(event, "Chairperson", "members.invite", "roles.manage")).toBeUndefined();
  });

  test("refuses roles of other events, outsiders and made-up permissions", async () => {
    const { event } = await setup();
    const other = await createEvent("Other");
    const theirs = await role(other.event, "Member");
    expect(await setRolePermissions(event.slug, theirs.id, ["members.invite"])).toEqual({
      error: expect.stringContaining("no longer exists"),
    });
    expect(await permissionsOf(other.event, "Member")).toEqual(["event.view"]);

    await expect(change(event, "Member", "money.print" as Permission)).rejects.toThrow("Invalid");
    await expect(setRolePermissions(event.slug, { not: "" } as never, [])).rejects.toThrow("Invalid");
    await signInAs(other.owner);
    await expect(change(event, "Member", "members.invite")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(change(event, "Member", "members.invite"))).toBe("/login");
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
});
