"use client"

import { Suspense, createContext, use, useEffect, useState, useTransition, type ComponentProps, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PageSkeleton } from "@/components/event/page-heading"

// Opening a page of an event keeps the current one on screen until the next is
// ready, which is usually too short to notice. An outline shown at once would
// take longer: React keeps one on screen for at least 300 ms.

/** How long the current page stays before the outline says that something is happening. */
const SLOW_MS = 200

const Opening = createContext<{ pending: boolean; open: (href: string) => void } | null>(null)

function useOpening() {
  const opening = use(Opening)
  if (!opening) throw new Error("Only for use inside PageOpening")
  return opening
}

/** Around the menu and the page, so that links in both can open pages. */
export function PageOpening({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const open = (href: string) => startTransition(() => router.push(href))
  return <Opening value={{ pending, open }}>{children}</Opening>
}

/** Where the event's pages show. */
export function PageArea({ children }: { children: ReactNode }) {
  const { pending } = useOpening()
  return (
    <>
      {pending && <SlowOutline />}
      <div className="flex flex-col gap-6 [[data-slow]+&]:hidden">
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </div>
    </>
  )
}

/** Takes the page's place once opening the next one has taken a while. */
function SlowOutline() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  return slow ? (
    <div data-slow role="status" aria-label="Loading">
      <PageSkeleton />
    </div>
  ) : null
}

/** A link to another page of the same event. Use it instead of Link, which would show the outline every time. */
export function EventLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string }) {
  const { open } = useOpening()
  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        event.preventDefault()
        open(href)
      }}
    />
  )
}
