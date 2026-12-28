import { beforeEach, describe, expect, test } from "vitest";
import { moveContributor } from "@/app/actions/contributors";
import { contributionsByMember, findCollector, listCollectors } from "@/lib/collectors";
import { contributorTabs, contributorViewHref, readContributorView } from "@/lib/contributor-views";
import { pageOfContributors } from "@/lib/contributors";
import { getDashboardFigures } from "@/lib/dashboard";
import { getEventContext, requireContributorView } from "@/lib/event-context";
import { listHref, readListParams } from "@/lib/list-params";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

type User = { id: string };

/** Neema collects from Asha and Baraka, Juma from nobody yet, and Zawadi is not assigned. */
async function setUp() {
  const { event, owner } = await createEvent();
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  const treasurer = await addMember(event, "Treasurer");
  const member = await addMember(event, "Member");
  for (const [user, name] of [[owner, "Owner"], [neema, "Neema"], [juma, "Juma"], [treasurer, "Treasurer"], [member, "Member"]] as const) {
    await prisma.user.update({ where: { id: user.id }, data: { name } });
  }
  const person = (name: string, pledgeAmount: number, payments: { amount: number; voided?: boolean }[], collectorId?: string) =>
    prisma.contributor.create({
      data: {
        eventId: event.id,
        name,
        pledgeAmount,
        collectorId,
        payments: {
          create: payments.map(({ amount, voided }, i) => ({
            eventId: event.id,
            amount,
            submissionId: `${name}-${i}`,
            voidedAt: voided ? new Date() : null,
          })),
        },
      },
    });
  // Asha paid more than promised, which must not hide what Baraka owes.
  const asha = await person("Asha", 50_000, [{ amount: 60_000 }], neema.id);
  const baraka = await person("Baraka", 70_000, [{ amount: 20_000 }, { amount: 5_000, voided: true }], neema.id);
  const zawadi = await person("Zawadi", 90_000, []);
  return { event, owner, neema, juma, treasurer, member, asha, baraka, zawadi };
}

let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

const collectorOf = async (id: string) =>
  (await prisma.contributor.findUniqueOrThrow({ where: { id } })).collectorId;
const removeFromEvent = (user: User) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { status: "LEFT" } });
const giveExtra = (user: User, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

describe("by member", () => {
  test("adds up each member's people, and those not assigned", async () => {
    const { rows } = await contributionsByMember(world.event.id);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      id: world.neema.id,
      name: "Neema",
      collects: true,
      people: 2,
      pledged: 120_000,
      received: 80_000,
      owed: 50_000,
    });
    expect(rows.find((r) => r.name === "Juma")).toMatchObject({ people: 0, pledged: 0, received: 0, owed: 0 });
    expect(rows.at(-1)).toMatchObject({ id: "none", name: "Not assigned", people: 1, pledged: 90_000, owed: 90_000 });
    // Members who may not collect have no row.
    expect(rows.map((r) => r.name)).not.toContain("Member");
  });

  test("adds up to the dashboard's figures", async () => {
    const { rows, totals } = await contributionsByMember(world.event.id);
    const sum = (key: "people" | "pledged" | "received" | "owed") => rows.reduce((n, r) => n + r[key], 0);
    await signInAs(world.treasurer);
    const { me } = await requireContributorView(world.event.slug);
    const { contributions } = await getDashboardFigures(world.event.id, me);
    expect(contributions).toMatchObject({
      count: sum("people"),
      totalPledged: sum("pledged"),
      totalReceived: sum("received"),
      totalOwed: sum("owed"),
      byMember: rows,
    });
    expect(totals).toMatchObject({ people: 3, totalPledged: 210_000, totalReceived: 80_000, totalOwed: 140_000 });
  });

  test("keeps the people of someone who left or stopped collecting", async () => {
    await removeFromEvent(world.neema);
    const { rows, totals } = await contributionsByMember(world.event.id);
    expect(rows.find((r) => r.name === "Neema")).toMatchObject({ collects: false, people: 2 });
    expect(totals.people).toBe(3);
  });

  test("covers one event only", async () => {
    const other = await createEvent("Other");
    await prisma.contributor.create({
      data: { eventId: other.event.id, name: "Elsewhere", pledgeAmount: 1_000, collectorId: world.neema.id },
    });
    expect((await contributionsByMember(world.event.id)).totals.people).toBe(3);
    expect((await contributionsByMember(other.event.id)).totals.people).toBe(1);
  });
});

test("only those who see everyone get what each member brought in", async () => {
  await giveExtra(world.member, "see_all_contributions");
  const secretary = await addMember(world.event, "Secretary");
  const forUser = async (user: User) => {
    await signInAs(user);
    const { me } = await getEventContext(world.event.slug);
    return (await getDashboardFigures(world.event.id, me)).contributions;
  };
  for (const user of [world.owner, world.treasurer, world.member]) expect((await forUser(user))?.byMember).toHaveLength(5);
  expect(await forUser(world.neema)).toMatchObject({ onlyOwn: true, count: 2, byMember: null });
  expect(await forUser(secretary)).toBeNull();
});

describe("one member's people", () => {
  const namesFor = async (member: string) => {
    const found = await findCollector(world.event.id, member);
    if (!found) return null;
    const page = await pageOfContributors(world.event.id, found.scope, { search: "", page: 1, pageSize: 10 });
    return { title: found.title, names: page.contributors.map((c) => c.name).sort() };
  };

  test("can be listed, and so can those not assigned", async () => {
    expect(await namesFor(world.neema.id)).toEqual({ title: "Collected by Neema", names: ["Asha", "Baraka"] });
    expect(await namesFor("none")).toEqual({ title: "Not assigned", names: ["Zawadi"] });
  });

  test("can still be named once they may no longer collect, though the filter doesn't offer them", async () => {
    await removeFromEvent(world.neema);
    expect((await listCollectors(world.event.id)).map((c) => c.name)).not.toContain("Neema");
    expect(await findCollector(world.event.id, world.neema.id)).toMatchObject({ name: "Neema" });
  });

  test("shows no name from outside the event", async () => {
    const { owner: stranger } = await createEvent("Other");
    expect(await namesFor(stranger.id)).toBeNull();
    expect(await namesFor("nobody")).toBeNull();
  });
});

describe("moving someone to another member", () => {
  const move = (contributorId: string, to: string | null) => moveContributor(world.event.slug, contributorId, to);

  test("changes who sees them", async () => {
    await signInAs(world.treasurer);
    expect(await move(world.asha.id, world.juma.id)).toBeUndefined();
    const seenBy = async (user: User) => {
      await signInAs(user);
      const { event, scope } = await requireContributorView(world.event.slug);
      const page = await pageOfContributors(event.id, scope, { search: "", page: 1, pageSize: 10 });
      return page.contributors.map((c) => c.name);
    };
    expect(await seenBy(world.juma)).toEqual(["Asha"]);
    expect(await seenBy(world.neema)).toEqual(["Baraka"]);
  });

  test("can assign someone, and unassign them again", async () => {
    await signInAs(world.owner);
    expect(await move(world.zawadi.id, world.juma.id)).toBeUndefined();
    expect(await collectorOf(world.zawadi.id)).toBe(world.juma.id);
    expect(await move(world.zawadi.id, null)).toBeUndefined();
    expect(await collectorOf(world.zawadi.id)).toBeNull();
  });

  test("is refused to a collector, even one who sees everyone", async () => {
    await signInAs(world.neema);
    await expect(move(world.asha.id, world.juma.id)).rejects.toThrow("Not allowed");
    await giveExtra(world.neema, "see_all_contributions");
    await expect(move(world.zawadi.id, world.neema.id)).rejects.toThrow("Not allowed");
    expect(await collectorOf(world.asha.id)).toBe(world.neema.id);
    expect(await collectorOf(world.zawadi.id)).toBeNull();
  });

  test("goes only to an active member of this event who may collect", async () => {
    const { owner: stranger } = await createEvent("Other");
    await removeFromEvent(world.juma);
    await signInAs(world.treasurer);
    for (const to of [world.member.id, world.juma.id, stranger.id, "nobody"]) {
      expect(await move(world.asha.id, to)).toEqual({ error: expect.stringContaining("can't collect") });
    }
    expect(await collectorOf(world.asha.id)).toBe(world.neema.id);
  });

  test("never touches another event's contributor", async () => {
    const other = await createEvent("Other");
    const elsewhere = await prisma.contributor.create({
      data: { eventId: other.event.id, name: "Elsewhere", pledgeAmount: 0 },
    });
    await signInAs(world.treasurer);
    expect(await move(elsewhere.id, world.juma.id)).toEqual({ error: expect.stringContaining("no longer on the list") });
    expect(await collectorOf(elsewhere.id)).toBeNull();
  });
});

test("only those who may collect are offered, including through an extra permission", async () => {
  const names = async () => (await listCollectors(world.event.id)).map((m) => m.name);
  expect(await names()).toEqual(["Juma", "Neema", "Owner", "Treasurer"]);
  await giveExtra(world.member, "collect_contributions");
  expect(await names()).toContain("Member");
});

describe("the tabs", () => {
  const collects = { isOwner: false, permissions: ["collect_contributions", "see_all_contributions"] as Permission[] };
  const onlySees = { isOwner: false, permissions: ["see_all_contributions"] as Permission[] };

  test("open on your own people if you collect, otherwise on everyone", () => {
    expect(contributorTabs("/c", collects).map((t) => t.title)).toEqual(["My people", "Everyone"]);
    expect(contributorTabs("/c", onlySees).map((t) => t.title)).toEqual(["Everyone"]);
    // "members" was a tab once, so someone may still have its address.
    for (const view of [undefined, "other", "members", ["mine", "everyone"]]) {
      expect(readContributorView({ view }, collects)).toEqual({ tab: "mine" });
      expect(readContributorView({ view }, onlySees)).toEqual({ tab: "everyone" });
    }
    expect(readContributorView({ view: "mine" }, onlySees)).toEqual({ tab: "everyone" });
  });

  test("stay chosen while searching and changing page", () => {
    const path = contributorViewHref("/c", { tab: "everyone", member: "none" });
    const url = new URL(listHref(path, { search: "asha", page: 2, pageSize: 20 }), "http://localhost");
    const params = Object.fromEntries(url.searchParams);
    expect(url.pathname).toBe("/c");
    expect(readContributorView(params, collects)).toEqual({ tab: "everyone", member: "none" });
    expect(readListParams(params)).toEqual({ search: "asha", page: 2, pageSize: 20 });
  });
});
