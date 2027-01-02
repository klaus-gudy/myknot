import { beforeEach, expect, test } from "vitest";
import { putInGroup, searchForGroup, setGroupPledge } from "@/app/actions/groups";
import { recordPayment } from "@/app/actions/payments";
import { listContributors } from "@/lib/contributors";
import { loadGroup } from "@/lib/groups";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

let world: Awaited<ReturnType<typeof setUp>>;
async function setUp() {
  const { event, owner } = await createEvent();
  const group = await prisma.group.create({ data: { eventId: event.id, name: "Mushi family" } });
  const add = (name: string, phone: string | null, pledgeAmount: number, groupId: string | null = group.id) =>
    prisma.contributor.create({ data: { eventId: event.id, name, phone, pledgeAmount, groupId, collectorId: owner.id } });
  const baba = await add("Baba", "+255712000001", 0);
  const asha = await add("Asha", "+255712000002", 50_000);
  const juma = await add("Juma", null, 20_000);
  const outside = await add("Outside", "+255712000003", 30_000, null);
  await signInAs(owner);
  return { event, owner, group, baba, asha, juma, outside };
}
beforeEach(async () => void (world = await setUp()));

const set = (values: Record<string, string>) => setGroupPledge(world.event.slug, world.group.id, undefined, form(values));
const pledges = async () =>
  Object.fromEntries((await prisma.contributor.findMany({ orderBy: { name: "asc" } })).map((c) => [c.name, c.pledgeAmount]));
const total = async () => (await listContributors(world.event.id, "everyone")).totalPledged;
const START = { Asha: 50_000, Baba: 0, Juma: 20_000, Outside: 30_000 };

test("a group's pledge is split, and counted once", async () => {
  const { baba, asha, juma } = world;
  expect(await set({ total: "1,000,000", responsible: baba.id, [`part:${asha.id}`]: "200,000", [`part:${juma.id}`]: "20,000", reason: "Agreed at home" })).toEqual({ status: "saved" });
  expect(await pledges()).toEqual({ Asha: 200_000, Baba: 780_000, Juma: 20_000, Outside: 30_000 });
  expect(await total()).toBe(1_030_000);
  expect(await loadGroup(world.event.id, world.group.id)).toMatchObject({ pledged: 1_000_000, responsible: { name: "Baba" } });

  const kept = await prisma.activity.findMany({ where: { kind: "pledge_changed" }, orderBy: { subject: "asc" } });
  expect(kept.map((a) => [a.subject, a.reason])).toEqual([["Asha", "Agreed at home"], ["Baba", null]]);
  expect(await prisma.activity.findFirst({ where: { kind: "group_pledge" } })).toMatchObject({
    subject: "Mushi family",
    changes: [{ what: "Pledge", before: 70_000, after: 1_000_000 }, { what: "Answers for it", after: "Baba" }],
  });

  // Someone else can answer for it, with the same total.
  expect(await set({ total: "1,000,000", responsible: asha.id, [`part:${baba.id}`]: "", [`part:${juma.id}`]: "20,000", reason: "Asha takes over" })).toEqual({ status: "saved" });
  expect(await pledges()).toMatchObject({ Asha: 980_000, Baba: 0 });
  expect(await total()).toBe(1_030_000);
});

test("marks the payment that completes a part", async () => {
  const { baba, asha, juma } = world;
  await recordPayment(world.event.slug, asha.id, crypto.randomUUID(), undefined, form({ amount: "40,000" }));
  await set({ total: "100,000", responsible: baba.id, [`part:${asha.id}`]: "40,000", [`part:${juma.id}`]: "20,000", reason: "Lower part" });
  expect(await prisma.payment.findFirst()).toMatchObject({ completesPledge: true });
});

test("what is wrong changes nothing", async () => {
  const { baba, asha, juma, outside } = world;
  const good = { total: "100,000", responsible: baba.id, [`part:${asha.id}`]: "50,000", [`part:${juma.id}`]: "20,000", reason: "Agreed" };
  expect(await set({ ...good, total: "60,000" })).toMatchObject({ totalError: expect.stringContaining("more than") });
  expect(await set({ ...good, total: "x" })).toMatchObject({ totalError: expect.any(String) });
  expect(await set({ ...good, responsible: outside.id })).toMatchObject({ formError: expect.stringContaining("in the group") });
  expect(await set({ ...good, [`part:${asha.id}`]: "-5" })).toMatchObject({ formError: expect.stringContaining("Asha") });
  expect(await set({ ...good, [`part:${asha.id}`]: "10,000", reason: "" })).toMatchObject({ reasonError: expect.any(String) });
  expect(await set({ ...good, [`part:${juma.id}`]: "" })).toMatchObject({ formError: expect.stringContaining("no phone") });
  expect(await pledges()).toEqual(START);
  // Someone from outside, slipped into the form, is not touched.
  expect(await set({ ...good, reason: "", [`part:${outside.id}`]: "1" })).toEqual({ status: "saved" });
  expect(await pledges()).toEqual({ ...START, Baba: 30_000 });
});

test("only with the permission, and only for people they may edit", async () => {
  const { event, group, baba, asha, juma } = world;
  const good = { total: "100,000", responsible: baba.id, [`part:${asha.id}`]: "50,000", [`part:${juma.id}`]: "20,000" };
  const neema = await addMember(event, "Committee");
  await signInAs(neema);
  await expect(set(good)).rejects.toThrow("Not allowed");
  const give = (...extraPermissions: Permission[]) =>
    prisma.membership.updateMany({ where: { userId: neema.id }, data: { extraPermissions } });
  await give("manage_groups");
  expect(await set(good)).toMatchObject({ formError: "You can't change the pledge of Baba." });
  expect(await searchForGroup(event.slug, group.id, "")).toEqual([]);
  await putInGroup(event.slug, null, [asha.id]);
  expect(await prisma.contributor.count({ where: { groupId: group.id } })).toBe(3);
  await give("manage_groups", "edit_all_guests");
  expect(await set(good)).toEqual({ status: "saved" });

  const other = await createEvent("Other");
  await signInAs(other.owner);
  expect(await setGroupPledge(other.event.slug, group.id, undefined, form(good))).toMatchObject({ formError: expect.stringContaining("gone") });
  expect(await loadGroup(other.event.id, group.id)).toBeNull();
});

test("people are put in a group and taken out", async () => {
  const { event, group, outside, baba } = world;
  expect(await searchForGroup(event.slug, group.id, "")).toEqual([{ id: outside.id, name: "Outside", phone: "0712 000 003", group: null }]);
  await putInGroup(event.slug, group.id, [outside.id, outside.id]);
  await set({ total: "200,000", responsible: baba.id });
  // Those who aren't in the form keep what they have.
  expect(await pledges()).toEqual({ ...START, Baba: 100_000 });
  await putInGroup(event.slug, null, [baba.id]);
  expect(await loadGroup(event.id, group.id)).toMatchObject({ responsible: null, pledged: 100_000 });
  expect(await prisma.activity.count({ where: { kind: "person_edited" } })).toBe(2);

  const other = await createEvent("Other");
  const theirs = await prisma.group.create({ data: { eventId: other.event.id, name: "Theirs" } });
  await putInGroup(event.slug, theirs.id, [baba.id]);
  await signInAs(other.owner);
  await putInGroup(other.event.slug, theirs.id, [baba.id]);
  expect(await prisma.contributor.findUnique({ where: { id: baba.id } })).toMatchObject({ groupId: null });
});
