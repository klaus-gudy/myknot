import { describe, expect, test } from "vitest";
import { createInvitation, revokeInvitation } from "@/app/actions/invitations";
import { hashToken } from "@/lib/auth/tokens";
import { listPendingInvitations } from "@/lib/invitations";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, createUser, signInAs, signOut } from "./helpers";

const PHONE = "0712 345 678";
type Event = { id: string; slug: string };

async function roleId(event: Event, name: string) {
  const where = { eventId_name: { eventId: event.id, name } };
  return (await prisma.role.findUniqueOrThrow({ where })).id;
}

/** Calls the action the way a request would, with no help from the interface. */
function invite(event: Event, role: string) {
  const form = new FormData();
  form.set("phone", PHONE);
  form.set("roleId", role);
  return createInvitation(event.slug, undefined, form);
}

/** A pending invite created by the owner. The owner is left signed in. */
async function pendingInvite(event: Event, owner: { id: string }) {
  await signInAs(owner);
  const result = await invite(event, await roleId(event, "Member"));
  if (result?.status !== "created") throw new Error("Could not create the invite");
  return prisma.invitation.findUniqueOrThrow({ where: { tokenHash: hashToken(result.token) } });
}

const statusOf = async (id: string) =>
  (await prisma.invitation.findUniqueOrThrow({ where: { id } })).status;

describe("creating an invite", () => {
  test.each([
    ["Chairperson", "Chairperson"],
    ["Secretary", "Member"],
  ])("a %s can invite someone as %s", async (inviter, given) => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, inviter));
    const role = await roleId(event, given);

    expect(await invite(event, role)).toMatchObject({ status: "created", phone: "+255712345678" });
    expect(await prisma.invitation.findMany()).toMatchObject([{ eventId: event.id, roleId: role }]);
  });

  test.each(["Treasurer", "Committee", "Member"])("a %s cannot", async (inviter) => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, inviter));

    await expect(invite(event, await roleId(event, "Member"))).rejects.toThrow("Not allowed");
    expect(await prisma.invitation.count()).toBe(0);
  });

  test.each(["Chairperson", "Treasurer", "Committee"])(
    "a Secretary cannot invite someone as %s",
    async (given) => {
      const { event } = await createEvent();
      await signInAs(await addMember(event, "Secretary"));

      expect(await invite(event, await roleId(event, given))).toMatchObject({
        status: "error",
        fieldErrors: { roleId: expect.stringContaining("more access than your own") },
      });
      expect(await prisma.invitation.count()).toBe(0);
    },
  );

  test("a role from another event is refused, even for the owner", async () => {
    const { event, owner } = await createEvent("First");
    const other = await createEvent("Second");
    await signInAs(owner);

    expect(await invite(event, await roleId(other.event, "Member"))).toMatchObject({
      status: "error",
      fieldErrors: { roleId: "Choose a role." },
    });
    expect(await prisma.invitation.count()).toBe(0);
  });

  test("the owner of another event cannot", async () => {
    const { event } = await createEvent("First");
    const other = await createEvent("Second");
    await signInAs(other.owner);

    await expect(invite(event, await roleId(event, "Member"))).rejects.toThrow("Not a member");
    expect(await prisma.invitation.count()).toBe(0);
  });

  test("a suspended Chairperson cannot", async () => {
    const { event } = await createEvent();
    await signInAs(await addMember(event, "Chairperson", "SUSPENDED"));

    await expect(invite(event, await roleId(event, "Member"))).rejects.toThrow("Not a member");
    expect(await prisma.invitation.count()).toBe(0);
  });

  test("a signed-out visitor is sent to login", async () => {
    const { event } = await createEvent();

    await expect(invite(event, await roleId(event, "Member"))).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/login;/),
    });
    expect(await prisma.invitation.count()).toBe(0);
  });
});

describe("inviting a number that someone else invited", () => {
  test("is refused without the permission to cancel everyone's, and their invite stays", async () => {
    const { event, owner } = await createEvent();
    const { id } = await pendingInvite(event, owner);
    await signInAs(await addMember(event, "Secretary"));

    expect(await invite(event, await roleId(event, "Member"))).toMatchObject({
      status: "error",
      fieldErrors: { phone: expect.stringContaining("already invited") },
    });
    expect(await statusOf(id)).toBe("PENDING");
    expect(await prisma.invitation.count()).toBe(1);
  });

  test("replaces it with the permission, and says whose it was", async () => {
    const { event, owner } = await createEvent();
    await signInAs(await addMember(event, "Secretary"));
    const role = await roleId(event, "Member");
    expect(await invite(event, role)).toMatchObject({ status: "created", replaced: undefined });

    await signInAs(owner);
    expect(await invite(event, role)).toMatchObject({ status: "created", replaced: "Secretary" });
    expect(await listPendingInvitations(event.id)).toMatchObject([{ invitedById: owner.id }]);
  });

  test("works for one's own, for an expired one, and in another event", async () => {
    const { event, owner } = await createEvent("First");
    const { id } = await pendingInvite(event, owner);
    const other = await createEvent("Second");
    await signInAs(await addMember(other.event, "Secretary"));
    expect(await invite(other.event, await roleId(other.event, "Member"))).toMatchObject({ status: "created" });

    await prisma.invitation.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await signInAs(await addMember(event, "Secretary"));
    const role = await roleId(event, "Member");
    for (let i = 0; i < 2; i++) {
      expect(await invite(event, role)).toMatchObject({ status: "created", replaced: undefined });
    }
    expect(await listPendingInvitations(event.id)).toHaveLength(1);
  });

  test("two people inviting it at once make one invite", async () => {
    const { event } = await createEvent();
    const role = await roleId(event, "Member");
    const members = [await addMember(event, "Secretary"), await addMember(event, "Chairperson")];
    const results: ReturnType<typeof invite>[] = [];
    // While the event is held, both have to wait: neither may look and save on its own.
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
      for (const member of members) {
        await signInAs(member);
        results.push(invite(event, role));
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      expect(await prisma.invitation.count()).toBe(0);
    });
    expect((await Promise.all(results)).map((r) => r?.status).toSorted()).toEqual(["created", "error"]);
    expect(await listPendingInvitations(event.id)).toHaveLength(1);
  });
});

describe("revoking an invite", () => {
  test("a Secretary can cancel and see their own, and anyone's only with the permission", async () => {
    const { event, owner } = await createEvent();
    const { id } = await pendingInvite(event, owner);
    const secretary = await addMember(event, "Secretary");
    await signInAs(secretary);
    await revokeInvitation(event.slug, id);
    expect(await statusOf(id)).toBe("PENDING");
    expect(await listPendingInvitations(event.id, secretary.id)).toEqual([]);
    expect(await listPendingInvitations(event.id)).toHaveLength(1);

    await prisma.membership.updateMany({ where: { userId: secretary.id }, data: { extraPermissions: ["cancel_all_invitations"] } });
    await revokeInvitation(event.slug, id);
    expect(await statusOf(id)).toBe("REVOKED");

    // The invite for the same phone replaces the owner's, and is the Secretary's own.
    await prisma.membership.updateMany({ where: { userId: secretary.id }, data: { extraPermissions: [] } });
    await invite(event, await roleId(event, "Member"));
    const [own] = await listPendingInvitations(event.id, secretary.id);
    await revokeInvitation(event.slug, own.id);
    expect(await statusOf(own.id)).toBe("REVOKED");
    await expect(revokeInvitation(event.slug, { not: "" } as never)).rejects.toThrow("Invalid");
  });

  test.each(["Treasurer", "Committee", "Member"])("a %s cannot", async (roleName) => {
    const { event, owner } = await createEvent();
    const { id } = await pendingInvite(event, owner);
    await signInAs(await addMember(event, roleName));

    await expect(revokeInvitation(event.slug, id)).rejects.toThrow("Not allowed");
    expect(await statusOf(id)).toBe("PENDING");
  });

  test("the owner of another event cannot, through either event", async () => {
    const { event, owner } = await createEvent("First");
    const other = await createEvent("Second");
    const { id } = await pendingInvite(event, owner);
    await signInAs(other.owner);

    await expect(revokeInvitation(event.slug, id)).rejects.toThrow("Not a member");
    // Allowed to revoke in their own event, but the id belongs to another one.
    await revokeInvitation(other.event.slug, id);
    expect(await statusOf(id)).toBe("PENDING");
  });

  test("a stranger or signed-out visitor cannot", async () => {
    const { event, owner } = await createEvent();
    const { id } = await pendingInvite(event, owner);
    await signInAs(await createUser());
    await expect(revokeInvitation(event.slug, id)).rejects.toThrow("Not a member");

    signOut();
    await expect(revokeInvitation(event.slug, id)).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/login;/),
    });
    expect(await statusOf(id)).toBe("PENDING");
  });
});
