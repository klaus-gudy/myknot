import { describe, expect, test } from "vitest";
import {
  acceptInvitation,
  createInvitation,
  declineInvitation,
  revokeInvitation,
} from "@/app/actions/invitations";
import { hashToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/prisma";
import { createEvent, createUser, redirectOf, signInAs, signOut } from "./helpers";

type Event = { id: string; slug: string };
type User = { id: string; phone: string };

/** Sends an invite as the owner and returns its link token. Leaves the owner signed in. */
async function sendInvite(event: Event, owner: User, phone: string, roleName = "Treasurer") {
  await signInAs(owner);
  const role = await prisma.role.findUniqueOrThrow({
    where: { eventId_name: { eventId: event.id, name: roleName } },
  });
  const form = new FormData();
  form.set("phone", phone);
  form.set("roleId", role.id);
  const result = await createInvitation(event.slug, undefined, form);
  if (result?.status !== "created") throw new Error("Could not create the invite");
  return result.token;
}

const findInvite = (token: string) =>
  prisma.invitation.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });

const membershipsOf = (event: Event, user: User) =>
  prisma.membership.findMany({
    where: { eventId: event.id, userId: user.id },
    include: { roles: { select: { role: { select: { name: true } } } } },
  });

async function countWaitingForLock() {
  const rows = await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return rows.length;
}

async function setup() {
  const { event, owner } = await createEvent();
  const invitee = await createUser("Invitee");
  const token = await sendInvite(event, owner, invitee.phone);
  return { event, owner, invitee, token };
}

/** Tries to accept, and checks it only led back to the invite page. */
async function expectRefused(event: Event, user: User, token: string) {
  await signInAs(user);
  expect(await redirectOf(acceptInvitation(token))).toBe(`/invite/${token}`);
  expect(await membershipsOf(event, user)).toEqual([]);
}

describe("accepting an invite", () => {
  test("gives the invited role and opens the event", async () => {
    const { event, owner, invitee, token } = await setup();
    await signInAs(invitee);

    expect(await redirectOf(acceptInvitation(token))).toBe(`/e/${event.slug}`);
    expect(await membershipsOf(event, invitee)).toMatchObject([
      { status: "ACTIVE", roles: [{ role: { name: "Treasurer" } }], invitedById: owner.id },
    ]);
    expect(await findInvite(token)).toMatchObject({ status: "ACCEPTED", acceptedById: invitee.id });
  });

  test("twice at the same moment creates one membership", async () => {
    const { event, invitee, token } = await setup();
    await signInAs(invitee);

    await Promise.all([redirectOf(acceptInvitation(token)), redirectOf(acceptInvitation(token))]);
    expect(await membershipsOf(event, invitee)).toHaveLength(1);
  });

  test("gives the default role if the invited role was deleted", async () => {
    const { event, invitee, token } = await setup();
    await prisma.role.delete({ where: { eventId_name: { eventId: event.id, name: "Treasurer" } } });
    await signInAs(invitee);

    await redirectOf(acceptInvitation(token));
    expect(await membershipsOf(event, invitee)).toMatchObject([{ roles: [{ role: { name: "Member" } }] }]);
  });

  test("a new invite lets someone who left rejoin, with the new role", async () => {
    const { event, owner, invitee, token } = await setup();
    await signInAs(invitee);
    await redirectOf(acceptInvitation(token));
    await prisma.membership.updateMany({ where: { userId: invitee.id }, data: { status: "LEFT" } });

    const second = await sendInvite(event, owner, invitee.phone, "Secretary");
    await signInAs(invitee);
    await redirectOf(acceptInvitation(second));
    expect(await membershipsOf(event, invitee)).toMatchObject([
      { status: "ACTIVE", roles: [{ role: { name: "Secretary" } }] },
    ]);
  });
});

describe("an invite that can't be accepted", () => {
  test("expired", async () => {
    const { event, invitee, token } = await setup();
    await prisma.invitation.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await expectRefused(event, invitee, token);
  });

  test("revoked", async () => {
    const { event, invitee, token } = await setup();
    await revokeInvitation(event.slug, (await findInvite(token)).id);
    await expectRefused(event, invitee, token);
  });

  test("revoked at the very moment it is accepted", async () => {
    const { event, invitee, token } = await setup();
    await signInAs(invitee);

    // Hold an uncommitted revoke, so accepting still reads the invite as
    // pending and then has to wait for this transaction to finish.
    let accepting!: Promise<string>;
    await prisma.$transaction(async (tx) => {
      await tx.invitation.updateMany({ data: { status: "REVOKED" } });
      accepting = redirectOf(acceptInvitation(token));
      await expect.poll(() => countWaitingForLock(), { timeout: 4000 }).toBe(1);
    });

    expect(await accepting).toBe(`/invite/${token}`);
    expect(await membershipsOf(event, invitee)).toEqual([]);
    // Otherwise "/" would send them to an event they can't open.
    expect(await prisma.session.findFirst({ where: { userId: invitee.id } })).toMatchObject({
      activeEventId: null,
    });
  });

  test("declined", async () => {
    const { event, invitee, token } = await setup();
    await signInAs(invitee);
    await redirectOf(declineInvitation(token));
    expect((await findInvite(token)).status).toBe("DECLINED");
    await expectRefused(event, invitee, token);
  });

  test("already used, even by the person who used it and then left", async () => {
    const { event, invitee, token } = await setup();
    await signInAs(invitee);
    await redirectOf(acceptInvitation(token));
    await prisma.membership.updateMany({ where: { userId: invitee.id }, data: { status: "LEFT" } });

    expect(await redirectOf(acceptInvitation(token))).toBe(`/invite/${token}`);
    expect(await membershipsOf(event, invitee)).toMatchObject([{ status: "LEFT" }]);
  });

  test("replaced by a newer invite to the same number", async () => {
    const { event, owner, invitee, token: older } = await setup();
    const newer = await sendInvite(event, owner, invitee.phone);

    await expectRefused(event, invitee, older);
    expect(await redirectOf(acceptInvitation(newer))).toBe(`/e/${event.slug}`);
  });

  test("sent to another number: can be neither accepted nor declined", async () => {
    const { event, token } = await setup();
    const stranger = await createUser("Stranger");

    await expectRefused(event, stranger, token);
    expect(await redirectOf(declineInvitation(token))).toBe(`/invite/${token}`);
    expect((await findInvite(token)).status).toBe("PENDING");
  });

  test("signed out: goes to login with the invite kept", async () => {
    const { token } = await setup();
    signOut();
    expect(await redirectOf(acceptInvitation(token))).toBe(`/login?invite=${token}`);
    expect((await findInvite(token)).status).toBe("PENDING");
  });
});
