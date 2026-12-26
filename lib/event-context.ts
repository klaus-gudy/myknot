import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getSession } from "@/lib/auth/session";
import { getEventForMember } from "@/lib/events";
import { can, type Permission } from "@/lib/permissions";

/**
 * Resolves the signed-in user and their membership in the event at `slug`.
 * Redirects to login without a session, and 404s for non-members, so every
 * page under /e/[slug] can call it as its access check. Cached per request,
 * so the layout and the page share one lookup.
 */
export const getEventContext = cache(async (slug: string) => {
  const session = await getSession();
  if (!session) redirect("/login");

  const access = await getEventForMember(slug, session.userId);
  if (!access) notFound();

  return { session, ...access };
});

/**
 * Like getEventContext, but also 404s for members whose role lacks the
 * permission, so the page doesn't reveal that there is something to see.
 */
export async function requireEventPermission(slug: string, permission: Permission) {
  const context = await getEventContext(slug);
  const me = { isOwner: context.isOwner, permissions: context.membership.role.permissions };
  if (!can(me, permission)) notFound();
  return { ...context, me };
}
