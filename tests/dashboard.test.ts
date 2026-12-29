import { describe, expect, test } from "vitest";
import { getDashboardFigures } from "@/lib/dashboard";
import { getEventContext } from "@/lib/event-context";
import { MAX_AMOUNT } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

/** The figures the signed-in user would get on this event's dashboard. */
async function figuresFor(user: { id: string }, slug: string) {
  await signInAs(user);
  const { event, me } = await getEventContext(slug);
  return getDashboardFigures(event.id, me);
}

const pledge = (event: { id: string }, ...amounts: number[]) =>
  prisma.contributor.createMany({
    data: amounts.map((pledgeAmount, i) => ({ eventId: event.id, name: `Person ${i}`, pledgeAmount })),
  });

describe("dashboard figures", () => {
  test("count only this event's contributors and pledges", async () => {
    const { event, owner } = await createEvent("First");
    const other = await createEvent("Second");
    await pledge(event, 50_000, 25_000, 0);
    await pledge(other.event, 999);

    expect(await figuresFor(owner, event.slug)).toEqual({
      memberCount: 1,
      roleCount: 5,
      contributions: {
        onlyOwn: false,
        // The third person hasn't pledged, and is a guest.
        count: 2,
        guests: 1,
        totalPledged: 75_000,
        totalReceived: 0,
        totalOwed: 75_000,
        receivedThisWeek: 0,
        pledgedBy: 2,
        owedBy: 2,
        byMember: expect.any(Array),
      },
    });
  });

  test("are zero before anyone is added", async () => {
    const { event, owner } = await createEvent();
    expect((await figuresFor(owner, event.slug)).contributions).toEqual({
      onlyOwn: false,
      count: 0,
      guests: 0,
      totalPledged: 0,
      totalReceived: 0,
      totalOwed: 0,
      receivedThisWeek: 0,
      pledgedBy: 0,
      owedBy: 0,
      byMember: expect.any(Array),
    });
  });

  test("add up correctly past the size of one stored amount", async () => {
    const { event, owner } = await createEvent();
    await pledge(event, ...Array<number>(5).fill(MAX_AMOUNT));
    expect((await figuresFor(owner, event.slug)).contributions?.totalPledged).toBe(5 * MAX_AMOUNT);
  });

  test.each(["Chairperson", "Treasurer", "Committee"])("a %s starts with their own people's figures only", async (roleName) => {
    const { event } = await createEvent();
    await pledge(event, 50_000);
    const figures = await figuresFor(await addMember(event, roleName), event.slug);
    expect(figures.contributions).toMatchObject({ onlyOwn: true, count: 0, guests: 0, totalPledged: 0, byMember: null });
  });

  test.each([["Secretary", 2], ["Member", null]])("a %s gets no contribution figures", async (roleName, memberCount) => {
    const { event } = await createEvent();
    await pledge(event, 50_000);
    const figures = await figuresFor(await addMember(event, roleName), event.slug);
    expect(figures).toEqual({ memberCount, roleCount: null, contributions: null });
  });
});
