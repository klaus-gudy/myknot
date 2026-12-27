import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getEventForMember } from "@/lib/events";
import { PERMISSION_CHOICES, can, type Permission } from "@/lib/permissions";

// Checks shared by server actions. Kept out of the "use server" files, where
// every export becomes an endpoint anyone can call.

/** Loads the signed-in user's membership in the event, or throws unless they hold the permission. */
export async function requirePermission(slug: string, permission: Permission, doing: string) {
  const session = await getSession();
  if (!session) redirect("/login");
  const access = await getEventForMember(slug, session.userId);
  if (!access) throw new Error("Not a member of this event");
  if (!can(access.me, permission)) throw new Error(`Not allowed to ${doing}`);
  return { session, ...access };
}

export function requireRecorder(slug: string) {
  return requirePermission(slug, "contributions.record", "record contributions");
}

/** Arguments come from the browser, where a query object could be sent instead of an id. */
export function requireId(id: unknown, what: string): string {
  if (typeof id !== "string" || !id) throw new Error(`Invalid ${what} id`);
  return id;
}

/** Only permissions offered on screen can be chosen. */
export function requireChoices(chosen: unknown): string[] {
  if (!Array.isArray(chosen) || !chosen.every((p) => PERMISSION_CHOICES.some((choice) => choice.permission === p))) {
    throw new Error("Invalid permissions");
  }
  return chosen;
}

/** The list, the dashboard and the contributor's own page all show their figures. */
export function revalidateContributorPages(slug: string, contributorId?: string) {
  if (contributorId) revalidatePath(`/e/${slug}/contributors/${contributorId}`);
  revalidatePath(`/e/${slug}/contributors`);
  revalidatePath(`/e/${slug}`);
}
