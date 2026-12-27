import { beforeEach, describe, expect, test } from "vitest";
import {
  acceptPledge,
  createPledgeLink,
  declinePledge,
  submitPledge,
  turnOffPledgeLink,
} from "@/app/actions/pledges";
import { editableContributors, type ContributorScope } from "@/lib/contributor-access";
import { getDashboardFigures } from "@/lib/dashboard";
import { requireContributorView } from "@/lib/event-context";
import type { Permission } from "@/lib/permissions";
import { MAX_PER_HOUR, MAX_WAITING, findOwnLinkCode, findWorkingLink, listWaitingPledges } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs, signOut } from "./helpers";

type User = { id: string };

async function setUp() {
  const { event, owner } = await createEvent("Asha's Wedding");
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const treasurer = await addMember(event, "Treasurer");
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

const accept = (id: string, seen: number | null = null) => acceptPledge(world.event.slug, id, seen);
const decline = (id: string) => declinePledge(world.event.slug, id);
const onlyRequest = () => prisma.pledgeRequest.findFirstOrThrow();
const addContributor = (collectorId: string | null, pledgeAmount = 10_000) =>
  prisma.contributor.create({
    data: { eventId: world.event.id, name: "Baraka", phone: "+255712000001", pledgeAmount, collectorId },
  });

/** What waits for this user, in the part of the list they look at. */
async function waitingFor(user: User, shown?: ContributorScope) {
  await signInAs(user);
  const { event, me, scope } = await requireContributorView(world.event.slug);
  return listWaitingPledges(event.id, editableContributors(me)!, shown ?? scope);
}

async function dashboardFor(user: User) {
  await signInAs(user);
  const { event, me } = await requireContributorView(world.event.slug);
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
    expect(await prisma.pledgeRequest.count()).toBe(0);
  });

  test("stops when its member leaves or may no longer collect", async () => {
    const code = await linkOf(world.neema);
    const membership = { where: { userId: world.neema.id } };
    await prisma.membership.updateMany({ ...membership, data: { status: "LEFT" } });
    expect(await send(code)).toMatchObject({ status: "error" });

    const role = await prisma.role.findFirstOrThrow({ where: { eventId: world.event.id, name: "Member" } });
    await prisma.membership.updateMany({ ...membership, data: { status: "ACTIVE", roleId: role.id } });
    expect(await send(code)).toMatchObject({ status: "error" });
    expect(await prisma.pledgeRequest.count()).toBe(0);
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
      data: { extraPermissions: ["contributions.collect"] satisfies Permission[] },
    });
    expect(await linkOf(secretary)).toHaveLength(16);
  });
});

describe("pledging through a link", () => {
  test("reaches the right member and changes no total until accepted", async () => {
    const code = await linkOf(world.neema);
    expect(await send(code, { name: "  Baraka \n Ali\0 " })).toEqual({ status: "sent" });

    expect(await waitingFor(world.neema)).toMatchObject({
      total: 1,
      pledges: [{ name: "Baraka Ali", phone: "+255712000001", amount: 50_000, existing: null, elsewhere: false }],
    });
    expect((await waitingFor(world.juma)).total).toBe(0);
    expect((await waitingFor(world.treasurer)).total).toBe(1);
    expect(await dashboardFor(world.treasurer)).toMatchObject({ count: 0, totalPledged: 0, totalOwed: 0 });

    await signInAs(world.neema);
    expect(await accept((await onlyRequest()).id)).toBeUndefined();
    expect(await prisma.contributor.findMany()).toMatchObject([
      { name: "Baraka Ali", phone: "+255712000001", pledgeAmount: 50_000, collectorId: world.neema.id },
    ]);
    expect(await dashboardFor(world.neema)).toMatchObject({ count: 1, totalPledged: 50_000 });
    expect((await waitingFor(world.neema)).total).toBe(0);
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
    expect(await prisma.pledgeRequest.count()).toBe(0);
  });

  test("gives the same thank you whether or not the phone is known", async () => {
    const code = await linkOf(world.neema);
    const unknown = await send(code, { phone: "0712 000 009" });
    await addContributor(world.juma.id);
    expect(await send(code)).toEqual(unknown);
    expect(await send(code, { amount: "70,000" })).toEqual(unknown);
    // A stranger can't change the real record.
    expect(await prisma.contributor.findFirst()).toMatchObject({ name: "Baraka", pledgeAmount: 10_000 });
  });

  test("keeps the same form sent twice only once, also at the same moment", async () => {
    const code = await linkOf(world.neema);
    await Promise.all([send(code), send(code)]);
    expect(await send(code, { phone: "+255712000001" })).toEqual({ status: "sent" });
    expect(await prisma.pledgeRequest.count()).toBe(1);
  });

  test("lets a bot think it worked", async () => {
    const code = await linkOf(world.neema);
    expect(await send(code, { extra: "http://spam" })).toEqual({ status: "sent" });
    expect(await prisma.pledgeRequest.count()).toBe(0);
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
  const TOO_MANY = { status: "error", formError: expect.stringContaining("try again later") };

  test("is stopped each hour, even when sent all at once, without stopping other links", async () => {
    const code = await linkOf(world.neema);
    const other = await linkOf(world.juma);
    await fill(code, MAX_PER_HOUR - 2, 5);
    const answers = await Promise.all([1, 2, 3, 4, 5].map((n) => send(code, { phone: `071200010${n}` })));
    expect(answers.filter((a) => a?.status === "sent")).toHaveLength(2);
    expect(await prisma.pledgeRequest.count()).toBe(MAX_PER_HOUR);
    expect(await send(other)).toEqual({ status: "sent" });
  });

  test("is stopped when too many wait, and starts again once some are handled", async () => {
    const code = await linkOf(world.neema);
    await fill(code, MAX_WAITING, 120);
    expect(await send(code)).toMatchObject(TOO_MANY);
    await signInAs(world.neema);
    await decline((await onlyRequest()).id);
    expect(await send(code)).toEqual({ status: "sent" });
  });
});

describe("accepting and declining", () => {
  let id: string;
  beforeEach(async () => {
    await send(await linkOf(world.neema));
    id = (await onlyRequest()).id;
  });
  const status = async () => (await onlyRequest()).status;

  test("is refused to other collectors, viewers and other events", async () => {
    await signInAs(world.juma);
    expect(await accept(id)).toMatchObject({ error: expect.any(String) });
    expect(await decline(id)).toMatchObject({ error: expect.any(String) });

    // Seeing everyone is not enough to accept for them.
    await prisma.membership.updateMany({
      where: { userId: world.juma.id },
      data: { extraPermissions: ["contributions.view"] satisfies Permission[] },
    });
    expect((await waitingFor(world.juma)).total).toBe(0);
    expect(await accept(id)).toMatchObject({ error: expect.any(String) });

    const other = await createEvent("Other");
    await signInAs(other.owner);
    expect(await acceptPledge(other.event.slug, id, null)).toMatchObject({ error: expect.any(String) });
    await expect(accept(id)).rejects.toThrow("Not a member");

    await signInAs(await addMember(world.event, "Member"));
    await expect(accept(id)).rejects.toThrow("Not allowed");
    await expect(decline(id)).rejects.toThrow("Not allowed");
    expect(await status()).toBe("WAITING");
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("by someone who handles money still gives the person to the link's member", async () => {
    await signInAs(world.treasurer);
    expect(await accept(id)).toBeUndefined();
    expect(await prisma.contributor.findFirst()).toMatchObject({
      collectorId: world.neema.id,
      createdById: world.treasurer.id,
    });
  });

  test("happens once, even when clicked twice", async () => {
    await signInAs(world.neema);
    const results = await Promise.all([accept(id), accept(id)]);
    expect(results.filter((r) => r === undefined)).toHaveLength(1);
    expect(await prisma.contributor.count()).toBe(1);
    expect(await decline(id)).toMatchObject({ error: expect.stringContaining("already") });
    expect(await status()).toBe("ACCEPTED");
  });

  test("declining adds nobody and is final", async () => {
    await signInAs(world.neema);
    expect(await decline(id)).toBeUndefined();
    expect(await accept(id)).toMatchObject({ error: expect.stringContaining("already") });
    expect(await prisma.pledgeRequest.findFirst()).toMatchObject({ status: "DECLINED", decidedById: world.neema.id });
    expect(await prisma.contributor.count()).toBe(0);
  });

  test("changes the pledge of someone already with the member, after showing both amounts", async () => {
    await addContributor(world.neema.id, 10_000);
    expect((await waitingFor(world.neema)).pledges[0]).toMatchObject({
      amount: 50_000,
      existing: { name: "Baraka", pledgeAmount: 10_000 },
    });
    // What was on screen is out of date: nothing is saved, and it can be tried again.
    expect(await accept(id, null)).toMatchObject({ error: expect.any(String) });
    expect(await accept(id, 9_000)).toMatchObject({ error: expect.stringContaining("just changed") });
    expect(await status()).toBe("WAITING");

    expect(await accept(id, 10_000)).toBeUndefined();
    expect(await prisma.contributor.findMany()).toMatchObject([
      { name: "Baraka", pledgeAmount: 50_000, collectorId: world.neema.id },
    ]);
  });

  test("leaves another member's person alone, and doesn't tell whose they are", async () => {
    await addContributor(world.juma.id);
    const waiting = await waitingFor(world.neema);
    expect(waiting.pledges[0]).toMatchObject({ existing: null, elsewhere: true });
    for (const seen of [null, 10_000]) expect(await accept(id, seen)).toMatchObject({ error: expect.any(String) });
    expect(await status()).toBe("WAITING");

    // Someone who handles money can, and the person stays with their first member.
    expect((await waitingFor(world.treasurer)).pledges[0]).toMatchObject({ existing: { pledgeAmount: 10_000 } });
    expect(await accept(id, 10_000)).toBeUndefined();
    expect(await prisma.contributor.findMany()).toMatchObject([{ pledgeAmount: 50_000, collectorId: world.juma.id }]);
  });

  test("looking at one member shows only what came through their link", async () => {
    const people = (user: User) => ({ collectorId: user.id });
    expect((await waitingFor(world.treasurer, people(world.neema))).total).toBe(1);
    expect((await waitingFor(world.treasurer, people(world.juma))).total).toBe(0);
    expect((await waitingFor(world.treasurer, { collectorId: null })).total).toBe(0);
  });

  test("pledges stay when the link is turned off or the member leaves", async () => {
    await signInAs(world.neema);
    await turnOffPledgeLink(world.event.slug);
    expect((await waitingFor(world.neema)).total).toBe(1);
    await prisma.membership.updateMany({ where: { userId: world.neema.id }, data: { status: "LEFT" } });
    expect((await waitingFor(world.treasurer)).total).toBe(1);
  });
});
