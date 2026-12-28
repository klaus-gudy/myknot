import { expect, test } from "vitest";
import { findEventToOpen } from "@/lib/events";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, createUser, joinAs } from "./helpers";

/** Someone in two events, who joined the second one last. */
async function setup() {
  const first = await createEvent("First");
  const second = await createEvent("Second");
  const user = await addMember(first.event, "Member");
  await joinAs(second.event, user, "Member");
  const joined = (event: { id: string }, joinedAt: string) =>
    prisma.membership.updateMany({ where: { eventId: event.id, userId: user.id }, data: { joinedAt: new Date(joinedAt) } });
  await joined(first.event, "2026-01-01");
  await joined(second.event, "2026-02-01");
  return { user, first: first.event, second: second.event };
}

test("the last event opened comes first, then the one joined last", async () => {
  const { user, first, second } = await setup();
  expect(await findEventToOpen(user.id, first.id)).toMatchObject({ slug: first.slug });
  expect(await findEventToOpen(user.id, null)).toMatchObject({ slug: second.slug });
});

test.each(["SUSPENDED", "LEFT"] as const)("someone %s in the last event opened goes to their other one", async (status) => {
  const { user, first, second } = await setup();
  await prisma.membership.updateMany({ where: { eventId: second.id, userId: user.id }, data: { status } });
  expect(await findEventToOpen(user.id, second.id)).toMatchObject({ slug: first.slug });
});

test("an event they never joined is not opened", async () => {
  const { user, second } = await setup();
  const stranger = await createEvent("Not theirs");
  expect(await findEventToOpen(user.id, stranger.event.id)).toMatchObject({ slug: second.slug });
  expect(await findEventToOpen((await createUser()).id, stranger.event.id)).toBeNull();
});
