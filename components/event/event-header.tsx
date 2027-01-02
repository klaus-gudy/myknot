"use client"

import { Suspense } from "react"
import { useParams, usePathname } from "next/navigation"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { activeNavItem } from "@/components/event/nav"
import { NoticeBell } from "@/components/event/notice-bell"

/** Top bar of the event area: sidebar toggle and the current section's title. */
export function EventHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-vertical:h-4 data-vertical:self-center" />
      {/* The title depends on the URL, so it streams in after the static shell. */}
      <Suspense>
        <SectionTitle />
        <NoticeBell />
      </Suspense>
    </header>
  )
}

function SectionTitle() {
  const { slug } = useParams<{ slug: string }>()
  const pathname = usePathname()
  const active = activeNavItem(pathname, slug)

  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbPage>{active.title}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}
