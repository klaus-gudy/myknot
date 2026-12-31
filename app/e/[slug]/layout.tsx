import { Suspense } from "react";
import { AppSidebar, AppSidebarSkeleton } from "@/components/event/app-sidebar";
import { EventHeader } from "@/components/event/event-header";
import { PageArea, PageOpening } from "@/components/event/page-area";
import { MovedMessages } from "@/components/moved-messages";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { setActiveEvent } from "@/lib/auth/session";
import { getEventContext } from "@/lib/event-context";
import { listUserEvents } from "@/lib/events";
import { formatPhone } from "@/lib/phone";

export default function EventLayout({ children, params }: LayoutProps<"/e/[slug]">) {
  return (
    <SidebarProvider>
      <PageOpening>
        <Suspense fallback={<AppSidebarSkeleton />}>
          <EventSidebar params={params} />
        </Suspense>
        <SidebarInset>
          <EventHeader />
          <div className="flex-1 p-4 md:p-6">
            <PageArea>{children}</PageArea>
          </div>
        </SidebarInset>
      </PageOpening>
      <MovedMessages />
    </SidebarProvider>
  );
}

async function EventSidebar({ params }: { params: LayoutProps<"/e/[slug]">["params"] }) {
  const { slug } = await params;
  const { session, event, roleNames, me } = await getEventContext(slug);

  // Remember the last event opened, so "/" and login return here.
  if (session.activeEventId !== event.id) await setActiveEvent(session.id, event.id);

  const events = await listUserEvents(session.userId);

  return (
    <AppSidebar
      current={{
        id: event.id,
        name: event.name,
        slug: event.slug,
        // Otherwise nobody would know why the buttons are gone.
        roleNames: event.status === "ARCHIVED" ? "Archived, can only be read" : roleNames,
      }}
      events={events}
      user={{ name: session.user.name, phone: formatPhone(session.user.phone) }}
      member={me}
    />
  );
}
