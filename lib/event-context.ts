import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getSession } from "@/lib/auth/session";
import { getEventForMember } from "@/lib/events";
import { coversNobody, visiblePayments, visiblePeople, type PeopleList } from "@/lib/contributor-access";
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
 * Like getEventContext, with the people on one list this member may see. 404s
 * for members who may see none, so the page doesn't reveal that there is something.
 */
export async function requirePeopleView(slug: string, list: PeopleList) {
  const context = await getEventContext(slug);
  const scope = visiblePeople(context.me)[list];
  if (!scope) notFound();
  return { ...context, scope };
}

/** The same for one person's own page, who can be on either list. */
export async function requirePersonView(slug: string) {
  const context = await getEventContext(slug);
  if (coversNobody(visiblePeople(context.me))) notFound();
  return context;
}

/** The same for payments. */
export async function requirePaymentView(slug: string) {
  const context = await getEventContext(slug);
  const scope = visiblePayments(context.me);
  if (!scope) notFound();
  return { ...context, scope };
}

/** The same for imports. `importedById` is the only member whose imports they may see, or undefined for everyone's. */
export async function requireImportView(slug: string) {
  const context = await getEventContext(slug);
  const all = can(context.me, "see_all_imports");
  if (!all && !can(context.me, "import_people")) notFound();
  return { ...context, importedById: all ? undefined : context.me.userId };
}

/** Like getEventContext, but 404s for members without the permission. */
export async function requireView(slug: string, permission: Permission) {
  const context = await getEventContext(slug);
  if (!can(context.me, permission)) notFound();
  return context;
}

export const requireRoleView = (slug: string) => requireView(slug, "view_roles");
