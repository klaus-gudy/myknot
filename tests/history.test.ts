import { beforeEach, describe, expect, test } from "vitest";
import { createBudgetItem } from "@/app/actions/budget";
import { createContributor, deleteContributor, updateContributor } from "@/app/actions/contributors";
import { saveDetails } from "@/app/actions/details";
import { createInvitation } from "@/app/actions/invitations";
import { removeMember, setExtraPermissions, setMemberRoles } from "@/app/actions/members";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { submitPledge } from "@/app/actions/pledges";
import { getEventForMember } from "@/lib/events";
import { AREAS, KINDS, pageOfHistory } from "@/lib/history";
import { personFor } from "@/lib/payments";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, roleNamed, signInAs } from "./helpers";

type User = { id: string };
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const LINK = "abcdefgh12345678";
const LIST = { search: "", page: 1, pageSize: 50 };

let event: Awaited<ReturnType<typeof createEvent>>["event"];
let owner: User;
beforeEach(async () => void ({ event, owner } = await createEvent()));

const give = (user: User, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });
const membershipOf = async (user: User) => (await prisma.membership.findFirstOrThrow({ where: { userId: user.id } })).id;
const history = async (area?: string) => (await pageOfHistory(event.id, LIST, area)).entries;

describe("changing a pledge", () => {
  const change = (id: string, pledge: string, reason?: string) =>
    updateContributor(event.slug, id, undefined, form({ name: "Asha", phone: "0712 000 001", pledge, ...(reason && { reason }) }));

  test("needs a reason once there was one, and shows on the person's page", async () => {
    await signInAs(owner);
    await createContributor(event.slug, undefined, form({ name: "Asha", phone: "0712 000 001", pledge: "50,000" }));
    const { id } = await prisma.contributor.findFirstOrThrow();

    expect(await change(id, "30,000")).toMatchObject({ status: "error", fieldErrors: { reason: expect.stringContaining("reason") } });
    expect(await prisma.contributor.findFirstOrThrow()).toMatchObject({ pledgeAmount: 50_000 });
    expect(await change(id, "50,000")).toMatchObject({ status: "saved" });
    expect(await change(id, "30,000", "Lost their job")).toMatchObject({ status: "saved" });

    const { me } = (await getEventForMember(event.slug, owner.id))!;
    const found = await personFor(me, event.id, id);
    expect(found!.pledgeHistory).toMatchObject([
      { who: "Owner", reason: "Lost their job", changes: [{ what: "Pledge", before: "TZS 50,000", after: "TZS 30,000" }] },
      { title: "Added Asha", changes: [{ what: "Pledge", before: null, after: "TZS 50,000" }] },
    ]);
  });

  test("needs none for a first pledge, or through a link", async () => {
    await signInAs(owner);
    const { id } = await prisma.contributor.create({ data: { eventId: event.id, name: "Asha", phone: "+255712000001", collectorId: owner.id } });
    expect(await change(id, "20,000")).toMatchObject({ status: "saved" });
    await prisma.pledgeLink.create({ data: { eventId: event.id, userId: owner.id, code: LINK } });
    expect(await submitPledge(LINK, undefined, form({ name: "Asha M", phone: "0712000001", amount: "25,000" }))).toEqual({ status: "sent" });
    expect(await history()).toMatchObject([
      {
        title: "Asha pledged through a link",
        who: null,
        changes: [{ before: "TZS 20,000", after: "TZS 25,000" }, { what: "Name typed", after: "Asha M" }],
      },
      { title: "Changed the pledge of Asha", reason: null },
    ]);
  });
});

test("the history tells what was changed everywhere, and nothing of another event", async () => {
  await signInAs(owner);
  const other = await createEvent("Other");
  const member = await addMember(event, "Member");
  const { slug } = event;
  await createContributor(slug, undefined, form({ name: "Asha", phone: "0712 000 001", pledge: "50,000" }));
  const { id } = await prisma.contributor.findFirstOrThrow();
  await recordPayment(slug, id, crypto.randomUUID(), undefined, form({ amount: "10,000" }));
  const payment = await prisma.payment.findFirstOrThrow();
  await voidPayment(slug, payment.id, undefined, form({ reason: "Wrong person" }));
  await createBudgetItem(slug, undefined, form({ name: "Hall", planned: "1,000,000" }));
  await saveDetails(slug, undefined, form({ weddingDate: "2027-05-01", language: "SW" }));
  await saveDetails(slug, undefined, form({ weddingDate: "2027-06-01", language: "SW" }));
  await saveDetails(slug, undefined, form({ weddingDate: "2027-06-01", language: "SW" }));
  await setMemberRoles(slug, await membershipOf(member), [(await roleNamed(event, "Treasurer")).id]);
  await setExtraPermissions(slug, await membershipOf(member), ["invite_members"]);
  await createInvitation(slug, undefined, form({ phone: "0755 000 009", roleId: (await roleNamed(event, "Member")).id }));

  const all = await history();
  expect(all.map((entry) => entry.title).reverse()).toEqual([
    "Added Asha",
    "Recorded a payment from Asha",
    "Voided a payment from Asha",
    "Added Hall to the budget",
    "Changed the wedding details",
    "Changed the wedding details",
    "Changed the roles of Member",
    "Changed the extra permissions of Member",
    "Invited someone as Member",
  ]);
  expect(await history("Wedding details")).toMatchObject([
    { changes: [{ what: "Date", before: "2027-05-01", after: "2027-06-01" }] },
    { changes: [{ what: "Date", before: null, after: "2027-05-01" }] },
  ]);
  expect((await history("Committee and roles"))[2].changes).toEqual([
    { what: "Added", before: null, after: "Treasurer" },
    { what: "Removed", before: null, after: "Member" },
  ]);
  expect(JSON.stringify(all)).not.toMatch(/255/);
  expect((await pageOfHistory(event.id, { ...LIST, search: "wrong per" })).matches).toBe(1);
  expect((await pageOfHistory(other.event.id, LIST)).total).toBe(0);

  await deleteContributor(slug, id);
  expect(await prisma.contributor.count()).toBe(1); // it has a payment, though a voided one
  expect((await history()).length).toBe(all.length);
  expect(AREAS.length).toBeLessThan(Object.keys(KINDS).length);
});

test("a deleted person stays in the history, without their phone", async () => {
  await signInAs(owner);
  await createContributor(event.slug, undefined, form({ name: "Asha", phone: "0712 000 001", pledge: "50,000" }));
  const { id } = await prisma.contributor.findFirstOrThrow();
  await updateContributor(event.slug, id, undefined, form({ name: "Asha", phone: "0712 000 002", pledge: "50,000" }));
  await deleteContributor(event.slug, id);
  const entries = await history();
  expect(entries.map((e) => e.title)).toEqual(["Deleted Asha", "Changed Asha", "Added Asha"]);
  expect(entries[1].changes).toEqual([{ what: "Phone number", before: null, after: "changed" }]);
  expect(entries[0].changes).toEqual([{ what: "Pledge", before: "TZS 50,000", after: null }]);
});

describe("removing a member", () => {
  test("ends their access, link and invites, and gives their people to someone else", async () => {
    const juma = await addMember(event, "Committee");
    const neema = await addMember(event, "Chairperson");
    await prisma.contributor.create({ data: { eventId: event.id, name: "Asha", pledgeAmount: 5_000, collectorId: juma.id } });
    await prisma.pledgeLink.create({ data: { eventId: event.id, userId: juma.id, code: LINK } });
    await prisma.invitation.create({
      data: { eventId: event.id, phone: "+255712000009", tokenHash: "x", invitedById: juma.id, expiresAt: new Date(Date.now() + 1e9) },
    });
    await signInAs(owner);
    expect(await removeMember(event.slug, await membershipOf(juma), neema.id)).toBeUndefined();

    expect(await getEventForMember(event.slug, juma.id)).toBeNull();
    expect(await prisma.contributor.findFirstOrThrow()).toMatchObject({ collectorId: neema.id });
    expect(await prisma.pledgeLink.findFirstOrThrow()).toMatchObject({ offAt: expect.any(Date) });
    expect(await prisma.invitation.findFirstOrThrow()).toMatchObject({ status: "REVOKED" });
    expect(await submitPledge(LINK, undefined, form({ name: "Late", phone: "0712000001", amount: "25,000" }))).toMatchObject({ status: "error" });
    expect(await history()).toMatchObject([
      { title: "Removed Committee", changes: [{ what: "Roles", before: "Committee" }, { what: "Their 1 person", after: "Chairperson" }] },
    ]);
  });

  test("needs the permission, and never takes out the owner, oneself or someone above", async () => {
    const helper = await addMember(event, "Committee");
    const chair = await addMember(event, "Chairperson");
    const member = await addMember(event, "Member");
    await prisma.contributor.create({ data: { eventId: event.id, name: "Asha", pledgeAmount: 5_000, collectorId: member.id } });
    await signInAs(helper);
    const remove = async (user: User, giveTo: string | null = null) => removeMember(event.slug, await membershipOf(user), giveTo);
    await expect(remove(member)).rejects.toThrow("Not allowed");

    await give(helper, "remove_members");
    expect(await remove(owner)).toMatchObject({ error: expect.stringContaining("owner") });
    await expect(remove(helper)).rejects.toThrow("your own");
    expect(await remove(chair)).toMatchObject({ error: expect.stringContaining("more than you") });
    // Choosing who gets the people takes the permission to move them.
    await expect(remove(member, helper.id)).rejects.toThrow("Not allowed to move");
    expect(await prisma.membership.count({ where: { status: "ACTIVE" } })).toBe(4);
    expect(await remove(member)).toBeUndefined();
    expect(await prisma.contributor.findFirstOrThrow()).toMatchObject({ collectorId: null });

    const other = await createEvent("Other");
    expect(await remove(await addMember(other.event, "Member"))).toMatchObject({ error: expect.stringContaining("no longer") });
  });
});
