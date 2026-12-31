"use client"

import { usePathname } from "next/navigation"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { EventLink } from "@/components/event/page-area"
import { EventSwitcher } from "@/components/event/event-switcher"
import { NavUser } from "@/components/event/nav-user"
import { EVENT_NAV, activeNavItem, eventHref, visibleNav } from "@/components/event/nav"

type EventSummary = { id: string; name: string; slug: string; roleNames: string }

export function AppSidebar({
  current,
  events,
  user,
  member,
}: {
  current: EventSummary
  events: EventSummary[]
  user: { name: string | null; phone: string }
  member: { isOwner: boolean; permissions: string[] }
}) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  const active = activeNavItem(pathname, current.slug)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <EventSwitcher current={current} events={events} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Event</SidebarGroupLabel>
          <SidebarMenu className="gap-1">
            {visibleNav(member).map((item) => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  isActive={item === active}
                  tooltip={item.title}
                  // On phones the menu covers the page it just opened.
                  onClick={() => setOpenMobile(false)}
                  render={<EventLink href={eventHref(current.slug, item.segment)} />}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

/** Shown while the session and event load. Fixed widths: the prerendered shell must be deterministic. */
export function AppSidebarSkeleton() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-12 items-center gap-2 px-2">
          <Skeleton className="size-8 rounded-lg" />
          <div className="grid flex-1 gap-1.5 group-data-[collapsible=icon]:hidden">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Event</SidebarGroupLabel>
          <SidebarMenu className="gap-1">
            {/* The role isn't known yet, so show only what every member can see. */}
            {EVENT_NAV.filter((item) => !item.anyOf).map((item) => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton disabled>
                  <item.icon />
                  <span>{item.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}
