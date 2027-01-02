import { beforeEach, describe, expect, test } from "vitest";
import { createContributor, createGuest } from "@/app/actions/contributors";
import { saveDetails } from "@/app/actions/details";
import { noticesSeen } from "@/app/actions/notices";
import { recordPayment } from "@/app/actions/payments";
import { GET } from "@/app/e/[slug]/notices/count/route";
import { whatNeedsAttention } from "@/lib/attention";
import { getEventContext } from "@/lib/event-context";
import { latestNotices, pageOfNotices } from "@/lib/notices";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs, signOut } from "./helpers";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
let world: Awaited<ReturnType<typeof setUp>>;
async function setUp() {
  const { event, owner } = await createEvent();
  const neema = await addMember(event, "Treasurer");
  const juma = await addMember(event, "Committee");
  return { event, owner, neema, juma };
}
beforeEach(async () => void (world = await setUp()));

async function as<T>(user: { id: string }, read: (context: Awaited<ReturnType<typeof getEventContext>>) => Promise<T>) {
  await signInAs(user);
  return read(await getEventContext(world.event.slug));
}
const titles = (user: { id: string }) =>
  as(user, async ({ event, me }) => (await pageOfNotices(event.id, me, { page: 1, pageSize: 50 })).entries.map((e) => e.title));
const count = async (slug = world.event.slug) => {
  const answer = await GET(new Request("http://x"), { params: Promise.resolve({ slug }) });
  return answer.ok ? answer.json() : answer.status;
};
async function add(name: string, phone: string, pledge = "") {
  await (pledge ? createContributor : createGuest)(world.event.slug, undefined, form({ name, phone, pledge }));
  return prisma.contributor.findFirstOrThrow({ where: { name } });
}
const pay = (id: string, amount: string) =>
  recordPayment(world.event.slug, id, crypto.randomUUID(), undefined, form({ amount }));
const give = (user: { id: string }, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

describe("notices", () => {
  test("tell about others' pledges and payments, to those who may see them", async () => {
    const { owner, neema, juma } = world;
    await signInAs(juma);
    const asha = await add("Asha", "0712000001", "50,000");
    // A guest hasn't pledged, so there is nothing to tell.
    await add("Guest", "0712000002");
    await signInAs(neema);
    await pay(asha.id, "20,000");

    expect(await titles(owner)).toEqual(["Recorded a payment from Asha", "Added Asha"]);
    // Nobody hears about what they did themselves.
    expect(await titles(neema)).toEqual(["Added Asha"]);
    expect(await titles(juma)).toEqual(["Recorded a payment from Asha"]);
    const mary = await addMember(world.event, "Committee");
    expect(await titles(mary)).toEqual([]);
    // Without seeing any people there is no bell at all.
    await signInAs(await addMember(world.event, "Member"));
    expect(await count()).toBeNull();
    expect(await as(juma, ({ event, me }) => latestNotices(event.id, me))).toHaveLength(2);
  });

  test("are new until they were seen", async () => {
    const { event, owner, juma } = world;
    await signInAs(juma);
    await add("Asha", "0712000001", "50,000");
    await signInAs(owner);
    expect(await count()).toBe(1);
    const { entries } = await as(owner, ({ me }) => pageOfNotices(event.id, me, { page: 1, pageSize: 10 }));
    await noticesSeen(event.slug, entries[0].createdAt.getTime());
    expect(await count()).toBe(0);
    // It never goes back, and never into the future.
    await noticesSeen(event.slug, 0);
    await noticesSeen(event.slug, Date.now() + 1e9);
    await signInAs(juma);
    await add("Neema", "0712000002", "1,000");
    await signInAs(owner);
    expect(await count()).toBe(1);
    await expect(noticesSeen(event.slug, Number.NaN)).rejects.toThrow("Invalid");
  });

  test("are closed to others", async () => {
    signOut();
    expect(await count()).toBe(404);
    await signInAs((await createEvent("Other")).owner);
    expect(await count()).toBe(404);
    await expect(noticesSeen(world.event.slug, 1)).rejects.toThrow("Not a member");
  });
});

describe("the goal", () => {
  const reached = async () =>
    (await prisma.activity.findMany({ where: { kind: "goal_reached" }, orderBy: { createdAt: "asc" } })).map((a) => a.subject);

  test("is announced by quarters, once each", async () => {
    const { event, owner, neema } = world;
    await prisma.event.update({ where: { id: event.id }, data: { target: 100_000 } });
    await signInAs(owner);
    const asha = await add("Asha", "0712000001", "50,000");
    await pay(asha.id, "24,999");
    expect(await reached()).toEqual([]);
    await pay(asha.id, "1");
    await pay(asha.id, "10,000");
    expect(await reached()).toEqual(["25%"]);
    // Two quarters in one payment are one piece of news.
    await pay(asha.id, "50,000");
    expect(await reached()).toEqual(["25%", "75%"]);
    await pay(asha.id, "500,000");
    expect(await reached()).toEqual(["25%", "75%", "100%"]);

    // A Treasurer sees payments, but not the event's totals.
    expect((await titles(neema)).join()).not.toContain("goal");
    await give(neema, "see_all_totals");
    expect(await titles(neema)).toContain("100% of the goal was collected");
  });

  test("starts again when it is changed, without old news", async () => {
    const { event, owner } = world;
    await signInAs(owner);
    const asha = await add("Asha", "0712000001", "50,000");
    await pay(asha.id, "60,000");
    await saveDetails(event.slug, undefined, form({ target: "100,000", language: "SW", status: "COLLECTING" }));
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toMatchObject({ goalShare: 50 });
    await pay(asha.id, "1,000");
    expect(await reached()).toEqual([]);
    await pay(asha.id, "20,000");
    expect(await reached()).toEqual(["75%"]);
  });
});

test("what needs attention follows what the member may see", async () => {
  const { event, owner, neema, juma } = world;
  const now = new Date("2027-03-10T10:00:00Z");
  await prisma.event.update({ where: { id: event.id }, data: { contributionDeadline: new Date("2027-03-09") } });
  const person = (name: string, pledgeAmount: number, collectorId: string) =>
    prisma.contributor.create({ data: { eventId: event.id, name, phone: `+2557120000${name}`, pledgeAmount, collectorId } });
  const [late] = await Promise.all([person("01", 5_000, juma.id), person("02", 5_000, owner.id), person("03", 0, juma.id), person("04", 0, juma.id)]);
  await prisma.message.create({
    data: { eventId: event.id, contributorId: late.id, templateKey: "x", language: "SW", parts: 1, status: "FAILED", createdAt: new Date("2027-03-08") },
  });
  const seen = (user: { id: string }, at = now) =>
    as(user, async (c) => (await whatNeedsAttention(c.event, c.me, at)).map(({ text, href }) => [text.split(" ")[0], href]));

  expect(await seen(owner)).toEqual([["2", "contributors?status=owing"], ["2", "guests?status=uninvited"], ["1", "messages/sent?show=failed"]]);
  // Only their own, and messages have their own permission.
  expect(await seen(juma)).toEqual([["1", "contributors?status=owing"], ["2", "guests?status=uninvited"]]);
  await give(neema, "see_own_messages");
  expect(await seen(neema)).toHaveLength(2);
  // On the last day itself nobody is late yet.
  expect((await seen(owner, new Date("2027-03-09T20:00:00Z"))).map(([, href]) => href)).not.toContain("contributors?status=owing");
  await prisma.event.update({ where: { id: event.id }, data: { status: "CANCELLED" } });
  expect(await seen(owner)).toEqual([["1", "messages/sent?show=failed"]]);
});
