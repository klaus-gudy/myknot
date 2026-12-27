import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { acceptInvitation, createInvitation } from "@/app/actions/invitations";
import { setExtraPermissions } from "@/app/actions/members";
import { visibleNav } from "@/components/event/nav";
import { getDashboardFigures } from "@/lib/dashboard";
import { requireEventPermission } from "@/lib/event-context";
import { getEventForMember } from "@/lib/events";
import { can, combinePermissions, extraPermissionLabels, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };
type User = { id: string };

const membership = (event: Event, user: User) =>
  prisma.membership.findUniqueOrThrow({
    where: { eventId_userId: { eventId: event.id, userId: user.id } },
    include: { role: true },
  });

const extrasOf = async (event: Event, user: User) => (await membership(event, user)).extraPermissions.sort();

/** Saves the permissions the way a request would, as whoever is signed in. */
const give = async (event: Event, user: User, ...permissions: Permission[]) =>
  setExtraPermissions(event.slug, (await membership(event, user)).id, permissions);

const put = (event: Event, user: User, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { eventId: event.id, userId: user.id }, data: { extraPermissions } });

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

const addContributor = (event: Event) =>
  createContributor(event.slug, undefined, form({ name: "Asha Juma", phone: "", pledge: "" }));

async function setup() {
  const { event, owner } = await createEvent();
  const member = await addMember(event, "Member");
  await signInAs(owner);
  return { event, owner, member };
}

describe("an extra permission", () => {
  test("works in actions, pages, the menu and the dashboard, and the role stays the same", async () => {
    const { event, member } = await setup();
    const colleague = await addMember(event, "Member");
    expect(await give(event, member, "contributions.record")).toBeUndefined();

    await signInAs(member);
    expect(await addContributor(event)).toEqual({ status: "saved" });
    expect(await requireEventPermission(event.slug, "contributions.view")).toMatchObject({ event: { id: event.id } });
    const { me, membership: mine } = (await getEventForMember(event.slug, member.id))!;
    expect(visibleNav(me).map((item) => item.title)).toContain("Contributors");
    expect((await getDashboardFigures(event.id, me)).contributions).toMatchObject({ count: 1 });
    expect(mine.role.name).toBe("Member");

    // Nobody else with the role gets it.
    await signInAs(colleague);
    await expect(addContributor(event)).rejects.toThrow("Not allowed");
  });

  test("to invite lets them invite, but only into roles within their own access", async () => {
    const { event, member } = await setup();
    await give(event, member, "members.invite");
    await signInAs(member);

    const invite = async (name: string) => {
      const role = await prisma.role.findUniqueOrThrow({ where: { eventId_name: { eventId: event.id, name } } });
      return createInvitation(event.slug, undefined, form({ phone: "0712 345 678", roleId: role.id }));
    };
    expect(await invite("Treasurer")).toMatchObject({ status: "error" });
    expect(await invite("Member")).toMatchObject({ status: "created" });
  });

  test("stops working when it is taken away", async () => {
    const { event, member } = await setup();
    await give(event, member, "contributions.record");
    await give(event, member);
    expect(await extrasOf(event, member)).toEqual([]);

    await signInAs(member);
    await expect(addContributor(event)).rejects.toThrow("Not allowed");
  });

  test("works only in the event it was given in", async () => {
    const { event, member } = await setup();
    const other = await createEvent("Other");
    const role = await prisma.role.findFirstOrThrow({ where: { eventId: other.event.id, name: "Member" } });
    await prisma.membership.create({ data: { eventId: other.event.id, userId: member.id, roleId: role.id } });
    await give(event, member, "contributions.record");

    await signInAs(member);
    await expect(addContributor(other.event)).rejects.toThrow("Not allowed");
  });

  test("is gone when someone who left joins again", async () => {
    const { event, owner, member } = await setup();
    await give(event, member, "roles.manage");
    await prisma.membership.updateMany({ where: { userId: member.id }, data: { status: "LEFT" } });

    const role = await membership(event, member);
    await signInAs(owner);
    const invite = await createInvitation(event.slug, undefined, form({ phone: member.phone, roleId: role.roleId }));
    if (invite?.status !== "created") throw new Error("Could not create the invite");
    await signInAs(member);
    await redirectOf(acceptInvitation(invite.token));

    expect(await membership(event, member)).toMatchObject({ status: "ACTIVE", extraPermissions: [] });
  });
});

describe("giving permissions", () => {
  test("a Chairperson can", async () => {
    const { event, member } = await setup();
    await signInAs(await addMember(event, "Chairperson"));
    expect(await give(event, member, "members.invite")).toBeUndefined();
    expect(await extrasOf(event, member)).toEqual(["members.invite"]);
  });

  test.each(["Secretary", "Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event, member } = await setup();
    await signInAs(await addMember(event, roleName));
    await expect(give(event, member, "members.invite")).rejects.toThrow("Not allowed");
    expect(await extrasOf(event, member)).toEqual([]);
  });

  test("nobody can change their own, not even through an extra permission", async () => {
    const { event, member } = await setup();
    await put(event, member, "roles.manage");
    await signInAs(member);
    await expect(give(event, member, "roles.manage", "contributions.record")).rejects.toThrow("Not allowed");
    expect(await extrasOf(event, member)).toEqual(["roles.manage"]);
  });

  test("a permission they lack can be neither given nor taken away", async () => {
    const { event, member } = await setup();
    const giver = await addMember(event, "Secretary");
    await put(event, giver, "roles.manage");
    await put(event, member, "contributions.view");
    await signInAs(giver);

    const refused = { error: expect.stringContaining("have yourself") };
    expect(await give(event, member, "contributions.view", "contributions.record")).toEqual(refused);
    expect(await give(event, member)).toEqual(refused);
    // Leaving it as it is doesn't get in the way of a change they may make.
    expect(await give(event, member, "contributions.view", "members.invite")).toBeUndefined();
    expect(await extrasOf(event, member)).toEqual(["contributions.view", "members.invite"]);
  });

  test("nothing a role already covers is stored, and one given before is kept", async () => {
    const { event } = await setup();
    const treasurer = await addMember(event, "Treasurer");
    await give(event, treasurer, "contributions.record", "members.invite");
    expect(await extrasOf(event, treasurer)).toEqual(["members.invite"]);

    await put(event, treasurer, "contributions.view", "members.invite");
    await give(event, treasurer);
    expect(await extrasOf(event, treasurer)).toEqual(["contributions.view"]);
  });

  test("refuses the owner, people who left, other events, outsiders and made-up permissions", async () => {
    const { event, owner, member } = await setup();
    const chair = await addMember(event, "Chairperson");
    await signInAs(chair);
    expect(await give(event, owner, "members.invite")).toEqual({ error: expect.stringContaining("owner") });

    await expect(give(event, member, "money.print" as Permission)).rejects.toThrow("Invalid");
    // Real, but nothing uses it yet, so it isn't offered.
    await expect(give(event, member, "budget.manage")).rejects.toThrow("Invalid");
    await expect(setExtraPermissions(event.slug, { not: "" } as never, [])).rejects.toThrow("Invalid");

    const other = await createEvent("Other");
    const theirs = await membership(other.event, other.owner);
    expect(await setExtraPermissions(event.slug, theirs.id, ["members.invite"])).toEqual({
      error: expect.stringContaining("no longer a member"),
    });

    await prisma.membership.updateMany({ where: { userId: member.id }, data: { status: "LEFT" } });
    expect(await give(event, member, "members.invite")).toEqual({ error: expect.stringContaining("no longer") });
    expect(await extrasOf(event, member)).toEqual([]);

    await signInAs(other.owner);
    await expect(give(event, chair, "members.invite")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(give(event, chair, "members.invite"))).toBe("/login");
  });
});

test("handling money always comes with seeing contributions", () => {
  expect(can({ isOwner: false, permissions: combinePermissions(["contributions.record"]) }, "contributions.view")).toBe(true);
  expect(extraPermissionLabels(["event.view"], ["contributions.record", "contributions.view"])).toEqual([
    "Handle contributions and money",
  ]);
  expect(extraPermissionLabels(["contributions.view"], ["contributions.view"])).toEqual([]);
});
