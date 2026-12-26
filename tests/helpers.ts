import { createEventWithOwner } from "@/lib/events";
import { prisma } from "@/lib/prisma";
import type { MembershipStatus } from "@/lib/generated/prisma/client";

let nextNumber = 0;

/** A user with a unique phone. The password hash is a placeholder that never verifies. */
export async function createUser(name = "Test User") {
  const phone = `+255700${String(++nextNumber).padStart(6, "0")}`;
  return prisma.user.create({ data: { name, phone, passwordHash: "not-a-real-hash" } });
}

/** An event with its default roles, and the user who owns it. */
export async function createEvent(name = "Test Event") {
  const owner = await createUser("Owner");
  const event = await createEventWithOwner(owner.id, name);
  return { owner, event };
}

/** A new user who belongs to the event with the named default role. */
export async function addMember(
  event: { id: string },
  roleName: string,
  status: MembershipStatus = "ACTIVE",
) {
  const user = await createUser(roleName);
  const role = await prisma.role.findUniqueOrThrow({
    where: { eventId_name: { eventId: event.id, name: roleName } },
  });
  await prisma.membership.create({
    data: { eventId: event.id, userId: user.id, roleId: role.id, status },
  });
  return user;
}
