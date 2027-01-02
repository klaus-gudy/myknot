import { Bell, FileText, FileUp, Gem, HandCoins, History, LayoutDashboard, MessageSquareText, Receipt, ShieldCheck, UserRoundSearch, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react"
import { can, type Permission } from "@/lib/permissions"

export type EventNavItem = {
  title: string
  segment: string
  icon: LucideIcon
  /** Only members with one of these see the item. The page checks it too. */
  anyOf?: Permission[]
  /** Not in the menu, but still a page, whose title comes from here. */
  hidden?: boolean
}

// `segment` is the path after /e/[slug]; "" is the dashboard.
export const EVENT_NAV: EventNavItem[] = [
  { title: "Dashboard", segment: "", icon: LayoutDashboard },
  { title: "Guests", segment: "guests", icon: UserRoundSearch, anyOf: ["see_own_guests"] },
  { title: "Contributors", segment: "contributors", icon: HandCoins, anyOf: ["see_own_contributors"] },
  { title: "Groups", segment: "groups", icon: Users, anyOf: ["manage_groups", "see_group_totals"] },
  { title: "Payments", segment: "payments", icon: Receipt, anyOf: ["see_own_payments"] },
  { title: "Budget", segment: "budget", icon: Wallet, anyOf: ["see_budget"] },
  { title: "Messages", segment: "messages", icon: MessageSquareText, anyOf: ["see_own_messages", "see_templates"] },
  { title: "Imports", segment: "imports", icon: FileUp, anyOf: ["import_people", "see_all_imports"], hidden: true },
  { title: "Reports", segment: "reports", icon: FileText, anyOf: ["see_reports"] },
  { title: "Committee", segment: "committee", icon: UsersRound },
  { title: "Roles", segment: "roles", icon: ShieldCheck, anyOf: ["view_roles"] },
  { title: "History", segment: "history", icon: History, anyOf: ["see_history"] },
  { title: "Notices", segment: "notices", icon: Bell, hidden: true },
  { title: "Wedding details", segment: "details", icon: Gem, anyOf: ["manage_event"] },
]

export function visibleNav(member: Parameters<typeof can>[0]) {
  return EVENT_NAV.filter(
    (item) => !item.hidden && (!item.anyOf || item.anyOf.some((permission) => can(member, permission))),
  )
}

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
