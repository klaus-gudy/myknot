import { Suspense } from "react";
import { AppSidebar, AppSidebarSkeleton } from "@/components/event/app-sidebar";
import { EventHeader } from "@/components/event/event-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { setActiveEvent } from "@/lib/auth/session";
import { getEventContext } from "@/lib/event-context";
import { listUserEvents } from "@/lib/events";
import { formatPhone } from "@/lib/phone";

export default function EventLayout({ children, params }: LayoutProps<"/e/[slug]">) {
  return (
    <SidebarProvider>
      <Suspense fallback={<AppSidebarSkeleton />}>
        <EventSidebar params={params} />
      </Suspense>
      <SidebarInset>
        <EventHeader />
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

async function EventSidebar({ params }: { params: LayoutProps<"/e/[slug]">["params"] }) {
  const { slug } = await params;
  const { session, event, membership, isOwner } = await getEventContext(slug);

  // Remember the last event opened, so "/" and login return here.
  if (session.activeEventId !== event.id) await setActiveEvent(session.id, event.id);

  const events = await listUserEvents(session.userId);

  return (
    <AppSidebar
      current={{ id: event.id, name: event.name, slug: event.slug, roleName: membership.role.name }}
      events={events}
      user={{ name: session.user.name, phone: formatPhone(session.user.phone) }}
      member={{ isOwner, permissions: membership.role.permissions }}
    />
  );
}
