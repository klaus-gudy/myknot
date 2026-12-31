import { beforeEach, describe, expect, test } from "vitest";
import {
  createPledgeLink,
  submitPledge,
  turnOffPledgeLink,
} from "@/app/actions/pledges";
import { getDashboardFigures } from "@/lib/dashboard";
import { requirePeopleView } from "@/lib/event-context";
import type { Permission } from "@/lib/permissions";
import { getContributorWithPayments } from "@/lib/payments";
import { MAX_PER_HOUR, findOwnLinkCode, findWorkingLink } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { addOverseer, addMember, createEvent, roleNamed, signInAs, signOut } from "./helpers";

type User = { id: string };

async function setUp() {
  const { event, owner } = await createEvent("Asha's Wedding");
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const treasurer = await addOverseer(event);
  await prisma.user.update({ where: { id: neema.id }, data: { name: "Neema" } });
  return { event, owner, neema, juma, treasurer };
}

let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

/** Makes a new link for the user and returns its code. */
async function linkOf(user: User) {
  await signInAs(user);
  await createPledgeLink(world.event.slug);
  return (await findOwnLinkCode(world.event.id, user.id))!;
}

/** Sends the public form with nobody signed in. */
function send(code: string, values: Record<string, string> = {}) {
  signOut();
  const form = new FormData();
  const all = { name: "Baraka Ali", phone: "0712 000 001", amount: "50,000", extra: "", ...values };
  for (const [name, value] of Object.entries(all)) form.set(name, value);
  return submitPledge(code, undefined, form);
}

const addContributor = (collectorId: string | null, pledgeAmount = 10_000) =>
  prisma.contributor.create({
    data: { eventId: world.event.id, name: "Baraka", phone: "+255712000001", pledgeAmount, collectorId },
  });

async function dashboardFor(user: User) {
  await signInAs(user);
  const { event, me } = await requirePeopleView(world.event.slug, "contributors");
  return (await getDashboardFigures(event.id, me)).contributions;
}

describe("a pledge link", () => {
  test("shows the event and the member to someone without an account", async () => {
    const code = await linkOf(world.neema);
    signOut();
    expect(await findWorkingLink(code)).toMatchObject({ eventName: "Asha's Wedding", memberName: "Neema" });
  });

  test("never shows the phone of a member without a name", async () => {
    const code = await linkOf(world.juma);
    await prisma.user.update({ where: { id: world.juma.id }, data: { name: null } });
    expect((await findWorkingLink(code))?.memberName).toBeNull();
  });

  test("is one per member: a new one replaces the old, and leaves others alone", async () => {
    const first = await linkOf(world.neema);
    const jumas = await linkOf(world.juma);
    const second = await linkOf(world.neema);
    expect(second).not.toBe(first);
    expect(await findWorkingLink(first)).toBeNull();
    expect(await findWorkingLink(second)).not.toBeNull();
    expect(await findWorkingLink(jumas)).not.toBeNull();

    await Promise.all([createPledgeLink(world.event.slug), createPledgeLink(world.event.slug)]);
    expect(await prisma.pledgeLink.count({ where: { userId: world.neema.id, offAt: null } })).toBe(1);
  });

  test("accepts nothing once turned off, replaced or unknown", async () => {
    const replaced = await linkOf(world.neema);
    const off = await linkOf(world.neema);
    await turnOffPledgeLink(world.event.slug);
    expect(await findOwnLinkCode(world.event.id, world.neema.id)).toBeNull();
    for (const code of [replaced, off, "AAAAAAAAAAAAAAAA", "", "x'; --"]) {
      expect(await send(code)).toMatchObject({ formError: expect.stringContaining("isn't working") });
    }
    // The browser can send anything in place of the code.
    expect(await send({ not: "x" } as unknown as string)).toMatchObject({ status: "error" });
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("stops when its member leaves or may no longer collect", async () => {
    const code = await linkOf(world.neema);
    const membership = { where: { userId: world.neema.id } };
    await prisma.membership.updateMany({ ...membership, data: { status: "LEFT" } });
    expect(await send(code)).toMatchObject({ status: "error" });

    const role = await roleNamed(world.event, "Member");
    await prisma.membership.updateMany({ ...membership, data: { status: "ACTIVE" } });
    await prisma.membershipRole.updateMany({ where: { membership: membership.where }, data: { roleId: role.id } });
    expect(await send(code)).toMatchObject({ status: "error" });
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("can only be made or turned off by someone who may collect", async () => {
    const secretary = await addMember(world.event, "Secretary");
    const { owner: stranger } = await createEvent("Other");
    for (const user of [secretary, stranger]) {
      await signInAs(user);
      await expect(createPledgeLink(world.event.slug)).rejects.toThrow();
      await expect(turnOffPledgeLink(world.event.slug)).rejects.toThrow();
    }
    await prisma.membership.updateMany({
      where: { userId: secretary.id },
      data: { extraPermissions: ["share_pledge_link"] satisfies Permission[] },
    });
    expect(await linkOf(secretary)).toHaveLength(16);
  });
});

describe("pledging through a link", () => {
  test("adds the person to the link's member at once, and counts", async () => {
    const code = await linkOf(world.neema);
    expect(await send(code, { name: "  Baraka \n Ali\0 " })).toEqual({ status: "sent" });
    expect(await prisma.contributor.findMany()).toMatchObject([
      { eventId: world.event.id, name: "Baraka Ali", phone: "+255712000001", pledgeAmount: 50_000, collectorId: world.neema.id },
    ]);
    const counted = { count: 1, totalPledged: 50_000, totalReceived: 0, totalOwed: 50_000 };
    expect(await dashboardFor(world.neema)).toMatchObject(counted);
    expect(await dashboardFor(world.treasurer)).toMatchObject(counted);
    expect(await dashboardFor(world.juma)).toMatchObject({ count: 0, totalPledged: 0 });
  });

  test.each([
    [{ name: "B" }, "name"],
    [{ name: "x".repeat(81) }, "name"],
    [{ phone: "" }, "phone"],
    [{ phone: "12345" }, "phone"],
    [{ amount: "" }, "amount"],
    [{ amount: "0" }, "amount"],
    [{ amount: "-5" }, "amount"],
    [{ amount: "9999999999" }, "amount"],
  ])("explains what is wrong with %j", async (values, field) => {
    const code = await linkOf(world.neema);
    expect(await send(code, values)).toMatchObject({ status: "error", fieldErrors: { [field]: expect.any(String) } });
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("changes only the pledge of a phone already in the event, whoever's person it is", async () => {
    const code = await linkOf(world.neema);
    const unknown = await send(code, { phone: "0712 000 009" });
    const { id } = await addContributor(world.juma.id);
    // The answer doesn't tell a stranger who is contributing.
    expect(await send(code, { name: "Somebody Else" })).toEqual(unknown);
    expect(await prisma.contributor.findUnique({ where: { id } })).toMatchObject({
      name: "Baraka",
      pledgeAmount: 50_000,
      collectorId: world.juma.id,
    });

    // The last word counts, and what was sent before can still be seen.
    await send(code, { name: "Somebody Else", amount: "20,000" });
    const found = await getContributorWithPayments(world.event.id, { collectorId: world.juma.id }, id);
    expect(found).toMatchObject({
      contributor: { pledgeAmount: 20_000 },
      pledgeHistory: [
        { changes: [{ after: "TZS 20,000" }, { what: "Name typed", after: "Somebody Else" }] },
        { changes: [{ after: "TZS 50,000" }, { what: "Name typed", after: "Somebody Else" }] },
      ],
    });
    // It reached Juma's person through Neema's link. That doesn't show them to Neema.
    expect(await getContributorWithPayments(world.event.id, { collectorId: world.neema.id }, id)).toBeNull();
  });

  test("never touches the same phone in another event, or a payment", async () => {
    const other = await createEvent("Other");
    await prisma.contributor.create({
      data: { eventId: other.event.id, name: "There", phone: "+255712000001", pledgeAmount: 5 },
    });
    const { id } = await addContributor(world.neema.id);
    await signInAs(world.treasurer);
    await prisma.payment.create({
      data: {
        eventId: world.event.id,
        contributorId: id,
        amount: 7_000,
        submissionId: "one",
      },
    });
    await send(await linkOf(world.neema));
    expect(await prisma.contributor.findFirst({ where: { eventId: other.event.id } })).toMatchObject({ pledgeAmount: 5 });
    expect(await dashboardFor(world.neema)).toMatchObject({ totalPledged: 50_000, totalReceived: 7_000 });
  });

  test("keeps the same form sent twice only once, also at the same moment", async () => {
    const code = await linkOf(world.neema);
    await Promise.all([send(code), send(code)]);
    expect(await send(code, { phone: "+255712000001" })).toEqual({ status: "sent" });
    expect(await prisma.pledgeRequest.count()).toBe(1);
    expect(await prisma.contributor.count()).toBe(1);
  });

  test("through two links at the same moment adds one person", async () => {
    const codes = [await linkOf(world.neema), await linkOf(world.juma), await linkOf(world.treasurer)];
    const answers = await Promise.all(codes.map((code, i) => send(code, { amount: `${i + 1}0,000` })));
    expect(answers).toEqual(codes.map(() => ({ status: "sent" })));
    expect(await prisma.contributor.count()).toBe(1);
    expect(await prisma.pledgeRequest.count({ where: { contributorId: { not: null } } })).toBe(3);
  });

  test("someone pledged and deleted can pledge again", async () => {
    const code = await linkOf(world.neema);
    await send(code);
    await prisma.contributor.deleteMany();
    await send(code);
    expect(await prisma.contributor.count()).toBe(1);
  });

  test("lets a bot think it worked", async () => {
    const code = await linkOf(world.neema);
    expect(await send(code, { extra: "http://spam" })).toEqual({ status: "sent" });
    expect(await prisma.contributor.count()).toBe(0);
  });
});

describe("a flood of pledges", () => {
  /** Fills a link with pledges sent this long ago. */
  async function fill(code: string, count: number, minutesAgo: number) {
    const link = await prisma.pledgeLink.findUniqueOrThrow({ where: { code } });
    await prisma.pledgeRequest.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        eventId: link.eventId,
        linkId: link.id,
        name: `Bot ${i}`,
        phone: "+255712999999",
        amount: 1,
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
      })),
    });
  }

  test("is stopped each hour, even when sent all at once, without stopping other links", async () => {
    const code = await linkOf(world.neema);
    const other = await linkOf(world.juma);
    await fill(code, MAX_PER_HOUR - 2, 5);
    const answers = await Promise.all([1, 2, 3, 4, 5].map((n) => send(code, { phone: `071200010${n}` })));
    expect(answers.filter((a) => a?.status === "sent")).toHaveLength(2);
    expect(await prisma.pledgeRequest.count()).toBe(MAX_PER_HOUR);
    expect(await send(other)).toEqual({ status: "sent" });
  });

  test("lets pledges in again after an hour", async () => {
    const code = await linkOf(world.neema);
    await fill(code, MAX_PER_HOUR, 5);
    expect(await send(code)).toMatchObject({ status: "error", formError: expect.stringContaining("try again later") });
    expect(await prisma.contributor.count()).toBe(0);
    await prisma.pledgeRequest.updateMany({ data: { createdAt: new Date(Date.now() - 61 * 60_000) } });
    expect(await send(code)).toEqual({ status: "sent" });
  });
});
