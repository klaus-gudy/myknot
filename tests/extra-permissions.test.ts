import { describe, expect, test } from "vitest";
import { createContributor } from "@/app/actions/contributors";
import { acceptInvitation, createInvitation } from "@/app/actions/invitations";
import { setExtraPermissions } from "@/app/actions/members";
import { visibleNav } from "@/components/event/nav";
import { getDashboardFigures } from "@/lib/dashboard";
import { requireContributorView } from "@/lib/event-context";
import { getEventForMember } from "@/lib/events";
import { WITH_ROLES, visibleExtras } from "@/lib/member-roles";
import { can, combinePermissions, personalPermissions, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, joinAs, redirectOf, roleNamed, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };
type User = { id: string };

const membership = (event: Event, user: User) =>
  prisma.membership.findUniqueOrThrow({
    where: { eventId_userId: { eventId: event.id, userId: user.id } },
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
  createContributor(event.slug, undefined, form({ name: "Asha Juma", phone: "", pledge: "1,000" }));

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
    expect(await give(event, member, "handle_contribution")).toBeUndefined();

    await signInAs(member);
    expect(await addContributor(event)).toEqual({ status: "saved" });
    expect(await requireContributorView(event.slug)).toMatchObject({ event: { id: event.id } });
    const { me, roleNames } = (await getEventForMember(event.slug, member.id))!;
    expect(visibleNav(me).map((item) => item.title)).toContain("Contributors");
    expect((await getDashboardFigures(event.id, me)).contributions).toMatchObject({ count: 1 });
    expect(roleNames).toBe("Member");

    // Nobody else with the role gets it.
    await signInAs(colleague);
    await expect(addContributor(event)).rejects.toThrow("Not allowed");
  });

  test("to invite lets them invite, but only into roles within their own access", async () => {
    const { event, member } = await setup();
    await give(event, member, "invite_members");
    await signInAs(member);

    const invite = async (name: string) => {
      const role = await roleNamed(event, name);
      return createInvitation(event.slug, undefined, form({ phone: "0712 345 678", roleId: role.id }));
    };
    expect(await invite("Treasurer")).toMatchObject({ status: "error" });
    expect(await invite("Member")).toMatchObject({ status: "created" });
  });

  test("is shown only to those who may see roles", async () => {
    const { event, owner, member } = await setup();
    await put(event, member, "see_all_contributions");
    const theirs = await prisma.membership.findFirstOrThrow({
      where: { eventId: event.id, userId: member.id },
      include: WITH_ROLES,
    });
    const shownTo = async (user: User) => visibleExtras((await getEventForMember(event.slug, user.id))!.me, theirs);

    // The Secretary may change roles, but not extras.
    for (const roleName of ["Secretary", "Treasurer", "Committee", "Member"]) {
      expect(await shownTo(await addMember(event, roleName))).toEqual([]);
    }
    const viewer = await addMember(event, "Member");
    await put(event, viewer, "view_roles");
    const manager = await addMember(event, "Member");
    await put(event, manager, "manage_permission");
    for (const user of [owner, await addMember(event, "Chairperson"), viewer, manager]) {
      expect(await shownTo(user)).toEqual(["see_all_contributions"]);
    }
  });

  test("stops working when it is taken away", async () => {
    const { event, member } = await setup();
    await give(event, member, "handle_contribution");
    await give(event, member);
    expect(await extrasOf(event, member)).toEqual([]);

    await signInAs(member);
    await expect(addContributor(event)).rejects.toThrow("Not allowed");
  });

  test("works only in the event it was given in", async () => {
    const { event, member } = await setup();
    const other = await createEvent("Other");
    await joinAs(other.event, member, "Member");
    await give(event, member, "handle_contribution");

    await signInAs(member);
    await expect(addContributor(other.event)).rejects.toThrow("Not allowed");
  });

  test("is gone when someone who left joins again", async () => {
    const { event, owner, member } = await setup();
    await give(event, member, "manage_permission");
    await prisma.membership.updateMany({ where: { userId: member.id }, data: { status: "LEFT" } });

    const role = await roleNamed(event, "Member");
    await signInAs(owner);
    const invite = await createInvitation(event.slug, undefined, form({ phone: member.phone, roleId: role.id }));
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
    expect(await give(event, member, "invite_members")).toBeUndefined();
    expect(await extrasOf(event, member)).toEqual(["invite_members"]);
  });

  test.each(["Secretary", "Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event, member } = await setup();
    await signInAs(await addMember(event, roleName));
    await expect(give(event, member, "invite_members")).rejects.toThrow("Not allowed");
    expect(await extrasOf(event, member)).toEqual([]);
  });

  test("nobody can change their own, not even through an extra permission", async () => {
    const { event, member } = await setup();
    await put(event, member, "manage_permission");
    await signInAs(member);
    await expect(give(event, member, "manage_permission", "handle_contribution")).rejects.toThrow("Not allowed");
    expect(await extrasOf(event, member)).toEqual(["manage_permission"]);
  });

  test("a permission they lack can be neither given nor taken away", async () => {
    const { event, member } = await setup();
    const giver = await addMember(event, "Secretary");
    await put(event, giver, "manage_permission");
    await put(event, member, "see_all_contributions");
    await signInAs(giver);

    const refused = { error: expect.stringContaining("have yourself") };
    expect(await give(event, member, "see_all_contributions", "handle_contribution")).toEqual(refused);
    expect(await give(event, member)).toEqual(refused);
    // Leaving it as it is doesn't get in the way of a change they may make.
    expect(await give(event, member, "see_all_contributions", "invite_members")).toBeUndefined();
    expect(await extrasOf(event, member)).toEqual(["invite_members", "see_all_contributions"]);
  });

  test("nothing a role already covers is stored, and one given before is kept", async () => {
    const { event } = await setup();
    const treasurer = await addMember(event, "Treasurer");
    await give(event, treasurer, "handle_contribution", "invite_members");
    expect(await extrasOf(event, treasurer)).toEqual(["invite_members"]);

    await put(event, treasurer, "see_all_contributions", "invite_members");
    await give(event, treasurer);
    expect(await extrasOf(event, treasurer)).toEqual(["see_all_contributions"]);
  });

  test("refuses the owner, people who left, other events, outsiders and made-up permissions", async () => {
    const { event, owner, member } = await setup();
    const chair = await addMember(event, "Chairperson");
    await signInAs(chair);
    expect(await give(event, owner, "invite_members")).toEqual({ error: expect.stringContaining("owner") });

    await expect(give(event, member, "money.print" as Permission)).rejects.toThrow("Invalid");
    // Real, but nothing uses it yet, so it isn't offered.
    await expect(give(event, member, "manage_budget")).rejects.toThrow("Invalid");
    await expect(setExtraPermissions(event.slug, { not: "" } as never, [])).rejects.toThrow("Invalid");

    const other = await createEvent("Other");
    const theirs = await membership(other.event, other.owner);
    expect(await setExtraPermissions(event.slug, theirs.id, ["invite_members"])).toEqual({
      error: expect.stringContaining("no longer a member"),
    });

    await prisma.membership.updateMany({ where: { userId: member.id }, data: { status: "LEFT" } });
    expect(await give(event, member, "invite_members")).toEqual({ error: expect.stringContaining("no longer") });
    expect(await extrasOf(event, member)).toEqual([]);

    await signInAs(other.owner);
    await expect(give(event, chair, "invite_members")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(give(event, chair, "invite_members"))).toBe("/login");
  });
});

test("handling money always comes with seeing contributions", () => {
  expect(can({ isOwner: false, permissions: combinePermissions(["handle_contribution"]) }, "see_all_contributions")).toBe(true);
  expect(personalPermissions(["view_event"], ["handle_contribution", "see_all_contributions"])).toEqual([
    "handle_contribution",
  ]);
  expect(personalPermissions(["see_all_contributions"], ["see_all_contributions"])).toEqual([]);
});
