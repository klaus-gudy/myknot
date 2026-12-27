"use client"

import { startTransition } from "react"
import { useRouter } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PAGE_SIZES, listHref } from "@/lib/list-params"

/** Changes how many rows the list at `path` shows, starting again from its first page. */
export function PageSizeSelect({ path, search, pageSize }: { path: string; search: string; pageSize: number }) {
  const router = useRouter()

  return (
    <Select
      value={pageSize}
      onValueChange={(size) => {
        if (size === null) return
        startTransition(() => router.push(listHref(path, { search, page: 1, pageSize: size }), { scroll: false }))
      }}
    >
      <SelectTrigger size="sm" aria-label="Rows per page">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        {PAGE_SIZES.map((size) => (
          <SelectItem key={size} value={size}>
            {size}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
