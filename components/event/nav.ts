import { HandCoins, LayoutDashboard, UsersRound, type LucideIcon } from "lucide-react"

export type EventNavItem = { title: string; segment: string; icon: LucideIcon }

// `segment` is the path after /e/[slug]; "" is the dashboard.
export const EVENT_NAV: EventNavItem[] = [
  { title: "Dashboard", segment: "", icon: LayoutDashboard },
  { title: "Contributors", segment: "contributors", icon: HandCoins },
  { title: "Committee", segment: "committee", icon: UsersRound },
]

export function eventHref(slug: string, segment: string) {
  return segment ? `/e/${slug}/${segment}` : `/e/${slug}`
}

/** The nav item for a pathname under /e/[slug], used for active state and titles. */
export function activeNavItem(pathname: string, slug: string) {
  const rest = pathname.slice(`/e/${slug}`.length).replace(/^\/+/, "").split("/")[0]
  return EVENT_NAV.find((item) => item.segment === rest) ?? EVENT_NAV[0]
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((part) => /\p{L}|\p{N}/u.test(part[0] ?? ""))
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("")
}
