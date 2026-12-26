import { describe, expect, test } from "vitest";
import { getEventForMember } from "@/lib/events";
import { addMember, createEvent, createUser } from "./helpers";

describe("loading an event", () => {
  test("the owner can, and is marked as the owner", async () => {
    const { owner, event } = await createEvent();
    const access = await getEventForMember(event.slug, owner.id);
    expect(access?.event.id).toBe(event.id);
    expect(access?.isOwner).toBe(true);
  });

  test("an active member can, with their own role", async () => {
    const { event } = await createEvent();
    const treasurer = await addMember(event, "Treasurer");
    const access = await getEventForMember(event.slug, treasurer.id);
    expect(access?.membership.userId).toBe(treasurer.id);
    expect(access?.membership.role.name).toBe("Treasurer");
    expect(access?.isOwner).toBe(false);
  });

  test("someone who never joined cannot", async () => {
    const { event } = await createEvent();
    const stranger = await createUser();
    expect(await getEventForMember(event.slug, stranger.id)).toBeNull();
  });

  test("a member of another event cannot", async () => {
    const { event } = await createEvent("First");
    const other = await createEvent("Second");
    expect(await getEventForMember(event.slug, other.owner.id)).toBeNull();
  });

  test.each(["SUSPENDED", "LEFT"] as const)("a member who is %s cannot", async (status) => {
    const { event } = await createEvent();
    // Chairperson, so only the status can be what stops them.
    const former = await addMember(event, "Chairperson", status);
    expect(await getEventForMember(event.slug, former.id)).toBeNull();
  });

  test("an unknown event loads for nobody", async () => {
    const { owner } = await createEvent();
    expect(await getEventForMember("no-such-event", owner.id)).toBeNull();
  });
});
