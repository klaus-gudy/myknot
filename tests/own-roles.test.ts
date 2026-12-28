import { describe, expect, test } from "vitest";
import { acceptInvitation, createInvitation } from "@/app/actions/invitations";
import { setMemberRoles } from "@/app/actions/members";
import { changeRolePermissions, createRole, deleteRole, renameRole } from "@/app/actions/roles";
import { hashToken } from "@/lib/auth/tokens";
import { getEventForMember } from "@/lib/events";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkDelete } from "@/lib/roles";
import { addMember, createEvent, createUser, redirectOf, roleNamed, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };

const named = (name: string) => {
  const form = new FormData();
  form.set("name", name);
  return form;
};
/** Creates a role the way a request would. Gives the path it opens, or the refusal. */
const create = (event: Event, name: string) => redirectOf(createRole(event.slug, undefined, named(name)));
const refusedCreate = (event: Event, name: string) => createRole(event.slug, undefined, named(name));
const rename = async (event: Event, from: string, to: string) =>
  renameRole(event.slug, (await roleNamed(event, from)).id, undefined, named(to));
const remove = async (event: Event, name: string) => deleteRole(event.slug, (await roleNamed(event, name)).id);

const namesOf = async (event: Event) =>
  (await prisma.role.findMany({ where: { eventId: event.id } })).map((r) => r.name).sort();
const DEFAULTS = ["Chairperson", "Committee", "Member", "Secretary", "Treasurer"];

const giveExtra = (user: { id: string }, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

const waitingForLock = async () =>
  (await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`).length;

async function setup() {
  const { event, owner } = await createEvent();
  await signInAs(owner);
  return { event, owner };
}

/** Invites someone as the owner, who stays signed in. */
async function invite(event: Event, roleName: string) {
  const invitee = await createUser("Invitee");
  const form = new FormData();
  form.set("phone", invitee.phone);
  form.set("roleId", (await roleNamed(event, roleName)).id);
  const sent = await createInvitation(event.slug, undefined, form);
  if (sent?.status !== "created") throw new Error("Could not create the invite");
  return { invitee, token: sent.token };
}

describe("creating a role", () => {
  test("opens it, with no permissions, ready to use", async () => {
    const { event } = await setup();
    const member = await addMember(event, "Member");
    const path = await create(event, "  Gate \n cashier ");
    const role = await roleNamed(event, "Gate cashier");
    expect(path).toBe(`/e/${event.slug}/roles/${role.id}`);
    // Seeing the event is what every member can do.
    expect(role).toMatchObject({ permissions: ["view_event"], isDefault: false });

    await changeRolePermissions(event.slug, role.id, { added: ["handle_contribution"], removed: [] });
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: member.id } });
    expect(await setMemberRoles(event.slug, membership.id, [role.id])).toBeUndefined();
    expect(await getEventForMember(event.slug, member.id)).toMatchObject({
      roleNames: "Gate cashier",
      me: { permissions: expect.arrayContaining(["handle_contribution"]) },
    });
  });

  test("needs a name of its own, whatever the capitals", async () => {
    const { event } = await setup();
    for (const name of ["", "x", "x".repeat(41)]) {
      expect(await refusedCreate(event, name)).toMatchObject({ status: "error", error: expect.stringContaining("between 2 and 40") });
    }
    expect(await refusedCreate(event, " treasurer")).toEqual({
      status: "error",
      error: "There is already a role called Treasurer.",
      name: "treasurer",
    });
    expect(await namesOf(event)).toEqual(DEFAULTS);
    // Another event may use the same name.
    const other = await createEvent("Other");
    await signInAs(other.owner);
    await create(other.event, "Cashier");
  });

  test("while someone else adds the same name is refused", async () => {
    const { event } = await setup();
    let creating!: ReturnType<typeof refusedCreate>;
    await prisma.$transaction(async (tx) => {
      // Someone else, halfway through adding it.
      await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
      await tx.role.create({ data: { eventId: event.id, name: "Cashier", permissions: [] } });
      creating = refusedCreate(event, "cashier");
      await expect.poll(waitingForLock, { timeout: 4000 }).toBe(1);
    });
    expect(await creating).toMatchObject({ status: "error", error: "There is already a role called Cashier." });
  });
});

describe("renaming a role", () => {
  test("keeps its permissions and members", async () => {
    const { event } = await setup();
    const member = await addMember(event, "Treasurer");
    const before = await roleNamed(event, "Treasurer");
    expect(await rename(event, "Treasurer", "Finance lead")).toEqual({ status: "saved" });
    expect(await roleNamed(event, "Finance lead")).toMatchObject({ id: before.id, permissions: before.permissions });
    expect(await getEventForMember(event.slug, member.id)).toMatchObject({ roleNames: "Finance lead" });
  });

  test("may change only the capitals, but not take another role's name", async () => {
    const { event } = await setup();
    expect(await rename(event, "Treasurer", "TREASURER")).toEqual({ status: "saved" });
    expect(await rename(event, "Secretary", "Treasurer")).toMatchObject({ status: "error", error: expect.stringContaining("already") });
  });
});

describe("deleting a role", () => {
  test("nobody has", async () => {
    const { event } = await setup();
    expect(await redirectOf(remove(event, "Treasurer"))).toBe(`/e/${event.slug}/roles`);
    expect(await namesOf(event)).toEqual(DEFAULTS.filter((name) => name !== "Treasurer"));
  });

  test("is refused for the default role, and while someone has it", async () => {
    const { event } = await setup();
    expect(await remove(event, "Member")).toEqual({ error: expect.stringContaining("default role") });
    await addMember(event, ["Secretary", "Treasurer"]);
    await addMember(event, "Committee", "SUSPENDED");
    for (const name of ["Treasurer", "Committee", "Chairperson"]) {
      expect(await remove(event, name)).toEqual({ error: expect.stringContaining("1 member still has this role") });
    }
    expect(await namesOf(event)).toEqual(DEFAULTS);
  });

  test("isn't stopped by someone who left, who gets a new role when invited back", async () => {
    const { event } = await setup();
    const gone = await addMember(event, "Treasurer", "LEFT");
    await redirectOf(remove(event, "Treasurer"));

    const form = new FormData();
    form.set("phone", gone.phone);
    form.set("roleId", (await roleNamed(event, "Committee")).id);
    const sent = await createInvitation(event.slug, undefined, form);
    if (sent?.status !== "created") throw new Error("Could not create the invite");
    await signInAs(gone);
    await redirectOf(acceptInvitation(sent.token));
    expect(await getEventForMember(event.slug, gone.id)).toMatchObject({ roleNames: "Committee" });
  });

  test("makes invites waiting with it give the default role", async () => {
    const { event } = await setup();
    const { invitee, token } = await invite(event, "Treasurer");
    const id = (await roleNamed(event, "Treasurer")).id;
    const owner = { isOwner: true, permissions: [] };
    expect(await checkDelete(prisma, owner, event.id, id)).toEqual({ refused: undefined, invites: 1, invitesWillGive: "Member" });
    await redirectOf(remove(event, "Treasurer"));
    await signInAs(invitee);
    await redirectOf(acceptInvitation(token));
    expect(await getEventForMember(event.slug, invitee.id)).toMatchObject({ roleNames: "Member" });
  });

  test("can't turn an open invite into more than the person deleting may do", async () => {
    const { event } = await setup();
    await changeRolePermissions(event.slug, (await roleNamed(event, "Member")).id, { added: ["see_all_contributions"], removed: [] });
    await create(event, "Helper");
    const { token } = await invite(event, "Helper");
    const manager = await addMember(event, "Secretary");
    await prisma.membership.updateMany({ where: { userId: manager.id }, data: { extraPermissions: ["manage_permission"] } });
    await signInAs(manager);
    expect(await remove(event, "Helper")).toEqual({
      error: "Open invites with this role would give Member instead, which allows more than you may do: See everyone's contributions.",
    });
    // Without the invite nothing is given out.
    await prisma.invitation.update({ where: { tokenHash: hashToken(token) }, data: { status: "REVOKED" } });
    expect(await redirectOf(remove(event, "Helper"))).toBe(`/e/${event.slug}/roles`);
  });

  test("while an invite with it is being accepted leaves the invite open", async () => {
    const { event } = await setup();
    const { invitee, token } = await invite(event, "Treasurer");
    const role = await roleNamed(event, "Treasurer");
    await signInAs(invitee);

    let accepting!: Promise<string>;
    await prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id: role.id } });
      accepting = redirectOf(acceptInvitation(token));
      await expect.poll(waitingForLock, { timeout: 4000 }).toBe(1);
    });
    expect(await accepting).toBe(`/invite/${token}`);
    expect(await prisma.invitation.findUnique({ where: { tokenHash: hashToken(token) } })).toMatchObject({ status: "PENDING" });
    expect(await getEventForMember(event.slug, invitee.id)).toBeNull();

    expect(await redirectOf(acceptInvitation(token))).toBe(`/e/${event.slug}`);
    expect(await getEventForMember(event.slug, invitee.id)).toMatchObject({ roleNames: "Member" });
  });

  test("while it is being given to someone is refused", async () => {
    const { event } = await setup();
    const member = await addMember(event, "Member");
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: member.id } });
    const role = await roleNamed(event, "Treasurer");

    let deleting!: ReturnType<typeof deleteRole>;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Role" WHERE "id" = ${role.id} FOR SHARE`;
      await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id, eventId: event.id } });
      deleting = deleteRole(event.slug, role.id);
      await expect.poll(waitingForLock, { timeout: 4000 }).toBe(1);
    });
    expect(await deleting).toEqual({ error: expect.stringContaining("still has this role") });
  });

  test("needs every permission it holds", async () => {
    const { event } = await setup();
    const manager = await addMember(event, "Member");
    await giveExtra(manager, "manage_permission", "invite_members", "manage_member_roles");
    await signInAs(manager);
    // Names one that is on no screen, too.
    expect(await remove(event, "Secretary")).toEqual({ error: "This role allows more than you may do: Manage tasks." });
    await create(event, "Helper");
    expect(await redirectOf(remove(event, "Helper"))).toBe(`/e/${event.slug}/roles`);
  });
});

describe("who can create, rename and delete roles", () => {
  test("a Chairperson can", async () => {
    const { event } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    await create(event, "Cashier");
    expect(await rename(event, "Cashier", "Gate cashier")).toEqual({ status: "saved" });
    await redirectOf(remove(event, "Gate cashier"));
    expect(await namesOf(event)).toEqual(DEFAULTS);
  });

  test.each(["Secretary", "Treasurer", "Committee", "Member"])("a %s cannot, not even with view_roles", async (roleName) => {
    const { event } = await setup();
    const member = await addMember(event, roleName);
    await giveExtra(member, "view_roles");
    await signInAs(member);
    await expect(refusedCreate(event, "Cashier")).rejects.toThrow("Not allowed");
    await expect(rename(event, "Member", "Guest")).rejects.toThrow("Not allowed");
    await expect(remove(event, "Chairperson")).rejects.toThrow("Not allowed");
    expect(await namesOf(event)).toEqual(DEFAULTS);
  });

  test("not in another event, nor from outside", async () => {
    const { event } = await setup();
    const other = await createEvent("Other");
    const theirs = (await roleNamed(other.event, "Treasurer")).id;
    const gone = expect.stringContaining("no longer exists");
    expect(await renameRole(event.slug, theirs, undefined, named("Taken over"))).toMatchObject({ status: "error", error: gone });
    expect(await deleteRole(event.slug, theirs)).toEqual({ error: gone });
    await expect(deleteRole(event.slug, { not: "" } as never)).rejects.toThrow("Invalid");
    expect(await namesOf(other.event)).toEqual(DEFAULTS);

    await signInAs(other.owner);
    await expect(refusedCreate(event, "Cashier")).rejects.toThrow("Not a member");
    signOut();
    expect(await create(event, "Cashier")).toBe("/login");
  });
});
