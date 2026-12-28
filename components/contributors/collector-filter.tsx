"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { NOT_ASSIGNED, contributorViewHref } from "@/lib/contributor-views"
import { listHref } from "@/lib/list-params"

const ANYONE = "anyone"

/** Narrows the "Everyone" tab to one member's people. Keeps the search, and starts again from the first page. */
export function CollectorFilter({
  path,
  member,
  collectors,
  search,
  pageSize,
}: {
  path: string
  /** The member chosen now, or NOT_ASSIGNED. Left out for everyone. */
  member?: string
  collectors: { userId: string; name: string }[]
  search: string
  pageSize: number
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const items = [
    { value: ANYONE, label: "Collected by anyone" },
    ...collectors.map(({ userId, name }) => ({ value: userId, label: name })),
    { value: NOT_ASSIGNED, label: "Not assigned" },
  ]

  return (
    <Select
      items={items}
      value={member ?? ANYONE}
      onValueChange={(value) => {
        if (value === null) return
        const view = contributorViewHref(path, { tab: "everyone", member: value === ANYONE ? undefined : value })
        startTransition(() => router.push(listHref(view, { search, page: 1, pageSize }), { scroll: false }))
      }}
    >
      <SelectTrigger aria-label="Collected by" aria-busy={pending} className="w-full sm:w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
