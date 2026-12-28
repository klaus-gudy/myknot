import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getSession } from "@/lib/auth/session";
import { getEventForMember } from "@/lib/events";
import { visibleContributors } from "@/lib/contributor-access";
import { can } from "@/lib/permissions";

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
 * Like getEventContext, with the contributors this member may see. 404s for
 * members who may see none, so the page doesn't reveal that there is something.
 */
export async function requireContributorView(slug: string) {
  const context = await getEventContext(slug);
  const scope = visibleContributors(context.me);
  if (!scope) notFound();
  return { ...context, scope };
}

/** Like getEventContext, but 404s for members who may not see roles. */
export async function requireRoleView(slug: string) {
  const context = await getEventContext(slug);
  if (!can(context.me, "roles.view")) notFound();
  return context;
}
