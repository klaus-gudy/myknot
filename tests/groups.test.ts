import { beforeEach, describe, expect, test } from "vitest";
import { createContributor, createGuest, setInactive, updateContributor } from "@/app/actions/contributors";
import { addUsualGroups, createGroup, deleteGroup, renameGroup } from "@/app/actions/groups";
import { recordPayment } from "@/app/actions/payments";
import { submitPledge } from "@/app/actions/pledges";
import { getDashboardFigures } from "@/lib/dashboard";
import { getEventForMember } from "@/lib/events";
import { queueMessages } from "@/lib/messages/queue";
import { pretendProvider } from "@/lib/messages/provider";
import { sendNext } from "@/lib/messages/sender";
import { readPeoplePage } from "@/lib/people-page";
import { visiblePeople, type PeopleList } from "@/lib/contributor-access";
import { CONTRIBUTOR_COLUMNS } from "@/lib/contributor-sort";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

let event: Awaited<ReturnType<typeof createEvent>>["event"];
let owner: Awaited<ReturnType<typeof createEvent>>["owner"];
let family: { id: string };
beforeEach(async () => {
  ({ event, owner } = await createEvent());
  family = await prisma.group.create({ data: { eventId: event.id, name: "Family" } });
  await signInAs(owner);
});

let phone = 0;
const add = (name: string, data: { pledgeAmount?: number; groupId?: string; collectorId?: string; noRemindersAt?: Date } = {}) =>
  prisma.contributor.create({
    data: { eventId: event.id, name, phone: `+2557130${String(phone++).padStart(5, "0")}`, collectorId: owner.id, ...data },
  });
const pay = (id: string, amount: string) =>
  recordPayment(event.slug, id, crypto.randomUUID(), undefined, form({ amount }));
const give = (user: { id: string }, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

async function list(which: PeopleList, query: Record<string, string> = {}, userId = owner.id) {
  const { me } = (await getEventForMember(event.slug, userId))!;
  const visible = visiblePeople(me)[which]!;
  const page = await readPeoplePage({ eventId: event.id, me, visible, list: which, path: "/x", columns: CONTRIBUTOR_COLUMNS, query });
  return { ...page, names: page.people.map((p) => p.name).sort() };
}

describe("groups", () => {
  test("are added, renamed and deleted, and their people stay", async () => {
    const create = (name: string) => createGroup(event.slug, undefined, form({ name }));
    expect(await create("  Work   friends ")).toEqual({ status: "saved" });
    expect(await create("family")).toMatchObject({ error: expect.stringContaining("already") });
    expect(await create("")).toMatchObject({ status: "error" });
    await addUsualGroups(event.slug);
    await addUsualGroups(event.slug);
    const names = async () => (await prisma.group.findMany({ orderBy: { name: "asc" } })).map((g) => g.name);
    expect(await names()).toEqual(["Colleagues", "Family", "Friends", "Work friends"]);

    const asha = await add("Asha", { groupId: family.id });
    expect(await renameGroup(event.slug, family.id, undefined, form({ name: "FRIENDS" }))).toMatchObject({ status: "error" });
    expect(await renameGroup(event.slug, family.id, undefined, form({ name: "Mushi family" }))).toEqual({ status: "saved" });
    await deleteGroup(event.slug, family.id);
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toMatchObject({ groupId: null });
    expect(await names()).not.toContain("Mushi family");
  });

  test("only by those who may, and never another event's", async () => {
    await signInAs(await addMember(event, "Treasurer"));
    await expect(createGroup(event.slug, undefined, form({ name: "X" }))).rejects.toThrow("Not allowed");
    await expect(addUsualGroups(event.slug)).rejects.toThrow("Not allowed");
    await expect(renameGroup(event.slug, family.id, undefined, form({ name: "X" }))).rejects.toThrow("Not allowed");
    await expect(deleteGroup(event.slug, family.id)).rejects.toThrow("Not allowed");
    const other = await createEvent("Other");
    await signInAs(other.owner);
    expect(await renameGroup(other.event.slug, family.id, undefined, form({ name: "X" }))).toMatchObject({ status: "error" });
    await deleteGroup(other.event.slug, family.id);
    expect(await prisma.group.findUnique({ where: { id: family.id } })).toMatchObject({ name: "Family" });
  });

  test("are chosen for a person, from this event only", async () => {
    const other = await createEvent("Other");
    const theirs = await prisma.group.create({ data: { eventId: other.event.id, name: "Theirs" } });
    await signInAs(owner);
    const wrong = { name: "Asha", phone: "0712 000 001", pledge: "5,000", group: theirs.id };
    expect(await createContributor(event.slug, undefined, form(wrong))).toMatchObject({ formError: expect.stringContaining("gone") });
    expect(await createContributor(event.slug, undefined, form({ ...wrong, group: family.id }))).toEqual({ status: "saved" });
    expect(await createGuest(event.slug, undefined, form({ name: "Guest", phone: "0712 000 002", group: "" }))).toEqual({ status: "saved" });
    const asha = await prisma.contributor.findFirstOrThrow({ where: { name: "Asha" } });
    expect(asha.groupId).toBe(family.id);

    const edit = (values: Record<string, string>) =>
      updateContributor(event.slug, asha.id, undefined, form({ name: "Asha", phone: "0712 000 001", pledge: "5,000", ...values }));
    expect(await edit({ group: theirs.id })).toMatchObject({ status: "error" });
    // A form that doesn't ask leaves it.
    await edit({});
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toMatchObject({ groupId: family.id });
    await edit({ group: "" });
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toMatchObject({ groupId: null });
    expect(await prisma.activity.findFirst({ where: { kind: "person_edited" } })).toMatchObject({
      changes: [{ what: "Group", before: "Family" }],
    });
  });

  test("their totals add up to the event's, and need a permission", async () => {
    const asha = await add("Asha", { groupId: family.id, pledgeAmount: 50_000 });
    await add("Baraka", { pledgeAmount: 20_000 });
    await add("Guest", { groupId: family.id });
    await pay(asha.id, "70,000");
    const figuresFor = async (id: string) => (await getDashboardFigures(event.id, (await getEventForMember(event.slug, id))!.me)).contributions;
    const figures = (await figuresFor(owner.id))!;
    expect(figures.byGroup).toEqual([
      { id: family.id, name: "Family", people: 1, pledged: 50_000, received: 70_000, owed: 0 },
      { id: "none", name: "No group", people: 1, pledged: 20_000, received: 0, owed: 20_000 },
    ]);
    const sum = (key: "people" | "pledged" | "received" | "owed") => figures.byGroup!.reduce((total, row) => total + row[key], 0);
    expect([sum("people"), sum("pledged"), sum("received"), sum("owed")]).toEqual([
      figures.count, figures.totalPledged, figures.totalReceived, figures.totalOwed,
    ]);
    const neema = await addMember(event, "Committee");
    await give(neema, "see_all_totals");
    expect((await figuresFor(neema.id))!.byGroup).toBeNull();
    await give(neema, "see_all_totals", "see_group_totals");
    expect((await figuresFor(neema.id))!.byGroup).toHaveLength(2);
  });
});

describe("narrowing a list", () => {
  test("contributors by group and by what they paid", async () => {
    const [none, some, all] = [
      await add("None", { pledgeAmount: 10_000, groupId: family.id }),
      await add("Some", { pledgeAmount: 10_000, groupId: family.id }),
      await add("All", { pledgeAmount: 10_000 }),
    ];
    await pay(some.id, "5,000");
    await pay(all.id, "10,000");
    expect(none.groupId).toBe(family.id);
    expect((await list("contributors", { group: family.id })).names).toEqual(["None", "Some"]);
    expect((await list("contributors", { group: "none" })).names).toEqual(["All"]);
    expect((await list("contributors", { status: "unpaid" })).names).toEqual(["None"]);
    expect((await list("contributors", { status: "partial" })).names).toEqual(["Some"]);
    expect((await list("contributors", { status: "paid", sort: "name" })).names).toEqual(["All"]);
    expect(await list("contributors", { status: "partial", group: family.id })).toMatchObject({ names: ["Some"], matches: 1, total: 3 });
    // Unknown ones narrow nothing.
    expect((await list("contributors", { status: "invited", group: "nope" })).names).toHaveLength(3);
  });

  test("by what they paid only for those who may see it", async () => {
    const paid = await add("Paid", { pledgeAmount: 10_000 });
    await add("Unpaid", { pledgeAmount: 10_000 });
    await pay(paid.id, "10,000");
    const viewer = await addMember(event, "Member");
    await give(viewer, "see_all_contributors");
    const page = await list("contributors", { status: "paid" }, viewer.id);
    expect(page.names).toEqual(["Paid", "Unpaid"]);
    expect(page.byState.choices.map((c) => c.value)).toEqual(["any", "inactive"]);
  });

  test("guests by whether they were asked", async () => {
    const asked = await add("Asked");
    const failed = await add("Failed");
    await add("New");
    await add("Quiet", { noRemindersAt: new Date() });
    const message = { eventId: event.id, sentById: owner.id, step: 1, templateKey: "contribution_invitation", language: "SW" as const, parts: 1 };
    await prisma.message.create({ data: { ...message, contributorId: asked.id, status: "SENT" } });
    const other = await prisma.message.create({ data: { ...message, contributorId: failed.id, status: "WAITING" } });
    expect((await list("guests", { status: "invited" })).names).toEqual(["Asked", "Failed"]);
    // The sender works outside the app, so this has to be read fresh.
    await prisma.message.update({ where: { id: other.id }, data: { status: "FAILED" } });
    expect((await list("guests", { status: "invited" })).names).toEqual(["Asked"]);
    expect((await list("guests", { status: "uninvited" })).names).toEqual(["Failed", "New"]);
    expect((await list("guests", { status: "quiet" })).names).toEqual(["Quiet"]);
  });
});

describe("someone inactive", () => {
  test("leaves the list but still counts, and can come back", async () => {
    const asha = await add("Asha", { pledgeAmount: 10_000 });
    await add("Baraka", { pledgeAmount: 10_000 });
    await setInactive(event.slug, asha.id, true);
    expect(await list("contributors")).toMatchObject({ names: ["Baraka"], total: 1 });
    expect((await list("contributors", { status: "inactive" })).names).toEqual(["Asha"]);
    const { me } = (await getEventForMember(event.slug, owner.id))!;
    expect((await getDashboardFigures(event.id, me)).contributions).toMatchObject({ totalPledged: 20_000 });
    expect(await pay(asha.id, "4,000")).toMatchObject({ status: "saved" });
    await setInactive(event.slug, asha.id, false);
    expect((await list("contributors")).names).toEqual(["Asha", "Baraka"]);
    expect((await prisma.activity.findMany({ where: { contributorId: asha.id, kind: { startsWith: "person_o" } } })).map((a) => a.kind).sort()).toEqual(["person_off", "person_on"]);
  });

  test("gets no messages, not even one that was waiting", async () => {
    await prisma.event.update({ where: { id: event.id }, data: { smsLimit: 50 } });
    const guest = await add("Guest");
    expect(await queueMessages(event, owner.id, {})).toEqual({ queued: 1 });
    await setInactive(event.slug, guest.id, true);
    while (await sendNext(pretendProvider, new Date("2030-06-05T09:00:00Z")));
    expect(await prisma.message.findMany()).toMatchObject([{ status: "CANCELLED", problem: "inactive" }]);
    expect(await queueMessages(event, owner.id, {})).toEqual({ queued: 0 });
  });

  test("takes part again after pledging through a link", async () => {
    const guest = await add("Guest");
    await setInactive(event.slug, guest.id, true);
    await prisma.pledgeLink.create({ data: { eventId: event.id, userId: owner.id, code: "abcdefgh12345678" } });
    expect(await submitPledge("abcdefgh12345678", undefined, form({ name: "Guest", phone: guest.phone!, amount: "5,000" }))).toEqual({ status: "sent" });
    expect(await prisma.contributor.findUnique({ where: { id: guest.id } })).toMatchObject({ inactiveAt: null, pledgeAmount: 5_000 });
  });

  test("only by those who may edit them", async () => {
    const asha = await add("Asha");
    const neema = await addMember(event, "Committee");
    await signInAs(neema);
    await setInactive(event.slug, asha.id, true);
    expect(await prisma.contributor.findUnique({ where: { id: asha.id } })).toMatchObject({ inactiveAt: null });
    await signInAs(await addMember(event, "Member"));
    await expect(setInactive(event.slug, asha.id, true)).rejects.toThrow("Not allowed");
  });
});
