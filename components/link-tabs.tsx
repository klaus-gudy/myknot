import Link from "next/link"
import { cn } from "@/lib/utils"

/** Looks like tabs, but each one is a page of its own, so back and refresh work. */
export function LinkTabs({
  label,
  current,
  tabs,
}: {
  label: string
  current: string
  tabs: { value: string; title: string; href: string }[]
}) {
  return (
    <nav aria-label={label} className="inline-flex h-8 w-fit items-center rounded-lg bg-muted p-[3px]">
      {tabs.map((tab) => (
        <Link
          key={tab.value}
          href={tab.href}
          aria-current={tab.value === current ? "page" : undefined}
          className={cn(
            "inline-flex h-full items-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            tab.value === current
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {tab.title}
        </Link>
      ))}
    </nav>
  )
}
