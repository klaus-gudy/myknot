import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { contributionsTag } from "@/lib/contribution-cache";
import { coversNobody, type PeopleScope } from "@/lib/contributor-access";
import { getEventForMember } from "@/lib/events";
import { PERMISSION_CHOICES, can, type Permission } from "@/lib/permissions";

// Checks shared by server actions, and what they do after a change. Kept out of the "use server" files, where
// every export becomes an endpoint anyone can call.

/** Loads the signed-in user's membership in the event, or throws. */
export async function requireMember(slug: string) {
  const session = await getSession();
  if (!session) redirect("/login");
  const access = await getEventForMember(slug, session.userId);
  if (!access) throw new Error("Not a member of this event");
  return { session, ...access };
}

/** Like requireMember, but also throws unless they hold the permission. */
export async function requirePermission(slug: string, permission: Permission, doing: string) {
  const access = await requireMember(slug);
  if (!can(access.me, permission)) throw new Error(`Not allowed to ${doing}`);
  return access;
}

/**
 * Like requireMember, with the people the member may do something with. Get
 * `peopleOf` from lib/contributor-access.ts. Throws if there are none.
 */
export async function requirePeople(
  slug: string,
  peopleOf: (me: Awaited<ReturnType<typeof requireMember>>["me"]) => PeopleScope,
  doing: string,
) {
  const access = await requireMember(slug);
  const people = peopleOf(access.me);
  if (coversNobody(people)) throw new Error(`Not allowed to ${doing}`);
  return { ...access, people };
}

/** Arguments come from the browser, where a query object could be sent instead of an id. */
export function requireId(id: unknown, what: string): string {
  if (typeof id !== "string" || !id) throw new Error(`Invalid ${what} id`);
  return id;
}

/** A list of ids, each once. */
export function requireIds(ids: unknown, what: string): string[] {
  if (!Array.isArray(ids)) throw new Error(`Invalid ${what} ids`);
  return [...new Set(ids.map((id) => requireId(id, what)))];
}

/** Only permissions offered on screen can be chosen. */
export function requireChoices(chosen: unknown): Permission[] {
  if (!Array.isArray(chosen) || !chosen.every((p) => PERMISSION_CHOICES.some((choice) => choice.permission === p))) {
    throw new Error("Invalid permissions");
  }
  return chosen;
}

/**
 * Every action that changes an event's contributors, payments or pledges ends
 * with this. The next page anyone opens reads them again, and whoever made the
 * change also sees it on the screen they are on.
 */
export function contributionsChanged(eventId: string) {
  updateTag(contributionsTag(eventId));
}
