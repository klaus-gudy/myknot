"use client"

import { useEffect, useState } from "react"
import { Bell } from "lucide-react"
import { useParams, usePathname } from "next/navigation"
import { noticesSeen } from "@/app/actions/notices"
import { EventLink } from "@/components/event/page-area"
import { buttonVariants } from "@/components/ui/button"

const SEEN = "myknot:notices-seen"

/** The bell with the number of new notices. Counts again on every page, and when someone comes back to the window. */
export function NoticeBell() {
  const { slug } = useParams<{ slug: string }>()
  const pathname = usePathname()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    const stop = new AbortController()
    async function load() {
      try {
        const answer = await fetch(`/e/${slug}/notices/count`, { signal: stop.signal })
        setCount(answer.ok ? await answer.json() : null)
      } catch {
        // No connection, or another page was opened. The number stays as it was.
      }
    }
    void load()
    window.addEventListener("focus", load, { signal: stop.signal })
    window.addEventListener(SEEN, load, { signal: stop.signal })
    return () => stop.abort()
  }, [slug, pathname])

  // Some members never get notices.
  if (count === null) return null
  return (
    <EventLink
      href={`/e/${slug}/notices`}
      aria-label={count > 0 ? `Notices, ${count} new` : "Notices"}
      className={buttonVariants({ variant: "ghost", size: "icon", className: "relative ml-auto" })}
    >
      <Bell />
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-destructive px-1 text-center text-[11px] leading-4.5 font-medium text-white tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </EventLink>
  )
}

/** Put on the page with the notices: remembers that they were seen. */
export function NoticesSeen({ slug, until }: { slug: string; until: number }) {
  useEffect(() => {
    void noticesSeen(slug, until).then(() => window.dispatchEvent(new Event(SEEN)))
  }, [slug, until])
  return null
}
