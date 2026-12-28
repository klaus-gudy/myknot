import { createSession } from "@/lib/auth/session";
import { createEventWithOwner } from "@/lib/events";
import { prisma } from "@/lib/prisma";
import type { MembershipStatus } from "@/lib/generated/prisma/client";
import { cookieJar } from "./setup/cookies";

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

/** One of the event's roles, by name. */
export function roleNamed(event: { id: string }, name: string) {
  return prisma.role.findUniqueOrThrow({ where: { eventId_name: { eventId: event.id, name } } });
}

/** A new user who belongs to the event with the named default role, or several. */
export async function addMember(
  event: { id: string },
  roleName: string | string[],
  status: MembershipStatus = "ACTIVE",
) {
  const user = await createUser([roleName].flat().join(", "));
  await joinAs(event, user, roleName, status);
  return user;
}

/** Makes an existing user a member of the event. */
export async function joinAs(
  event: { id: string },
  user: { id: string },
  roleName: string | string[],
  status: MembershipStatus = "ACTIVE",
) {
  const roles = await Promise.all([roleName].flat().map((name) => roleNamed(event, name)));
  await prisma.membership.create({
    data: { eventId: event.id, userId: user.id, status, roles: { create: roles.map((r) => ({ roleId: r.id })) } },
  });
}

/** Makes the following actions run as this user, replacing whoever was signed in. */
export async function signInAs(user: { id: string }) {
  cookieJar.clear();
  await createSession(user.id);
}

/** Makes the following actions run with nobody signed in. */
export function signOut() {
  cookieJar.clear();
}

/** The path an action redirected to. Fails if it returned or threw anything else. */
export async function redirectOf(action: Promise<unknown>): Promise<string> {
  const error = await action.then(
    () => new Error("Expected a redirect, but the action returned"),
    (thrown: Error & { digest?: string }) => thrown,
  );
  const [kind, , path] = ("digest" in error && error.digest ? error.digest : "").split(";");
  if (kind !== "NEXT_REDIRECT") throw error;
  return path;
}
