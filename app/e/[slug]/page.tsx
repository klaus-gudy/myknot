import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { getSession, setActiveEvent } from "@/lib/auth/session";
import { getEventForMember, listUserEvents } from "@/lib/events";
import { can, compareRoles } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default function EventPage({ params }: PageProps<"/e/[slug]">) {
  return (
    <Suspense fallback={<EventSkeleton />}>
      <EventHome params={params} />
    </Suspense>
  );
}

async function EventHome({ params }: { params: PageProps<"/e/[slug]">["params"] }) {
  const { slug } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  // Non-members get a 404 rather than a hint that the event exists.
  const access = await getEventForMember(slug, session.userId);
  if (!access) notFound();
  const { event, membership, isOwner } = access;

  if (session.activeEventId !== event.id) await setActiveEvent(session.id, event.id);

  const [members, roles, myEvents] = await Promise.all([
    prisma.membership.findMany({
      where: { eventId: event.id, status: "ACTIVE" },
      include: { user: { select: { name: true, phone: true } }, role: { select: { name: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.role.findMany({
      where: { eventId: event.id },
      include: { _count: { select: { memberships: true } } },
    }),
    listUserEvents(session.userId),
  ]);
  const me = { isOwner, permissions: membership.role.permissions };
  roles.sort(compareRoles);

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between px-4">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            myknot
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{session.user.name}</span>
            <form action={logout}>
              <Button type="submit" variant="ghost" size="sm">
                Log out
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-4xl gap-8 px-4 py-10">
        <section>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {isOwner ? "Owner" : "Member"} · {membership.role.name}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{event.name}</h1>
        </section>

        <div className="grid gap-6 md:grid-cols-[1fr_280px]">
          <section className="self-start rounded-2xl border bg-background">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="font-medium">Members</h2>
              {can(me, "members.invite") && (
                <span className="text-xs text-muted-foreground">Invites coming next</span>
              )}
            </div>
            <ul className="divide-y">
              {members.map((m) => (
                <li key={m.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {m.user.name ?? m.user.phone}
                      {m.userId === event.ownerId && (
                        <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                          Owner
                        </span>
                      )}
                    </p>
                    <p className="text-muted-foreground">{m.user.phone}</p>
                  </div>
                  <span className="text-muted-foreground">{m.role.name}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="grid content-start gap-6">
            <section className="rounded-2xl border bg-background">
              <h2 className="border-b px-5 py-4 font-medium">Roles</h2>
              <ul className="divide-y text-sm">
                {roles.map((role) => (
                  <li key={role.id} className="flex items-center justify-between px-5 py-2.5">
                    <span>
                      {role.name}
                      {role.isDefault && <span className="ml-2 text-xs text-muted-foreground">default</span>}
                    </span>
                    <span className="text-muted-foreground tabular-nums">{role._count.memberships}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border bg-background">
              <h2 className="border-b px-5 py-4 font-medium">Your events</h2>
              <ul className="divide-y text-sm">
                {myEvents.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/e/${e.slug}`}
                      aria-current={e.id === event.id ? "page" : undefined}
                      className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/50 aria-[current=page]:font-medium"
                    >
                      <span className="truncate">{e.name}</span>
                      <span className="ml-3 shrink-0 text-muted-foreground">{e.roleName}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="border-t p-3">
                <Link
                  href="/onboarding"
                  className={buttonVariants({ variant: "outline", size: "sm", className: "w-full" })}
                >
                  New event
                </Link>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

function EventSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl animate-pulse px-4 py-24">
      <div className="h-3 w-32 rounded bg-muted" />
      <div className="mt-3 h-10 w-72 rounded bg-muted" />
    </div>
  );
}
