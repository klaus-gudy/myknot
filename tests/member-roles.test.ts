import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { acceptInvitation, createInvitation } from "@/app/actions/invitations";
import { setExtraPermissions, setMemberRoles } from "@/app/actions/members";
import { changeRolePermissions } from "@/app/actions/roles";
import { listCollectors } from "@/lib/collectors";
import { getEventForMember, listUserEvents } from "@/lib/events";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, joinAs, redirectOf, roleNamed, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };
type User = { id: string };

const membership = (event: Event, user: User) =>
  prisma.membership.findUniqueOrThrow({ where: { eventId_userId: { eventId: event.id, userId: user.id } } });

const rolesOf = async (event: Event, user: User) => {
  const held = await prisma.membershipRole.findMany({
    where: { membership: { eventId: event.id, userId: user.id } },
    select: { role: { select: { name: true } } },
  });
  return held.map(({ role }) => role.name).sort();
};

/** Saves someone's roles the way a request would, as whoever is signed in. */
const setRoles = async (event: Event, user: User, ...names: string[]) => {
  const roles = await Promise.all(names.map((name) => roleNamed(event, name)));
  return setMemberRoles(event.slug, (await membership(event, user)).id, roles.map((r) => r.id));
};

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

const addPerson = (event: Event) => createContributor(event.slug, undefined, form({ name: "Asha Juma", pledge: "1,000" }));
const invite = async (event: Event, phone: string, roleName: string) =>
  createInvitation(event.slug, undefined, form({ phone, roleId: (await roleNamed(event, roleName)).id }));

const waitingForLock = async () =>
  (await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`).length;

async function setup() {
  const { event, owner } = await createEvent();
  const member = await addMember(event, "Member");
  await signInAs(owner);
  return { event, owner, member };
}

describe("several roles", () => {
  test("all count, and one taken away stops at the next request", async () => {
    const { event, owner, member } = await setup();
    expect(await setRoles(event, member, "Secretary", "Treasurer")).toBeUndefined();

    await signInAs(member);
    const memberSession = await prisma.session.findFirstOrThrow({ where: { userId: member.id } });
    expect(await invite(event, "0712 345 678", "Treasurer")).toMatchObject({ status: "created" });
    expect(await addPerson(event)).toEqual({ status: "saved" });

    await signInAs(owner);
    expect(await setRoles(event, member, "Secretary")).toBeUndefined();
    // The same login, not a new one.
    expect(await prisma.session.findFirst({ where: { userId: member.id } })).toEqual(memberSession);
    const { me } = (await getEventForMember(event.slug, member.id))!;
    expect(me.permissions).toContain("invite_members");
    expect(me.permissions).not.toContain("add_contributors");
    await signInAs(member);
    await expect(addPerson(event)).rejects.toThrow("Not allowed");
  });

  test("are listed with the most senior first, wherever they show", async () => {
    const { event, member } = await setup();
    await setRoles(event, member, "Treasurer", "Committee", "Secretary");
    expect(await getEventForMember(event.slug, member.id)).toMatchObject({ roleNames: "Secretary, Treasurer, Committee" });
    expect(await listUserEvents(member.id)).toMatchObject([{ roleNames: "Secretary, Treasurer, Committee" }]);
  });

  test("a collector is listed once, whichever role lets them collect", async () => {
    const { event, owner, member } = await setup();
    await setRoles(event, member, "Member", "Treasurer", "Committee");
    expect((await listCollectors(event.id)).map((c) => c.userId).sort()).toEqual([owner.id, member.id].sort());
  });

  test("count only in the event they were given in", async () => {
    const { event, member } = await setup();
    const other = await createEvent("Other");
    await joinAs(other.event, member, "Member");
    await setRoles(event, member, "Member", "Treasurer");
    await signInAs(member);
    await expect(addPerson(other.event)).rejects.toThrow("Not allowed");
  });

  test("a permission given to one person stays when their roles change, and nobody else gets it", async () => {
    const { event, member } = await setup();
    const colleague = await addMember(event, ["Secretary", "Committee"]);
    await setExtraPermissions(event.slug, (await membership(event, member)).id, ["see_all_contributors"]);
    await setRoles(event, member, "Secretary", "Committee");

    const allowed = async (user: User) => (await getEventForMember(event.slug, user.id))!.me.permissions;
    expect(await allowed(member)).toContain("see_all_contributors");
    expect(await allowed(colleague)).not.toContain("see_all_contributors");
  });

  test("someone who left and is invited back has only the invited role", async () => {
    const { event, owner, member } = await setup();
    await setRoles(event, member, "Secretary", "Treasurer");
    await setExtraPermissions(event.slug, (await membership(event, member)).id, ["manage_permission"]);
    await prisma.membership.updateMany({ where: { userId: member.id }, data: { status: "LEFT" } });

    await signInAs(owner);
    const sent = await invite(event, member.phone, "Committee");
    if (sent?.status !== "created") throw new Error("Could not create the invite");
    await signInAs(member);
    await redirectOf(acceptInvitation(sent.token));
    expect(await rolesOf(event, member)).toEqual(["Committee"]);
    expect(await membership(event, member)).toMatchObject({ status: "ACTIVE", extraPermissions: [] });
  });
});

describe("who can change a member's roles", () => {
  test("a Chairperson can give any role but Treasurer, which sees everyone's people", async () => {
    const { event, member } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await setRoles(event, member, "Chairperson", "Committee")).toBeUndefined();
    expect(await rolesOf(event, member)).toEqual(["Chairperson", "Committee"]);
    expect(await setRoles(event, member, "Treasurer")).toEqual({ error: expect.stringContaining("more than you may do") });
    expect(await rolesOf(event, member)).toEqual(["Chairperson", "Committee"]);
  });

  test("a Secretary only Secretary and Member, for giving and for removing", async () => {
    const { event, member } = await setup();
    const collector = await addMember(event, ["Committee", "Member"]);
    await signInAs(await addMember(event, "Secretary"));

    for (const name of ["Chairperson", "Treasurer", "Committee"]) {
      expect(await setRoles(event, member, "Member", name)).toEqual({ error: expect.stringContaining(name) });
    }
    expect(await rolesOf(event, member)).toEqual(["Member"]);
    expect(await setRoles(event, collector, "Member")).toEqual({ error: expect.stringContaining("Committee") });
    expect(await rolesOf(event, collector)).toEqual(["Committee", "Member"]);

    expect(await setRoles(event, member, "Secretary")).toBeUndefined();
    // A role they can't give doesn't stop them changing another beside it.
    expect(await setRoles(event, collector, "Committee", "Secretary")).toBeUndefined();
    expect(await rolesOf(event, collector)).toEqual(["Committee", "Secretary"]);
  });

  test("the refusal names the first few things that are missing", async () => {
    const { event, member } = await setup();
    const manager = await addMember(event, "Member");
    await prisma.membership.updateMany({ where: { userId: manager.id }, data: { extraPermissions: ["manage_member_roles"] } });
    await signInAs(manager);
    expect(await setRoles(event, member, "Committee")).toEqual({
      error: "You can't give or remove Committee. It allows more than you may do: See their own totals, Add guests, Edit their own guests, and 8 more.",
    });
  });

  test.each(["Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event, member } = await setup();
    await signInAs(await addMember(event, roleName));
    await expect(setRoles(event, member, "Secretary")).rejects.toThrow("Not allowed");
    expect(await rolesOf(event, member)).toEqual(["Member"]);
  });

  test("giving permissions alone doesn't include giving roles", async () => {
    const { event, member } = await setup();
    const giver = await addMember(event, "Member");
    await prisma.membership.updateMany({ where: { userId: giver.id }, data: { extraPermissions: ["give_extra_permissions"] } });
    await signInAs(giver);
    await expect(setRoles(event, member, "Member")).rejects.toThrow("Not allowed");
  });

  test("nobody can change their own, nor the owner's", async () => {
    const { event, owner } = await setup();
    const chair = await addMember(event, "Chairperson");
    await signInAs(chair);
    await expect(setRoles(event, chair, "Member")).rejects.toThrow("your own");
    expect(await setRoles(event, owner, "Member")).toEqual({ error: expect.stringContaining("owner") });
    await signInAs(owner);
    await expect(setRoles(event, owner, "Member")).rejects.toThrow("your own");
    expect(await rolesOf(event, owner)).toEqual(["Chairperson"]);
  });
});

describe("refused", () => {
  test("the last role, roles of another event, unknown ones and people who are not members", async () => {
    const { event, member } = await setup();
    const other = await createEvent("Other");
    const id = (await membership(event, member)).id;
    const own = (await roleNamed(event, "Member")).id;
    const theirs = (await roleNamed(other.event, "Treasurer")).id;

    expect(await setMemberRoles(event.slug, id, [])).toEqual({ error: "Choose at least one role." });
    for (const wrong of [theirs, "nope"]) {
      expect(await setMemberRoles(event.slug, id, [own, wrong])).toEqual({ error: expect.stringContaining("no longer exists") });
    }
    await expect(setMemberRoles(event.slug, id, [{ not: "" }] as never)).rejects.toThrow("Invalid");
    await expect(setMemberRoles(event.slug, id, "x" as never)).rejects.toThrow("Invalid");
    expect(await rolesOf(event, member)).toEqual(["Member"]);

    const gone = { error: expect.stringContaining("no longer a member") };
    expect(await setMemberRoles(event.slug, (await membership(other.event, other.owner)).id, [own])).toEqual(gone);
    await prisma.membership.updateMany({ where: { userId: member.id }, data: { status: "LEFT" } });
    expect(await setRoles(event, member, "Secretary")).toEqual(gone);

    await signInAs(other.owner);
    await expect(setRoles(event, member, "Secretary")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(setRoles(event, member, "Secretary"))).toBe("/login");
  });

  test("by the database too: a role of another event, and the same role twice", async () => {
    const { event, member } = await setup();
    const other = await createEvent("Other");
    const membershipId = (await membership(event, member)).id;
    const theirs = (await roleNamed(other.event, "Member")).id;
    const mine = (await roleNamed(event, "Member")).id;
    const link = (roleId: string, eventId: string) => prisma.membershipRole.create({ data: { membershipId, roleId, eventId } });
    await expect(link(theirs, event.id)).rejects.toMatchObject({ code: "P2003" });
    await expect(link(theirs, other.event.id)).rejects.toMatchObject({ code: "P2003" });
    await expect(link(mine, event.id)).rejects.toMatchObject({ code: "P2002" });
  });

  test("deleting a role someone has, while a whole event can still go", async () => {
    const { event } = await setup();
    await expect(prisma.role.delete({ where: { id: (await roleNamed(event, "Member")).id } })).rejects.toThrow();
    await prisma.event.delete({ where: { id: event.id } });
    expect(await prisma.membershipRole.count({ where: { eventId: event.id } })).toBe(0);
  });
});

describe("at the same moment", () => {
  test("a role that gains a permission while it is given out is checked with it", async () => {
    const { event, member } = await setup();
    await signInAs(await addMember(event, "Secretary"));
    const target = await roleNamed(event, "Secretary");

    let giving!: ReturnType<typeof setRoles>;
    await prisma.$transaction(async (tx) => {
      await tx.role.update({ where: { id: target.id }, data: { permissions: { push: "add_contributors" } } });
      // Keep the giver as they are: only the role being given may matter here.
      giving = setRoles(event, member, "Member", "Secretary");
      await expect.poll(waitingForLock, { timeout: 4000 }).toBe(1);
    });
    expect(await giving).toEqual({ error: expect.stringContaining("Add contributors") });
    expect(await rolesOf(event, member)).toEqual(["Member"]);
  });

  test("two people changing one member leave them with one of the two, never none", async () => {
    const { event, member } = await setup();
    await setRoles(event, member, "Secretary", "Treasurer");
    await Promise.all([setRoles(event, member, "Secretary"), setRoles(event, member, "Treasurer")]);
    expect(await rolesOf(event, member)).toHaveLength(1);
  });
});

test("someone with two roles that manage permissions may take it from one, not from the last", async () => {
  const { event } = await setup();
  const chair = await addMember(event, ["Chairperson", "Secretary"]);
  const secretary = await roleNamed(event, "Secretary");
  await changeRolePermissions(event.slug, secretary.id, { added: ["manage_permission"], removed: [] });

  await signInAs(chair);
  expect(await changeRolePermissions(event.slug, secretary.id, { added: [], removed: ["manage_permission"] })).toBeUndefined();
  expect(await changeRolePermissions(event.slug, (await roleNamed(event, "Chairperson")).id, { added: [], removed: ["manage_permission"] })).toEqual({
    error: expect.stringContaining("lock yourself out"),
  });
});
